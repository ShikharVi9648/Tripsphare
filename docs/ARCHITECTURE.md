# Architecture and domain boundaries

## Services and data ownership

The Next.js app renders user journeys and calls the Express API. Express validates requests, authorizes actors, applies booking state transitions, and is the sole owner of PostgreSQL writes for reservation-domain data. FastAPI owns deterministic pricing and search scoring calculations; it receives validated snapshots and returns typed results. It does not duplicate authoritative booking data. Redis is optional infrastructure for cache and background jobs, never the authority for inventory.

## Reservation invariants

1. A room type cannot be confirmed for overlapping dates beyond its sellable capacity.
2. An active hold reserves capacity until its expiry; expired holds no longer count.
3. Hold creation and capacity check happen in one database transaction with a concurrency-safe lock/constraint strategy.
4. Confirmation is idempotent and requires a verified successful payment state.
5. Payment failure or timeout leaves no confirmed reservation; cancellation and refund are explicit, auditable state transitions.
6. Provider callbacks are verified, deduplicated by provider event ID, and safe to retry.

The database will use half-open date intervals `[check_in, check_out)`, UTC timestamps for events, and property-local time zones for user-facing dates. Money is stored as integer minor units with ISO currency; Python calculations use `Decimal` and explicit rounding rules.

## API conventions

Routes are versioned under `/api/v1`, validate untrusted input at the boundary, return a stable error envelope, include request IDs, and paginate collection endpoints. Authentication and resource-level authorization are checked server-side. Health liveness and readiness are separate. External calls use bounded timeouts and retry only idempotent operations.

## Trust and limitations

Local providers are sandbox adapters. A mock is never described as a production integration. Secrets are supplied by environment or deployment secret storage and excluded from Git. The system uses synthetic data and is not a certified real-world booking or payment product.
