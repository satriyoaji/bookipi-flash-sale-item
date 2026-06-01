# 🔥 Flash Sale System

A high-throughput flash-sale platform that sells a strictly limited stock of an item to a thundering herd of concurrent buyers **without ever overselling** and while enforcing **one item per user**.

Built with **Fastify + TypeScript** (clean architecture), **Redis** (atomic concurrency control), **RabbitMQ** (async processing), **MongoDB** (durable record of truth), and a **React + Vite + TailwindCSS** frontend. The whole stack runs with a single `docker-compose up`.

**Source Code:** [https://github.com/satriyoaji/flash-sale-system](https://github.com/satriyoaji/flash-sale-system)

---

## Table of Contents

- [Key Guarantees](#key-guarantees)
- [Architecture](#architecture)
- [Two Purchase Modes](#two-purchase-modes)
- [How Correctness Is Enforced](#how-correctness-is-enforced)
- [Quick Start](#quick-start)
- [API Reference](#api-reference)
- [Switching Modes Live](#switching-modes-live)
- [Testing](#testing)
- [Project Structure](#project-structure)
- [Design Decisions & Trade-offs](#design-decisions--trade-offs)

---

## Key Guarantees

- **No overselling** — stock can never go below zero, even under massive concurrency.
- **One per user** — enforced at *both* the Redis layer (atomic) and the MongoDB layer (unique index).
- **No orphaned reservations** — if the durable write fails, the Redis reservation is rolled back (inline in sync mode, by the worker in async mode).
- **Sale window enforced** — purchases are rejected before `startTime` and after `endTime`.
- **Crash-safe** — boot-time reconciliation rebuilds the Redis stock counter from confirmed MongoDB purchases if it goes missing.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  React Frontend (Vite + Tailwind)  ──nginx /api──▶  Fastify   │
└─────────────────────────────────────────────────────────────┘
                                                      │
                       ┌──────────────────────────────┼───────────────┐
                       ▼                               ▼               ▼
                 ┌───────────┐                  ┌────────────┐   ┌──────────┐
                 │   Redis   │  atomic Lua       │  MongoDB   │   │ RabbitMQ │
                 │ stock +   │  reserve/rollback │ purchases  │   │  queue   │
                 │ user lock │                   │ (truth)    │   │ (async)  │
                 └───────────┘                  └────────────┘   └────┬─────┘
                                                                      │
                                                              ┌───────▼────────┐
                                                              │ Purchase Worker │
                                                              │ manual-ack +    │
                                                              │ Redis rollback  │
                                                              └─────────────────┘
```

**Layering (backend, clean architecture):**

- **Domain** — entities (`FlashSale`, `Purchase`), value objects, repository interfaces. No framework code.
- **Application** — use cases (`AttemptPurchase`, `SeedFlashSale`), purchase strategies (sync/async) selected by a factory, service interfaces.
- **Infrastructure** — Fastify HTTP layer, Mongo repositories, Redis stock service (Lua), RabbitMQ publisher/worker.

---

## Two Purchase Modes

The system ships with a **strategy pattern** so the same use case runs in either mode. The active mode is read from a Redis flag (`system:purchase_mode`) so all API instances stay in sync, and falls back to the `PURCHASE_MODE` env var at startup.

| | **Sync (default)** | **Async** |
|---|---|---|
| Flow | Redis reserve → MongoDB write inline | Redis reserve → publish to RabbitMQ → worker writes MongoDB |
| Response | `200 confirmed` | `202 queued` (client polls `/purchase/status`) |
| Best for | Simplicity, easy debugging, lower latency at moderate load | Smoothing extreme write spikes, decoupling |
| Rollback on failure | Inline, immediately | Worker after max retries → dead-letter queue |

---

## How Correctness Is Enforced

**1. Atomic Redis reservation (single round-trip Lua script).** In one atomic operation the script:
- checks the per-user lock key (`SET NX`) — rejects duplicates,
- checks stock `> 0` and `DECR`s it — prevents overselling,
- rolls back the user lock if stock just ran out.

Returns one of `reserved | sold_out | already_purchased`. Because it is a single Lua script, it is fully atomic across concurrent clients.

**2. Durable MongoDB write with a compound unique index** on `{ saleId, userId }`. Even if two requests somehow slipped past Redis, the database rejects the duplicate. Writes are idempotent upserts, so worker retries can't create duplicates.

**3. Rollback on failure.** If the MongoDB write fails after a successful Redis reservation, the stock `INCR` and user-lock `DEL` are rolled back so the slot is freed — no orphaned reservations.

---

## Quick Start

**Prerequisites:** Docker + Docker Compose.

```bash
# 1. Clone and configure
cd flash-sale-system
cp .env.example .env

# 2. Build and start the full stack
docker-compose up --build

# 3. Seed a flash sale (starts immediately, runs 30 min, stock = 100)
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
END=$(date -u -v+30M +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -d '+30 min' +%Y-%m-%dT%H:%M:%SZ)
curl -X POST http://localhost:4000/api/v1/admin/sale \
  -H "Content-Type: application/json" \
  -d "{\"productName\":\"Limited Edition Drop\",\"totalStock\":100,\"startTime\":\"$NOW\",\"endTime\":\"$END\"}"

# 4. Open the frontend
open http://localhost:3030
```

**Useful endpoints once running:**

- Frontend: <http://localhost:3030>
- API + Swagger docs: <http://localhost:4000/docs>
- RabbitMQ Management UI: <http://localhost:15672> (guest / guest)

---

## Build and Run Instructions

### Option 1: Docker Compose (Recommended)

```bash
# Build and start all services
docker-compose up --build

# Start in detached mode
docker-compose up -d --build

# View logs
docker-compose logs -f

# Stop all services
docker-compose down
```

### Option 2: Build and Run Individual Components

#### Backend Server (Fastify API)

```bash
cd backend

# Install dependencies
npm install

# Set environment variables (copy from .env.example)
export MONGO_URI=mongodb://localhost:27017/flashsale
export REDIS_URL=redis://localhost:6379
export RABBITMQ_URL=amqp://guest:guest@localhost:5672
export PORT=4000
export PURCHASE_MODE=sync  # or 'async'

# Build TypeScript
npm run build

# Run the server
npm run dev
```

#### Backend Worker (RabbitMQ Consumer - for async mode)

```bash
cd backend

# Install dependencies (if not already done)
npm install

# Set environment variables
export MONGO_URI=mongodb://localhost:27017/flashsale
export REDIS_URL=redis://localhost:6379
export RABBITMQ_URL=amqp://guest:guest@localhost:5672

# Build TypeScript
npm run build

# Run the worker
npm run worker
```

#### Frontend (React + Vite)

```bash
cd frontend

# Install dependencies
npm install

# Set API base URL (default: http://localhost:4000)
export VITE_API_URL=http://localhost:4000/api/v1

# Run development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

### Running Tests

#### Unit Tests

```bash
# Backend unit tests
cd backend
npm install
npm run test:unit

# Frontend unit tests
cd frontend
npm install
npm test
```

#### Integration Tests

```bash
# Start test infrastructure
docker-compose -f docker-compose.test.yml up -d

# Run integration tests
cd backend
RUN_INTEGRATION=1 \
  MONGO_URI=mongodb://localhost:27018/flashsale_test \
  REDIS_URL=redis://localhost:6380 \
  RABBITMQ_URL=amqp://guest:guest@localhost:5673 \
  npm run test:integration

# Stop test infrastructure
docker-compose -f docker-compose.test.yml down
```

---

## API Reference

Base URL: `http://localhost:4000/api/v1`

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness + dependency checks |
| `GET` | `/sale/status` | Current sale status, stock, server time |
| `POST` | `/purchase` | Attempt a purchase. `{ userId, saleId }` |
| `GET` | `/purchase/status?userId=&saleId=` | Poll the outcome (used in async mode) |
| `POST` | `/admin/sale` | Create/reset a sale (seed) |
| `GET` | `/admin/purchase-mode` | Inspect the active mode |
| `POST` | `/admin/purchase-mode` | Switch mode live. `{ mode: "sync" \| "async" }` |

**Seed payload (`POST /admin/sale`):**

```json
{
  "productName": "Limited Edition Drop",
  "totalStock": 100,
  "startTime": "2030-01-01T00:00:00Z",
  "endTime": "2030-01-01T00:30:00Z"
}
```

**Purchase responses:**

- `200` — `{ "purchaseId": "...", "status": "confirmed", "mode": "sync" }`
- `202` — `{ "purchaseId": "...", "status": "queued", "mode": "async" }`
- `409` — sold out / already purchased / sale not active (see `error.code`)
- `429` — rate limited

All errors share a typed shape: `{ "error": { "code", "message", "statusCode" } }`.

---

## Switching Modes Live

No restart needed — the worker is always running, so switching to async is instant and lossless:

```bash
# Switch to async (queue + worker)
curl -X POST http://localhost:4000/api/v1/admin/purchase-mode \
  -H "Content-Type: application/json" -d '{"mode":"async"}'

# Switch back to sync
curl -X POST http://localhost:4000/api/v1/admin/purchase-mode \
  -H "Content-Type: application/json" -d '{"mode":"sync"}'
```

Watch the async flow in the RabbitMQ Management UI at <http://localhost:15672>.

---

## Testing

### Unit tests (no infrastructure needed)

```bash
cd backend && npm install && npm run test:unit
cd frontend && npm install && npm test
```

Covers the `FlashSale` domain entity, the `AttemptPurchase` use case (both modes + every failure/rollback path), and frontend formatters.

### Integration tests (real Redis + MongoDB)

The critical concurrency test fires **200 concurrent requests** at a sale with **stock = 50** and asserts **exactly 50** confirmations — proving no overselling.

```bash
docker-compose -f docker-compose.test.yml up -d

cd backend
RUN_INTEGRATION=1 \
  MONGO_URI=mongodb://localhost:27018/flashsale_test \
  REDIS_URL=redis://localhost:6380 \
  RABBITMQ_URL=amqp://guest:guest@localhost:5673 \
  npm run test:integration
```

### Stress Tests

The stress tests use k6 to simulate high-concurrency purchase scenarios and verify the system's correctness under load.

#### Prerequisites

Install k6:
```bash
# macOS
brew install k6

# Linux
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C49F44A3CD8D
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install k6
```

#### Running the Purchase Storm Test

```bash
# 1. Start the full stack
docker-compose up -d --build

# 2. Seed a flash sale with limited stock
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
END=$(date -u -v+30M +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -d '+30 min' +%Y-%m-%dT%H:%M:%SZ)
SALE_RESPONSE=$(curl -s -X POST http://localhost:4000/api/v1/admin/sale \
  -H "Content-Type: application/json" \
  -d "{\"productName\":\"Stress Test Drop\",\"totalStock\":100,\"startTime\":\"$NOW\",\"endTime\":\"$END\"}")
SALE_ID=$(echo $SALE_RESPONSE | jq -r '.id')

echo "Sale ID: $SALE_ID"

# 3. Run the stress test
BASE_URL=http://localhost:4000/api/v1 SALE_ID=$SALE_ID \
  k6 run backend/tests/stress/k6/purchase-storm.js
```

#### Expected Outcomes

The purchase storm test is designed to validate the following:

**Test Configuration:**
- **Virtual Users (VUs):** 100 concurrent users
- **Duration:** 30 seconds
- **Ramp-up:** Immediate (all VUs start at once)
- **Target Stock:** 100 items
- **Expected Requests:** ~3000 total requests (100 VUs × 30 seconds)

**Expected Results:**

1. **No Overselling:** The number of confirmed purchases must never exceed the initial stock (100). Even with 3000+ concurrent requests, exactly 100 should succeed and the rest should receive `409 SOLD_OUT` responses.

2. **No Duplicate Purchases:** Each user ID should only be able to purchase once. The test uses unique user IDs, so this validates the per-user lock mechanism.

3. **Latency Under Load:**
   - p95 latency should remain under 500ms
   - p99 latency should remain under 1s
   - Average latency should be under 200ms

4. **Error Distribution:**
   - `200 OK`: Exactly 100 responses (successful purchases)
   - `409 Conflict`: ~2900 responses (sold out or already purchased)
   - `500 Internal Server Error`: 0 responses (no system failures)

5. **Redis Stock Consistency:** After the test, the Redis stock counter should be exactly 0.

6. **MongoDB Record Count:** MongoDB should have exactly 100 purchase records in the `purchases` collection.

**Sample k6 Output:**
```
✓ Stock never went below zero
✓ Confirmations never exceeded initial stock
✓ No duplicate purchases for same user
✓ p95 latency < 500ms
✓ p99 latency < 1s

checks.........................: 100.00% ✓ 3000/3000
data_received..................: 450 kB 15 kB/s
data_sent......................: 720 kB 24 kB/s
http_req_blocked...............: avg=2ms    min=0s      med=1ms    max=15ms   p(95)=5ms    p(99)=8ms
http_req_connecting............: avg=1ms    min=0s      med=1ms    max=10ms   p(95)=3ms    p(99)=5ms
http_req_duration..............: avg=150ms  min=50ms    med=120ms  max=800ms  p(95)=300ms  p(99)=500ms
{ expected_response:true }....: 100.00% ✓ 3000/3000
```

**Verification Commands:**

After the stress test completes, verify correctness:

```bash
# Check MongoDB purchase count
docker exec flashsale-mongo mongosh flashsale --eval "db.purchases.countDocuments()"

# Check Redis stock
docker exec flashsale-redis redis-cli GET flash:stock

# Check for any failed purchases in logs
docker-compose logs api | grep -i "error\|failed"
```

#### Running Sale Status Stress Test

```bash
# Test the sale status endpoint under load
BASE_URL=http://localhost:4000/api/v1 \
  k6 run backend/tests/stress/k6/sale-status.js
```

This test validates that the status endpoint can handle high read load without degradation.

---

## Project Structure

```
flash-sale-system/
├── backend/            # Fastify API + worker (clean architecture, TS)
│   ├── src/
│   │   ├── domain/         # entities, value objects, repo interfaces
│   │   ├── application/    # use cases, strategies, service interfaces
│   │   ├── infrastructure/ # http, repositories, cache (Redis Lua), messaging
│   │   ├── config/         # env (zod), db, redis, rabbitmq
│   │   ├── shared/         # error hierarchy, logger, types
│   │   ├── app.ts          # Fastify app factory (+ error handler)
│   │   ├── server.ts       # API entrypoint (+ boot reconciliation)
│   │   └── worker.ts       # RabbitMQ consumer entrypoint
│   └── tests/              # unit, integration, stress (k6)
├── frontend/           # React 18 + Vite + Tailwind + TanStack Query
├── docker-compose.yml          # full stack
├── docker-compose.test.yml     # infra for integration tests
└── .env.example
```

---

## Design Decisions & Trade-offs

- **Redis as the concurrency gatekeeper, MongoDB as the source of truth.** Redis gives microsecond atomic operations to absorb the burst; MongoDB gives durability and a unique index as the final correctness backstop.
- **Single Lua script for reservation.** Combining the user-lock check, stock check, and decrement into one atomic script eliminates check-then-act races without distributed locks.
- **Sync default, async on demand.** Sync is the simplest correct design and easiest to reason about; async exists to decouple write spikes. Keeping both behind a strategy + runtime flag lets us demonstrate both without a redeploy, and the worker runs continuously so the switch is zero-downtime.
- **Manual ack + idempotent upsert in the worker.** A message is only acknowledged after the MongoDB write succeeds; retries can't duplicate because the write is an upsert on `{ saleId, userId }`. Exhausted retries dead-letter the message *and* roll back Redis.
- **Fastify over Express.** Built-in JSON-schema validation and serialization plus higher throughput suit a latency-sensitive hot path.
- **TailwindCSS over a component kit.** A bespoke, high-energy dark UI with a hero countdown is easier to craft precisely with utilities than to fight a heavy component library's theme.
```
