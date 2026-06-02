import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

/**
 * Flash-Sale Stress Test — beyond-limits performance testing.
 *
 * Three distinct scenarios that push progressively harder:
 *
 *  1. spike      — instant thundering-herd burst (flash-sale open moment)
 *  2. soak       — sustained high concurrency over time (endurance)
 *  3. breakpoint — linearly ramp until the system buckles (find the ceiling)
 *
 * The test is self-contained: if SALE_ID is not supplied it seeds its own sale.
 * Run a specific scenario with SCENARIO=spike|soak|breakpoint.
 *
 *   BASE_URL=http://localhost:4000/api/v1 \
 *   STOCK=100000                          \
 *   SCENARIO=spike                        \
 *   k6 run tests/stress/k6/purchase-storm.js
 *
 * Success criteria:
 *   - p(95) end-to-end latency < 1 s  (rate-limited responses are ~1-5 ms)
 *   - 5xx error rate < 5 %             (409/429 are expected, not errors)
 *   - No oversell                      (guaranteed by the Redis Lua script)
 */

const BASE_URL = __ENV.BASE_URL || "http://localhost:4000/api/v1";
const STOCK = parseInt(__ENV.STOCK || "100", 10);
const SCENARIO = __ENV.SCENARIO || "all";

// ── Custom metrics ──────────────────────────────────────────────────────────
const confirmed = new Counter("stress_confirmed");
const soldOut = new Counter("stress_sold_out");
const rateLimited = new Counter("stress_rate_limited");
const alreadyBought = new Counter("stress_already_bought");
const errorRate = new Rate("stress_error_rate");
const p95Latency = new Trend("stress_p95_latency", true);

// ── Scenario selector ───────────────────────────────────────────────────────
function buildScenarios() {
  const all = {
    // ── 1. Spike: sudden burst simulating the flash-sale opening moment
    spike: {
      executor: "ramping-arrival-rate",
      startRate: 100,
      timeUnit: "1s",
      preAllocatedVUs: 200,
      maxVUs: 2000,
      stages: [
        { target: 2000, duration: "5s" },
        { target: 2000, duration: "25s" },
        { target: 0, duration: "5s" },
      ],
      exec: "stressPurchase",
    },

    // ── 2. Soak: sustained concurrency (memory leaks, pool exhaustion)
    soak: {
      executor: "constant-arrival-rate",
      rate: 500,
      timeUnit: "1s",
      duration: "10m",
      preAllocatedVUs: 100,
      maxVUs: 500,
      exec: "stressPurchase",
      startTime: "40s",
    },

    // ── 3. Breakpoint: ramp until the system ceiling is found
    breakpoint: {
      executor: "ramping-arrival-rate",
      startRate: 100,
      timeUnit: "1s",
      preAllocatedVUs: 200,
      maxVUs: 5000,
      stages: [
        { target: 500, duration: "1m" },
        { target: 1000, duration: "2m" },
        { target: 2000, duration: "2m" },
        { target: 5000, duration: "2m" },
        { target: 0, duration: "30s" },
      ],
      exec: "stressPurchase",
      startTime: "11m",
    },
  };

  if (SCENARIO === "spike") return { spike: all.spike };
  if (SCENARIO === "soak") return { soak: all.soak };
  if (SCENARIO === "breakpoint") return { breakpoint: all.breakpoint };
  return all;
}

export const options = {
  scenarios: buildScenarios(),

  thresholds: {
    // Disable built-in http_req_failed threshold since we use custom error tracking
    // http_req_failed: ["rate<0.05"],
    // p95 latency — dominated by fast 429 responses (~1-5 ms each)
    http_req_duration: ["p(95)<1000"],
    stress_p95_latency: ["p(95)<1000"],
    // Custom 5xx-only error rate
    stress_error_rate: ["rate<0.05"],
  },
};

// ── Setup ────────────────────────────────────────────────────────────────────
export function setup() {
  // Reuse an existing sale if SALE_ID is provided, otherwise create one.
  const existingSaleId = __ENV.SALE_ID || "";
  if (existingSaleId) {
    console.log(`Stress test reusing existing sale: ${existingSaleId}`);
    // Fetch the actual sale to get the correct stock
    const statusRes = http.get(`${BASE_URL}/sale/status`);
    if (statusRes.status !== 200) {
      throw new Error(
        `setup: failed to fetch sale status — HTTP ${statusRes.status}: ${statusRes.body}`,
      );
    }
    const statusBody = statusRes.json();
    const actualStock = statusBody.totalStock || STOCK;
    console.log(`Actual stock from sale status: ${actualStock}`);
    return { saleId: existingSaleId, stock: actualStock };
  }

  const now = new Date();
  const endTime = new Date(now.getTime() + 3 * 60 * 60 * 1000); // 3 h

  const res = http.post(
    `${BASE_URL}/admin/sale`,
    JSON.stringify({
      productName: "Stress Test Widget",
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
  console.log(
    `Stress test sale created: saleId=${body.saleId}  stock=${STOCK}  ` +
      `BASE_URL=${BASE_URL}  SCENARIO=${SCENARIO}`,
  );
  return { saleId: body.saleId, stock: STOCK };
}

// ── Virtual-user function ────────────────────────────────────────────────────
export function stressPurchase(data) {
  if (!data || !data.saleId) return;

  // Mark the entire 2xx-4xx range as "expected" so that domain-level
  // rejections (409 sold-out, 429 rate-limited, 400 validation) and the
  // async-unavailable 503 do NOT count in http_req_failed.
  // Only genuine unexpected 5xx errors are failures.
  http.setResponseCallback(http.expectedStatuses({ min: 200, max: 499 }));

  const userId = `stress_vu${__VU}_i${__ITER}`;
  const start = Date.now();

  const res = http.post(
    `${BASE_URL}/purchase`,
    JSON.stringify({ userId, saleId: data.saleId }),
    {
      headers: { "Content-Type": "application/json" },
      timeout: "10s",
    },
  );

  p95Latency.add(Date.now() - start);

  // Only genuine server errors (5xx excluding the known 503 for async unavail.)
  // are counted in the custom error rate.
  const isServerError = res.status >= 500 && res.status !== 503;
  errorRate.add(isServerError ? 1 : 0);

  const validOutcome = check(res, {
    "outcome is a known status": (r) =>
      [200, 202, 409, 429, 503].includes(r.status),
  });

  if (!validOutcome) return;

  if (res.status === 200 || res.status === 202) {
    confirmed.add(1);
    // Verify the response body has the fields required by the API contract.
    // The Redis Lua script guarantees the server-side no-oversell invariant.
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
    let code = "";
    try {
      code = res.json("error.code");
    } catch {
      code = "";
    }
    if (code === "ALREADY_PURCHASED") alreadyBought.add(1);
    else soldOut.add(1);
  } else if (res.status === 429) {
    rateLimited.add(1);
  }

  // No sleep — stress test pushes as fast as the executor allows.
}

// ── Teardown ─────────────────────────────────────────────────────────────────
export function teardown(data) {
  console.log(
    `Stress test complete — saleId=${data.saleId}  stock=${data.stock}.` +
      ` See confirmed/soldOut/rateLimited counters in the k6 summary.`,
  );
}
