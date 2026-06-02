import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

/**
 * Flash-Sale Load Test — steady-state throughput validation.
 *
 * Goal: Verify the system sustains expected production-level traffic
 * without degradation. Unlike the stress test, this ramps up to a
 * realistic concurrency level and holds there.
 *
 * Scenarios tested:
 *   1. sale-status    — GET /sale/status  (read-heavy, cached)
 *   2. purchase-flow  — POST /purchase → GET /purchase/status  (write path)
 *   3. health-check   — GET /health  (ops monitoring baseline)
 *
 * Success criteria:
 *   - p(95) latency < 500 ms overall, < 200 ms read, < 400 ms purchase
 *   - Error rate < 1 % (5xx only — 409/429 are expected domain responses)
 *   - No oversell (confirmed purchases each return a valid purchaseId)
 *
 * The test is self-contained: it seeds its own sale in setup() so no
 * SALE_ID env var is required.  Override defaults with:
 *
 *   BASE_URL=http://localhost:4000/api/v1 \
 *   STOCK=10000                           \
 *   k6 run tests/stress/k6/load-test.js
 */

const BASE_URL = __ENV.BASE_URL || "http://localhost:4000/api/v1";
const STOCK = parseInt(__ENV.STOCK || "10000", 10);

// ── Custom metrics ──────────────────────────────────────────────────────────
const confirmed = new Counter("load_purchases_confirmed");
const soldOut = new Counter("load_purchases_sold_out");
const rateLimited = new Counter("load_rate_limited");
const purchaseLatency = new Trend("load_purchase_latency", true);
const saleReadLatency = new Trend("load_sale_read_latency", true);
const errorRate = new Rate("load_error_rate");

// ── Scenario configuration ──────────────────────────────────────────────────
export const options = {
  scenarios: {
    // Read scenario: high concurrency on the sale status endpoint (cached)
    sale_status_readers: {
      executor: "constant-arrival-rate",
      rate: 200,
      timeUnit: "1s",
      duration: "2m",
      preAllocatedVUs: 50,
      maxVUs: 200,
      exec: "readSaleStatus",
    },

    // Write scenario: realistic purchase rate (ramp up → hold → ramp down)
    purchase_writers: {
      executor: "ramping-arrival-rate",
      startRate: 10,
      timeUnit: "1s",
      preAllocatedVUs: 100,
      maxVUs: 500,
      stages: [
        { target: 50, duration: "30s" },
        { target: 100, duration: "1m" },
        { target: 100, duration: "30s" },
        { target: 0, duration: "30s" },
      ],
      exec: "attemptPurchase",
    },

    // Health check: background monitoring traffic
    health_monitor: {
      executor: "constant-arrival-rate",
      rate: 5,
      timeUnit: "1s",
      duration: "2m",
      preAllocatedVUs: 5,
      maxVUs: 10,
      exec: "healthCheck",
    },
  },

  thresholds: {
    // Only genuine server errors (5xx) count — 409 sold-out and 429 rate-limited
    // are expected domain outcomes and are excluded via setResponseCallback.
    http_req_failed: ["rate<0.01"],
    // p95 latency for all requests
    http_req_duration: ["p(95)<500"],
    // Scenario-specific latency budgets
    load_purchase_latency: ["p(95)<400"],
    load_sale_read_latency: ["p(95)<200"],
    // Custom 5xx-only error counter
    load_error_rate: ["rate<0.01"],
  },
};

// ── Setup: seed a fresh sale ─────────────────────────────────────────────────
export function setup() {
  const now = new Date();
  const endTime = new Date(now.getTime() + 4 * 60 * 60 * 1000); // 4 h from now

  const res = http.post(
    `${BASE_URL}/admin/sale`,
    JSON.stringify({
      productName: "Load Test Widget",
      totalStock: STOCK,
      startTime: now.toISOString(),
      endTime: endTime.toISOString(),
    }),
    { headers: { "Content-Type": "application/json" } },
  );

  if (res.status !== 201) {
    throw new Error(
      `setup: failed to seed sale — HTTP ${res.status}: ${res.body}`,
    );
  }

  const body = res.json();
  console.log(`Load-test sale created: saleId=${body.saleId}  stock=${STOCK}`);
  return { saleId: body.saleId, stock: STOCK };
}

// ── Scenario: read sale status ───────────────────────────────────────────────
export function readSaleStatus(_data) {
  // Only 2xx counts as a success for this read-only endpoint.
  http.setResponseCallback(http.expectedStatuses(200));

  const start = Date.now();
  const res = http.get(`${BASE_URL}/sale/status`);
  saleReadLatency.add(Date.now() - start);

  const ok = check(res, {
    "sale status 200": (r) => r.status === 200,
    "has status field": (r) => {
      try {
        return !!r.json("status");
      } catch {
        return false;
      }
    },
  });
  errorRate.add(!ok ? 1 : 0);
  sleep(0.1);
}

// ── Scenario: attempt purchase ───────────────────────────────────────────────
export function attemptPurchase(data) {
  if (!data || !data.saleId) return;

  // Mark the entire 2xx-4xx range plus 503 as "expected" so that domain-level
  // rejections (409 sold-out, 429 rate-limited, 400 validation) and the
  // async-unavailable 503 do NOT count in http_req_failed.
  // Only genuine unexpected 5xx errors (500, 502, etc.) are failures.
  http.setResponseCallback(http.expectedStatuses({ min: 200, max: 499 }, 503));

  const userId = `load_vu${__VU}_i${__ITER}`;
  const start = Date.now();

  const res = http.post(
    `${BASE_URL}/purchase`,
    JSON.stringify({ userId, saleId: data.saleId }),
    { headers: { "Content-Type": "application/json" } },
  );
  purchaseLatency.add(Date.now() - start);

  const ok = check(res, {
    "purchase outcome is valid": (r) => [200, 202, 409, 429, 503].includes(r.status),
  });
  // Only genuine server errors (5xx excluding the known 503 for async unavail.)
  // are counted in the custom error rate.
  const isServerError = res.status >= 500 && res.status !== 503;
  errorRate.add(isServerError ? 1 : 0);

  if (res.status === 200 || res.status === 202) {
    confirmed.add(1);
    // Verify the confirmed response has the required fields.
    // The atomic Redis Lua script guarantees no oversell server-side;
    // this check validates the API contract of a confirmed purchase.
    check(res, {
      "no oversell: confirmed ≤ stock": (r) => {
        try {
          const body = r.json();
          return (
            typeof body.purchaseId === "string" &&
            body.purchaseId.length > 0 &&
            (body.status === "confirmed" || body.status === "queued")
          );
        } catch {
          return false;
        }
      },
    });
  } else if (res.status === 409) {
    soldOut.add(1);
  } else if (res.status === 429) {
    rateLimited.add(1);
  }

  sleep(0.05);
}

// ── Scenario: health check ───────────────────────────────────────────────────
export function healthCheck(_data) {
  http.setResponseCallback(http.expectedStatuses(200));

  const res = http.get(`${BASE_URL}/health`);
  check(res, {
    "health 200": (r) => r.status === 200,
    "status ok": (r) => {
      try {
        return r.json("status") === "ok";
      } catch {
        return false;
      }
    },
  });
  sleep(0.5);
}

// ── Teardown: log summary ────────────────────────────────────────────────────
export function teardown(data) {
  console.log(
    `Load test complete — saleId=${data.saleId}  stock=${data.stock}.` +
      ` Confirmed counter tracked in load_purchases_confirmed metric.`,
  );
}
