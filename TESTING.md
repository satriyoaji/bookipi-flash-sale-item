# Testing Guide

Complete step-by-step instructions for every test type in the Flash Sale System.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Unit Tests — 100% Coverage](#2-unit-tests--100-coverage)
3. [Integration Tests](#3-integration-tests)
4. [Load Tests (k6)](#4-load-tests-k6)
5. [Stress Tests (k6)](#5-stress-tests-k6)
6. [Frontend Unit Tests (Vitest)](#6-frontend-unit-tests-vitest)
7. [CI / Automated Runs](#7-ci--automated-runs)

---

## 1. Prerequisites

### Node.js & npm
```bash
node --version   # must be >= 20
npm --version    # must be >= 9
```

### Docker & Docker Compose
```bash
docker --version          # >= 24
docker compose version    # >= 2.20
```

### k6 (for load/stress tests only)
```bash
# macOS
brew install k6

# Linux
sudo gpg -k
sudo gpg --no-default-keyring \
  --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
  --keyserver hkp://keyserver.ubuntu.com:80 \
  --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] \
  https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install k6

# verify
k6 version
```

### Install backend dependencies
```bash
cd backend
npm install
```

---

## 2. Unit Tests — 100% Coverage

Unit tests run in-process with Jest + ts-jest. **No infrastructure required.**

### Run all unit tests
```bash
cd backend
npm run test:unit
```

### Run with coverage report
```bash
cd backend
npm run test:unit:coverage
```

Expected output:
```
Test Suites: 11 passed, 11 total
Tests:       65 passed, 65 total

All files  | % Stmts | % Branch | % Funcs | % Lines
           |   100   |   100    |   100   |   100
```

### Run a single test file
```bash
cd backend
npx jest tests/unit/FlashSale.test.ts
```

### Watch mode (re-runs on file save)
```bash
cd backend
npx jest --selectProjects unit --watch
```

### What is covered

| File | Description |
|---|---|
| `FlashSale.test.ts` | Domain entity: all status transitions, canPurchase logic |
| `Purchase.test.ts` | Domain entity: confirm(), fail(), optional fields |
| `AttemptPurchase.test.ts` | Core use case: sync/async mode, all reservation outcomes |
| `AttemptPurchaseBranches.test.ts` | Additional branches: ended sale, no_stock_key, unexpected outcome |
| `GetSaleStatus.test.ts` | Use case: all status variants, Redis fallback, cache errors |
| `CheckUserPurchase.test.ts` | Use case: all 6 resolution paths (confirmed/pending/failed/not_purchased) |
| `SeedFlashSale.test.ts` | Use case: create sale, Redis key cleanup |
| `Strategies.test.ts` | SyncPurchaseStrategy + AsyncPurchaseStrategy: success & rollback paths |
| `Errors.test.ts` | All error classes: codes, status codes, toJSON(), details |
| `EnvConfig.test.ts` | env.ts: valid parse, invalid parse throws |
| `Logger.test.ts` | logger.ts: test mode (silent) + development transport branch |

---

## 3. Integration Tests

Integration tests start a real Fastify app connected to live Redis + MongoDB.
They are skipped automatically unless `RUN_INTEGRATION=1` is set.

### Step 1 — Start test infrastructure
```bash
# From project root
docker compose -f docker-compose.test.yml up -d

# Wait for services to be healthy (~15 s)
docker compose -f docker-compose.test.yml ps
```

All three services should show `healthy` before proceeding.

### Step 2 — Run integration tests
```bash
cd backend
RUN_INTEGRATION=1 \
  MONGO_URI=mongodb://localhost:27018/flashsale_test \
  REDIS_URL=redis://localhost:6380 \
  RABBITMQ_URL=amqp://guest:guest@localhost:5673 \
  npm run test:integration
```

### Step 3 — Tear down
```bash
docker compose -f docker-compose.test.yml down -v
```

### What is tested

**`oversell.test.ts`** — Concurrency correctness:
- 200 concurrent requests against a 50-stock sale → exactly 50 confirmed
- Redis stock bottoms at exactly 0
- Same user twice → second request gets `ALREADY_PURCHASED`

**`api.test.ts`** — Full API surface:

| Endpoint | Cases |
|---|---|
| `GET /health` | 200, all service statuses present |
| `GET /sale/status` | 404 before seed, 200 active/sold_out/upcoming/ended after |
| `POST /admin/sale` | 201 success, 400 missing fields, 400 invalid totalStock |
| `GET /admin/purchase-mode` | 200 with mode + source |
| `POST /admin/purchase-mode` | switch to async, switch back to sync, 400 invalid mode |
| `POST /purchase` (sync) | 200 confirm, 409 ALREADY_PURCHASED, 409 SOLD_OUT, 400 missing fields, 404 unknown saleId, 409 SALE_NOT_ACTIVE (upcoming), 409 SALE_NOT_ACTIVE (ended) |
| `POST /purchase` (async) | 202 queued, correct purchaseId + mode |
| `GET /purchase/status` | confirmed after sync purchase, not_purchased for unknown user, 400 missing params |
| Unknown route | 404 NOT_FOUND |

---

## 4. Load Tests (k6)

Load tests validate **steady-state throughput** at realistic production concurrency.
Requires the full stack running.

### Step 1 — Start the full stack
```bash
# From project root
cp .env.example .env        # adjust if needed
docker compose up -d

# Wait until all services are healthy (~30 s)
docker compose ps
```

### Step 2 — Seed a flash sale
```bash
SALE=$(curl -s -X POST http://localhost:4000/api/v1/admin/sale \
  -H 'Content-Type: application/json' \
  -d '{
    "productName": "Load Test Widget",
    "totalStock": 10000,
    "startTime": "'$(date -u +"%Y-%m-%dT%H:%M:%SZ")'",
    "endTime": "'$(date -u -v+2H +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || date -u -d '+2 hours' +"%Y-%m-%dT%H:%M:%SZ")'"}')

echo $SALE
SALE_ID=$(echo $SALE | python3 -c "import sys,json; print(json.load(sys.stdin)['saleId'])")
echo "Sale ID: $SALE_ID"
```

### Step 3 — Run the load test
```bash
cd backend

BASE_URL=http://localhost:4000/api/v1 \
SALE_ID=$SALE_ID                      \
STOCK=10000                           \
npm run test:load
```

Or directly with k6:
```bash
BASE_URL=http://localhost:4000/api/v1 \
SALE_ID=$SALE_ID                      \
STOCK=10000                           \
k6 run backend/tests/stress/k6/load-test.js
```

### Scenarios in `load-test.js`

| Scenario | Type | Rate | Duration | Validates |
|---|---|---|---|---|
| `sale_status_readers` | constant-arrival-rate | 200 RPS | 2 min | Read throughput, cache effectiveness |
| `purchase_writers` | ramping-arrival-rate | 10→100 RPS | ~2.5 min | Write path, no oversell |
| `health_monitor` | constant-arrival-rate | 5 RPS | 2 min | Background ops monitoring |

### Pass criteria
- `http_req_failed` < 1%
- `http_req_duration` p95 < 500 ms
- `load_purchase_latency` p95 < 400 ms
- `load_sale_read_latency` p95 < 200 ms
- `load_error_rate` < 1%

---

## 5. Stress Tests (k6)

Stress tests **push the system beyond its limits** to find failure modes
(oversell, latency explosion, connection pool exhaustion).

### Step 1 — Start the full stack and seed a high-stock sale
```bash
docker compose up -d

SALE=$(curl -s -X POST http://localhost:4000/api/v1/admin/sale \
  -H 'Content-Type: application/json' \
  -d '{
    "productName": "Stress Widget",
    "totalStock": 100000,
    "startTime": "'$(date -u +"%Y-%m-%dT%H:%M:%SZ")'",
    "endTime": "'$(date -u -v+3H +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || date -u -d '+3 hours' +"%Y-%m-%dT%H:%M:%SZ")'"}')

SALE_ID=$(echo $SALE | python3 -c "import sys,json; print(json.load(sys.stdin)['saleId'])")
echo "Sale ID: $SALE_ID"
```

### Step 2 — Run all three stress scenarios (full ~24 min)
```bash
cd backend

BASE_URL=http://localhost:4000/api/v1 \
SALE_ID=$SALE_ID                      \
STOCK=100000                          \
npm run test:stress
```

### Step 2 (alternative) — Run a single scenario

**Spike** — instant thundering-herd burst, 5 000 RPS for 30 s:
```bash
BASE_URL=http://localhost:4000/api/v1 \
SALE_ID=$SALE_ID                      \
STOCK=100000                          \
SCENARIO=spike                        \
k6 run backend/tests/stress/k6/purchase-storm.js
```

**Soak** — sustained 500 RPS for 10 min (endurance / memory leak detection):
```bash
BASE_URL=http://localhost:4000/api/v1 \
SALE_ID=$SALE_ID                      \
STOCK=100000                          \
SCENARIO=soak                         \
k6 run backend/tests/stress/k6/purchase-storm.js
```

**Breakpoint** — ramp 100 → 8 000 RPS to find the system ceiling:
```bash
BASE_URL=http://localhost:4000/api/v1 \
SALE_ID=$SALE_ID                      \
STOCK=100000                          \
SCENARIO=breakpoint                   \
k6 run backend/tests/stress/k6/purchase-storm.js
```

### Scenarios in `purchase-storm.js`

| Scenario | Peak RPS | Duration | Purpose |
|---|---|---|---|
| `spike` | 5 000 | 35 s | Flash-sale opening burst — no oversell under thundering herd |
| `soak` | 500 | 10 min | Memory leaks, connection pool exhaustion over time |
| `breakpoint` | 8 000 | ~7.5 min | Find exact RPS ceiling before error rate exceeds threshold |

### Critical invariant (checked in-test)
After the run the teardown function prints:
```
✅ No oversell: <confirmed> ≤ <stock>
```
If oversell is detected the output shows `❌ OVERSELL DETECTED`.

### Pass criteria (intentionally relaxed for stress)
- `http_req_failed` < 5% (some failures expected at extreme load)
- `http_req_duration` p95 < 1 000 ms
- `stress_error_rate` < 5%
- `confirmed` ≤ `STOCK` at all times (hard invariant, never relaxed)

---

## 6. Frontend Unit Tests (Vitest)

```bash
cd frontend
npm install      # if not already done
npm test         # runs Vitest in watch mode
```

Run once with coverage:
```bash
cd frontend
npm run test -- --run --coverage
```

Currently covers `src/utils/formatters.ts` — `cn()` (class merger) and `formatCountdown()`.

---

## 7. CI / Automated Runs

### Run everything in one shot (local CI simulation)

```bash
# 1. Unit tests
cd backend && npm run test:unit:coverage

# 2. Type-check backend + frontend
cd backend && npx tsc --noEmit
cd ../frontend && npx tsc --noEmit

# 3. Start test infra
cd .. && docker compose -f docker-compose.test.yml up -d
sleep 15

# 4. Integration tests
cd backend
RUN_INTEGRATION=1 \
  MONGO_URI=mongodb://localhost:27018/flashsale_test \
  REDIS_URL=redis://localhost:6380 \
  RABBITMQ_URL=amqp://guest:guest@localhost:5673 \
  npm run test:integration

# 5. Tear down test infra
cd .. && docker compose -f docker-compose.test.yml down -v
```

### Environment variables reference

| Variable | Used by | Default | Description |
|---|---|---|---|
| `RUN_INTEGRATION` | Integration tests | `0` | Set to `1` to enable integration tests |
| `MONGO_URI` | Integration tests | `mongodb://localhost:27017/flashsale` | MongoDB connection string |
| `REDIS_URL` | Integration tests | `redis://localhost:6379` | Redis connection string |
| `RABBITMQ_URL` | Integration tests | `amqp://guest:guest@localhost:5672` | RabbitMQ connection string |
| `BASE_URL` | k6 tests | `http://localhost:4000/api/v1` | API base URL for k6 |
| `SALE_ID` | k6 tests | *(required)* | Sale ID to use for purchase requests |
| `STOCK` | k6 tests | `1000` / `100000` | Expected stock ceiling for oversell assertion |
| `SCENARIO` | Stress test | `all` | `spike`, `soak`, `breakpoint`, or `all` |
