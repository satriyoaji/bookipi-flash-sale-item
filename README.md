# 🔥 Flash Sale System

A high-throughput flash-sale platform that sells a strictly limited stock of an item to a thundering herd of concurrent buyers **without ever overselling** and while enforcing **one item per user**.

Built with **Fastify + TypeScript** (clean architecture), **Redis** (atomic concurrency control), **RabbitMQ** (async processing), **MongoDB** (durable record of truth), and a **React + Vite + TailwindCSS** frontend. The whole stack runs with a single `docker-compose up`.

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

### Stress test (k6 "purchase storm")

```bash
# Seed a sale, grab its saleId, then:
BASE_URL=http://localhost:4000/api/v1 SALE_ID=<saleId> \
  k6 run backend/tests/stress/k6/purchase-storm.js
```

Ramps to ~3000 req/s and verifies latency thresholds and that confirmations never exceed stock.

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
