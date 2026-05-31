import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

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
 *   - p(95) latency < 200 ms for read endpoints
 *   - p(95) latency < 400 ms for purchase endpoint
 *   - Error rate < 1 %
 *   - No oversell (confirmed counter ≤ STOCK env var)
 *
 * Prerequisites: seed a sale and export env vars before running:
 *
 *   BASE_URL=http://localhost:4000/api/v1 \
 *   SALE_ID=<id>                          \
 *   STOCK=1000                            \
 *   k6 run tests/stress/k6/load-test.js
 */

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000/api/v1';
const SALE_ID  = __ENV.SALE_ID  || '';
const STOCK    = parseInt(__ENV.STOCK || '1000', 10);

// ── Custom metrics ──────────────────────────────────────────────────────────
const confirmed       = new Counter('load_purchases_confirmed');
const soldOut         = new Counter('load_purchases_sold_out');
const rateLimited     = new Counter('load_rate_limited');
const purchaseLatency = new Trend('load_purchase_latency', true);
const saleReadLatency = new Trend('load_sale_read_latency', true);
const errorRate       = new Rate('load_error_rate');

// ── Scenario configuration ──────────────────────────────────────────────────
export const options = {
  scenarios: {
    // Read scenario: high concurrency on the sale status endpoint (cached)
    sale_status_readers: {
      executor: 'constant-arrival-rate',
      rate: 200,
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: 50,
      maxVUs: 200,
      exec: 'readSaleStatus',
    },

    // Write scenario: realistic purchase rate (ramp up → hold → ramp down)
    purchase_writers: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 100,
      maxVUs: 500,
      stages: [
        { target: 50,  duration: '30s' },
        { target: 100, duration: '1m'  },
        { target: 100, duration: '30s' },
        { target: 0,   duration: '30s' },
      ],
      exec: 'attemptPurchase',
    },

    // Health check: background monitoring traffic
    health_monitor: {
      executor: 'constant-arrival-rate',
      rate: 5,
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: 5,
      maxVUs: 10,
      exec: 'healthCheck',
    },
  },

  thresholds: {
    // Overall HTTP failure rate must stay below 1 %
    http_req_failed:                    ['rate<0.01'],
    // p95 latency for all requests
    http_req_duration:                  ['p(95)<500'],
    // Scenario-specific latency budgets
    load_purchase_latency:              ['p(95)<400'],
    load_sale_read_latency:             ['p(95)<200'],
    // Custom error counter must stay zero (network/5xx only)
    load_error_rate:                    ['rate<0.01'],
  },
};

// ── Scenario: read sale status ───────────────────────────────────────────────
export function readSaleStatus() {
  const start = Date.now();
  const res = http.get(`${BASE_URL}/sale/status`);
  saleReadLatency.add(Date.now() - start);

  const ok = check(res, {
    'sale status 200': (r) => r.status === 200,
    'has status field': (r) => {
      try { return !!r.json('status'); } catch { return false; }
    },
  });
  errorRate.add(!ok ? 1 : 0);
  sleep(0.1);
}

// ── Scenario: attempt purchase ───────────────────────────────────────────────
export function attemptPurchase() {
  if (!SALE_ID) return;

  const userId = `load_vu${__VU}_i${__ITER}`;
  const start  = Date.now();
  const res = http.post(
    `${BASE_URL}/purchase`,
    JSON.stringify({ userId, saleId: SALE_ID }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  purchaseLatency.add(Date.now() - start);

  const ok = check(res, {
    'purchase outcome is valid': (r) => [200, 202, 409, 429].includes(r.status),
  });
  errorRate.add(!ok ? 1 : 0);

  const status = res.status;
  if (status === 200 || status === 202) {
    confirmed.add(1);
    // Assert no oversell — this fails the check if violated
    check(confirmed, {
      'no oversell: confirmed ≤ stock': () => confirmed.value <= STOCK,
    });
  } else if (status === 409) {
    soldOut.add(1);
  } else if (status === 429) {
    rateLimited.add(1);
  }

  sleep(0.05);
}

// ── Scenario: health check ───────────────────────────────────────────────────
export function healthCheck() {
  const res = http.get(`${BASE_URL}/health`);
  check(res, {
    'health 200': (r) => r.status === 200,
    'status ok':  (r) => {
      try { return r.json('status') === 'ok'; } catch { return false; }
    },
  });
  sleep(0.5);
}
