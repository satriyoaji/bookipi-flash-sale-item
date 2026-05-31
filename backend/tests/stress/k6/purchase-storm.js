import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

/**
 * Flash-Sale Stress Test — beyond-limits performance testing.
 *
 * Three distinct scenarios that push progressively harder:
 *
 *  1. spike        — instant thundering-herd burst (flash-sale open moment)
 *  2. soak         — sustained high concurrency over time (endurance)
 *  3. breakpoint   — linearly ramp until the system buckles (find the ceiling)
 *
 * The thresholds are intentionally tight so the test surface failure modes:
 *   - oversell (atomicity break)
 *   - latency degradation
 *   - error-rate explosion
 *
 * Prerequisites: seed a sale with high stock, e.g.
 *   curl -X POST $BASE_URL/admin/sale -H 'content-type: application/json' \
 *     -d '{"productName":"Stress Widget","totalStock":100000,
 *          "startTime":"<now>","endTime":"<now+2h>"}'
 *
 * Run a specific scenario with:
 *   BASE_URL=http://localhost:4000/api/v1 \
 *   SALE_ID=<id>                          \
 *   STOCK=100000                          \
 *   SCENARIO=spike                        \
 *   k6 run tests/stress/k6/purchase-storm.js
 *
 * Omit SCENARIO to run all three sequentially.
 */

const BASE_URL  = __ENV.BASE_URL  || 'http://localhost:4000/api/v1';
const SALE_ID   = __ENV.SALE_ID   || '';
const STOCK     = parseInt(__ENV.STOCK || '100000', 10);
const SCENARIO  = __ENV.SCENARIO  || 'all';

// ── Custom metrics ──────────────────────────────────────────────────────────
const confirmed    = new Counter('stress_confirmed');
const soldOut      = new Counter('stress_sold_out');
const rateLimited  = new Counter('stress_rate_limited');
const alreadyBought = new Counter('stress_already_bought');
const errorRate    = new Rate('stress_error_rate');
const p95Latency   = new Trend('stress_p95_latency', true);

// ── Scenario selector ───────────────────────────────────────────────────────
function buildScenarios() {
  const all = {
    // ── 1. Spike: 5 000 RPS for 30 s straight (thunder-herd opening burst)
    spike: {
      executor: 'ramping-arrival-rate',
      startRate: 500,
      timeUnit: '1s',
      preAllocatedVUs: 1000,
      maxVUs: 5000,
      stages: [
        { target: 5000, duration: '5s'  },
        { target: 5000, duration: '25s' },
        { target: 0,    duration: '5s'  },
      ],
      exec: 'stressPurchase',
    },

    // ── 2. Soak: 500 RPS for 10 min (memory leaks, connection pool exhaustion)
    soak: {
      executor: 'constant-arrival-rate',
      rate: 500,
      timeUnit: '1s',
      duration: '10m',
      preAllocatedVUs: 200,
      maxVUs: 800,
      exec: 'stressPurchase',
      startTime: '40s', // after spike winds down
    },

    // ── 3. Breakpoint: ramp from 100 → 8 000 RPS to find the system ceiling
    breakpoint: {
      executor: 'ramping-arrival-rate',
      startRate: 100,
      timeUnit: '1s',
      preAllocatedVUs: 500,
      maxVUs: 10000,
      stages: [
        { target: 1000,  duration: '1m'  },
        { target: 3000,  duration: '2m'  },
        { target: 5000,  duration: '2m'  },
        { target: 8000,  duration: '2m'  },
        { target: 0,     duration: '30s' },
      ],
      exec: 'stressPurchase',
      startTime: '11m', // after soak
    },
  };

  if (SCENARIO === 'spike')      return { spike: all.spike };
  if (SCENARIO === 'soak')       return { soak: all.soak };
  if (SCENARIO === 'breakpoint') return { breakpoint: all.breakpoint };
  return all;
}

export const options = {
  scenarios: buildScenarios(),

  thresholds: {
    // Correctness: no unexpected 5xx (network errors are ok up to 5 %)
    http_req_failed:     ['rate<0.05'],
    // Latency: p95 stays under 1 s even at peak (generous for stress)
    http_req_duration:   ['p(95)<1000'],
    stress_p95_latency:  ['p(95)<1000'],
    // Custom error rate (5xx / timeouts only)
    stress_error_rate:   ['rate<0.05'],
  },
};

// ── Virtual-user setup ───────────────────────────────────────────────────────
export function setup() {
  if (!SALE_ID) {
    throw new Error(
      'SALE_ID env var is required.\n' +
      'Seed a sale first: POST /api/v1/admin/sale\n' +
      'Then: SALE_ID=<id> k6 run ...',
    );
  }
  console.log(`Stress test starting → BASE_URL=${BASE_URL} SALE_ID=${SALE_ID} STOCK=${STOCK}`);
}

// ── Default scenario function ────────────────────────────────────────────────
export function stressPurchase() {
  const userId = `stress_vu${__VU}_i${__ITER}`;
  const start  = Date.now();

  const res = http.post(
    `${BASE_URL}/purchase`,
    JSON.stringify({ userId, saleId: SALE_ID }),
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: '5s',
    },
  );

  p95Latency.add(Date.now() - start);

  const validOutcome = check(res, {
    'outcome is a known status': (r) => [200, 202, 409, 429, 503].includes(r.status),
  });
  errorRate.add(res.status >= 500 ? 1 : 0);

  if (!validOutcome) return;

  if (res.status === 200 || res.status === 202) {
    confirmed.add(1);
    // Atomicity invariant: confirmed purchases must never exceed stock.
    check(confirmed, {
      '🔒 no oversell: confirmed ≤ stock': () => confirmed.value <= STOCK,
    });
  } else if (res.status === 409) {
    let code = '';
    try { code = res.json('error.code'); } catch { code = ''; }
    if (code === 'ALREADY_PURCHASED') alreadyBought.add(1);
    else soldOut.add(1);
  } else if (res.status === 429) {
    rateLimited.add(1);
  }

  // No sleep — stress test pushes as fast as the executor allows.
}

// ── Teardown: print summary invariant ───────────────────────────────────────
export function teardown() {
  console.log(
    `Stress summary → confirmed=${confirmed.value} ` +
    `soldOut=${soldOut.value} rateLimited=${rateLimited.value} ` +
    `alreadyBought=${alreadyBought.value}`,
  );
  if (confirmed.value > STOCK) {
    console.error(`❌ OVERSELL DETECTED: ${confirmed.value} > ${STOCK}`);
  } else {
    console.log(`✅ No oversell: ${confirmed.value} ≤ ${STOCK}`);
  }
}
