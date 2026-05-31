import { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app";
import { buildContainer } from "../../src/container";
import { connectDatabase, disconnectDatabase } from "../../src/config/database";
import {
  createRedisClient,
  disconnectRedis,
  getRedisClient,
} from "../../src/config/redis";

/**
 * Integration test: the CRITICAL correctness guarantee.
 * Fire N concurrent purchase requests against a sale with M < N stock and
 * assert that EXACTLY M succeed — never oversell.
 *
 * Requires live Redis + MongoDB (see docker-compose.test.yml). The whole
 * suite is skipped automatically when RUN_INTEGRATION !== '1'.
 */
const RUN = process.env.RUN_INTEGRATION === "1";
const d = RUN ? describe : describe.skip;

d("Oversell prevention (concurrent purchases)", () => {
  let app: FastifyInstance;
  let saleId: string;
  const STOCK = 50;
  const USERS = 200;

  let container: ReturnType<typeof buildContainer>;

  beforeAll(async () => {
    createRedisClient();
    await connectDatabase();
    container = buildContainer();
    app = await buildApp({ container });
    await app.ready();
  });

  afterAll(async () => {
    // Purge data so subsequent api.test.ts runs start with an empty database.
    await container.flashSaleRepo.deleteAll();
    await container.purchaseRepo.deleteAll();
    const redis = getRedisClient();
    for (const pattern of ["flash:*", "purchase:result:*"]) {
      const keys = await redis.keys(pattern);
      if (keys.length > 0) await redis.del(...keys);
    }
    await app.close();
    await disconnectRedis();
    await disconnectDatabase();
  });

  beforeEach(async () => {
    const now = Date.now();
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/admin/sale",
      payload: {
        productName: "Limited Widget",
        totalStock: STOCK,
        startTime: new Date(now - 1000).toISOString(),
        endTime: new Date(now + 600_000).toISOString(),
      },
    });
    saleId = res.json().saleId;
    // Force sync mode for deterministic inline confirmation.
    await getRedisClient().set("system:purchase_mode", "sync");
  });

  it(`allows exactly ${STOCK} confirmations out of ${USERS} requests`, async () => {
    const requests = Array.from({ length: USERS }, (_, i) =>
      app.inject({
        method: "POST",
        url: "/api/v1/purchase",
        payload: { userId: `user_${i}`, saleId },
      }),
    );

    const responses = await Promise.all(requests);
    const confirmed = responses.filter((r) => r.statusCode === 200);
    const soldOut = responses.filter((r) => r.statusCode === 409);

    expect(confirmed.length).toBe(STOCK);
    expect(soldOut.length).toBe(USERS - STOCK);

    // Redis stock must bottom out at exactly 0.
    const remaining = await getRedisClient().get(`flash:${saleId}:stock`);
    expect(Number(remaining)).toBe(0);
  });

  it("is idempotent — same user twice yields one confirmation", async () => {
    const first = await app.inject({
      method: "POST",
      url: "/api/v1/purchase",
      payload: { userId: "dup_user", saleId },
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/v1/purchase",
      payload: { userId: "dup_user", saleId },
    });

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("ALREADY_PURCHASED");
  });
});
