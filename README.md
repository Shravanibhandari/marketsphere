# MarketSphere (starter, ports 5100-5102)

## Run (Docker Desktop chahiye)
1. `cp .env.example .env` (already bana hua hai; secrets badal lein)
2. `docker compose up --build`
3. Open http://localhost:5100  | API http://localhost:5101/health | AI http://localhost:5102/docs

Ports: web 5100, api 5101, ai 5102, postgres 5433, redis 6380 (4000-4002 free).
Admin: sign up with ADMIN_EMAIL from .env (becomes admin automatically).

## Prove the capstone (last item, 2 buyers)
`cd api && npm install && npm run test:race`  -> exactly one order succeeds.

## Design decisions
- Postgres `SELECT ... FOR UPDATE` in a transaction = no overselling; rows locked in id order = no deadlocks.
- `Idempotency-Key` + UNIQUE(user_id,idem_key) = double-click safe orders.
- Webhook: HMAC signature + `payment_events.event_id` PRIMARY KEY = duplicate events ignored.
- Refund: `refunds.order_id` PRIMARY KEY = one refund per order; restocks inside same transaction.
- FastAPI owns no business data; Express/Postgres is system of record. API has 1.5s timeout + fallback.

## NOT done yet (honest limitations)
Variants/SKUs, warehouse/ledger, reservation expiry, discounts, shipping, reviews, settlements, returns flow,
Redis/BullMQ jobs, Jest/Playwright/pytest suites, OpenAPI/Postman, GitHub Actions, TLS/backups/monitoring.
Sandbox payment is simulated (mock), not a real provider.
