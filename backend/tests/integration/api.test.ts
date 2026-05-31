import { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app";
import { buildContainer } from "../../src/container";
import { connectDatabase, disconnectDatabase } from "../../src/config/database";
import {
  createRedisClient,
  disconnectRedis,
  getRedisClient,
} from "../../src/config/redis";
import { connectRabbitMQ, disconnectRabbitMQ } from "../../src/config/rabbitmq";

/**
 * Comprehensive integration tests for all API endpoints.
 *
 * Covers:
 *  - GET  /health
 *  - GET  /sale/status (no sale, active sale)
 *  - POST /admin/sale  (create, validation errors)
 *  - GET  /admin/purchase-mode
 *  - POST /admin/purchase-mode (valid, invalid)
 *  - POST /purchase    (success sync, success async, sold_out, already_purchased, sale_not_active)
 *  - GET  /purchase/status
 *  - 404  unknown route
 *
 * Requires: RUN_INTEGRATION=1 and live Redis + MongoDB
 * (via docker-compose.test.yml)
 */
const RUN = process.env.RUN_INTEGRATION === "1";
const d = RUN ? describe : describe.skip;

d("Full API integration", () => {
  let app: FastifyInstance;

  const now = Date.now();
  const activeSalePayload = {
    productName: "Integration Widget",
    totalStock: 10,
    startTime: new Date(now - 1000).toISOString(),
    endTime: new Date(now + 600_000).toISOString(),
  };

  beforeAll(async () => {
    createRedisClient();
    await connectDatabase();
    await connectRabbitMQ();
    const container = buildContainer();
    app = await buildApp({ container });
    await app.ready();

    // Purge any data left by a previous test run so that the
    // "before seeding" suite reliably sees an empty database.
    await container.flashSaleRepo.deleteAll();
    await container.purchaseRepo.deleteAll();
    const redis = getRedisClient();
    for (const pattern of [
      "flash:*",
      "purchase:result:*",
      "fastify-rate-limit-*",
    ]) {
      const keys = await redis.keys(pattern);
      if (keys.length > 0) await redis.del(...keys);
    }
  });

  afterAll(async () => {
    await app.close();
    await disconnectRabbitMQ();
    await disconnectRedis();
    await disconnectDatabase();
  });

  // ─── Health ───────────────────────────────────────────────────────────────

  describe("GET /api/v1/health", () => {
    it("returns 200 with service statuses", async () => {
      const res = await app.inject({ method: "GET", url: "/api/v1/health" });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.status).toBe("ok");
      expect(body.services.redis).toBe("ok");
      expect(body.services.mongodb).toBe("ok");
      expect(body.uptime).toBeGreaterThanOrEqual(0);
      expect(body.timestamp).toBeDefined();
      expect(body.purchaseMode).toBeDefined();
    });
  });

  // ─── Sale Status (no sale) ─────────────────────────────────────────────────

  describe("GET /api/v1/sale/status — before seeding", () => {
    it("returns 404 NO_ACTIVE_SALE when no sale exists", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/sale/status",
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NO_ACTIVE_SALE");
    });
  });

  // ─── Admin: create sale ────────────────────────────────────────────────────

  describe("POST /api/v1/admin/sale", () => {
    it("creates a flash sale and returns 201 with saleId", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: activeSalePayload,
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.saleId).toBeDefined();
      expect(body.message).toMatch(/created/i);
    });

    it("returns 400 on missing required fields", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: { productName: "Missing fields" },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
    });

    it("returns 400 on invalid totalStock (zero)", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: { ...activeSalePayload, totalStock: 0 },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ─── Sale Status (after seeding) ──────────────────────────────────────────

  describe("GET /api/v1/sale/status — after seeding", () => {
    let saleId: string;

    beforeAll(async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: activeSalePayload,
      });
      saleId = res.json().saleId;
    });

    it("returns 200 with active sale status", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/sale/status",
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.saleId).toBe(saleId);
      expect(body.status).toBe("active");
      expect(body.stockRemaining).toBe(10);
      expect(body.totalStock).toBe(10);
      expect(body.productName).toBe("Integration Widget");
    });
  });

  // ─── Admin: purchase mode ──────────────────────────────────────────────────

  describe("GET /api/v1/admin/purchase-mode", () => {
    it("returns current mode and source", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/admin/purchase-mode",
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(["sync", "async"]).toContain(body.mode);
      expect(["redis", "env", "default"]).toContain(body.source);
    });
  });

  describe("POST /api/v1/admin/purchase-mode", () => {
    afterEach(async () => {
      // Reset to sync after each test
      await getRedisClient().set("system:purchase_mode", "sync");
    });

    it("switches mode to async and returns previous + current", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/purchase-mode",
        payload: { mode: "async" },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.currentMode).toBe("async");
      expect(body.previousMode).toBeDefined();
    });

    it("switches mode back to sync", async () => {
      await app.inject({
        method: "POST",
        url: "/api/v1/admin/purchase-mode",
        payload: { mode: "async" },
      });
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/purchase-mode",
        payload: { mode: "sync" },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().currentMode).toBe("sync");
    });

    it("returns 400 for invalid mode value", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/purchase-mode",
        payload: { mode: "turbo" },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ─── Purchase (sync mode) ──────────────────────────────────────────────────

  describe("POST /api/v1/purchase — sync mode", () => {
    let saleId: string;

    beforeEach(async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: { ...activeSalePayload, totalStock: 5 },
      });
      saleId = res.json().saleId;
      await getRedisClient().set("system:purchase_mode", "sync");
    });

    it("confirms purchase and returns 200", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "integ_user_1", saleId },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.status).toBe("confirmed");
      expect(body.purchaseId).toBeDefined();
      expect(body.mode).toBe("sync");
      expect(body.confirmedAt).toBeDefined();
    });

    it("returns 409 ALREADY_PURCHASED on duplicate purchase", async () => {
      await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "integ_dup_user", saleId },
      });
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "integ_dup_user", saleId },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("ALREADY_PURCHASED");
    });

    it("returns 409 SOLD_OUT after stock exhausted", async () => {
      // Exhaust all 5 slots
      await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          app.inject({
            method: "POST",
            url: "/api/v1/purchase",
            payload: { userId: `exhaust_user_${i}`, saleId },
          }),
        ),
      );
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "late_user", saleId },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("SOLD_OUT");
    });

    it("returns 400 on missing saleId", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "user1" },
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 400 on missing userId", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { saleId },
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 404 NO_ACTIVE_SALE for unknown saleId", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "ghost_user", saleId: "000000000000000000000000" },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NO_ACTIVE_SALE");
    });

    it("returns 409 SALE_NOT_ACTIVE for an upcoming sale", async () => {
      const futureSale = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: {
          productName: "Future Widget",
          totalStock: 10,
          startTime: new Date(Date.now() + 600_000).toISOString(),
          endTime: new Date(Date.now() + 1_200_000).toISOString(),
        },
      });
      const futureId = futureSale.json().saleId;

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "early_user", saleId: futureId },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("SALE_NOT_ACTIVE");
    });

    it("returns 409 SALE_NOT_ACTIVE for an ended sale", async () => {
      const endedSale = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: {
          productName: "Past Widget",
          totalStock: 10,
          startTime: new Date(Date.now() - 120_000).toISOString(),
          endTime: new Date(Date.now() - 60_000).toISOString(),
        },
      });
      const endedId = endedSale.json().saleId;

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "late_buyer", saleId: endedId },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("SALE_NOT_ACTIVE");
    });
  });

  // ─── Purchase (async mode) ─────────────────────────────────────────────────

  describe("POST /api/v1/purchase — async mode", () => {
    let saleId: string;

    beforeEach(async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: activeSalePayload,
      });
      saleId = res.json().saleId;
      await getRedisClient().set("system:purchase_mode", "async");
    });

    afterEach(async () => {
      await getRedisClient().set("system:purchase_mode", "sync");
    });

    it("queues purchase and returns 202", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "async_user_1", saleId },
      });
      expect(res.statusCode).toBe(202);
      const body = res.json();
      expect(body.status).toBe("queued");
      expect(body.purchaseId).toBeDefined();
      expect(body.mode).toBe("async");
      expect(body.message).toMatch(/poll/i);
    });
  });

  // ─── Purchase Status ───────────────────────────────────────────────────────

  describe("GET /api/v1/purchase/status", () => {
    let saleId: string;

    beforeEach(async () => {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/admin/sale",
        payload: activeSalePayload,
      });
      saleId = res.json().saleId;
      await getRedisClient().set("system:purchase_mode", "sync");
    });

    it("returns confirmed after a successful sync purchase", async () => {
      await app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: "status_user_1", saleId },
      });
      const res = await app.inject({
        method: "GET",
        url: `/api/v1/purchase/status?userId=status_user_1&saleId=${saleId}`,
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().status).toBe("confirmed");
    });

    it("returns not_purchased for a user who never purchased", async () => {
      const res = await app.inject({
        method: "GET",
        url: `/api/v1/purchase/status?userId=ghost_user&saleId=${saleId}`,
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().status).toBe("not_purchased");
    });

    it("returns 400 when userId query param is missing", async () => {
      const res = await app.inject({
        method: "GET",
        url: `/api/v1/purchase/status?saleId=${saleId}`,
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 400 when saleId query param is missing", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/purchase/status?userId=u1",
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ─── Unknown route (404) ───────────────────────────────────────────────────

  describe("Unknown routes", () => {
    it("returns 404 NOT_FOUND for unknown path", async () => {
      const res = await app.inject({ method: "GET", url: "/api/v1/unknown" });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });
  });
});
