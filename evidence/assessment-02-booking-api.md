# Assessment 02: Booking backend API

## Current endpoints

- `POST /api/v1/auth/register` and `/auth/login` for traveler accounts.
- `POST /api/v1/holds` to reserve sellable room capacity for ten minutes.
- `POST /api/v1/reservations` to create a pending-payment reservation from the caller's active hold.
- `GET /api/v1/reservations` to list only the authenticated traveler's itinerary.
- `POST /api/v1/reservations/:reservationId/pay` to complete an explicit sandbox payment outcome.
- `POST /api/v1/reservations/:reservationId/cancel` to cancel an eligible future stay and create a full-refund request.
- `POST /api/v1/refunds/:refundId/process` to record an explicit sandbox refund outcome.
- `GET/POST /api/v1/manager/properties`, `POST /manager/properties/:id/room-types`, and `POST /manager/room-types/:id/rates` for owner-scoped inventory setup.
- `/health/live` and `/health/ready` for process and database health.

Reservation creation snapshots the current rate-plan currency and nightly minor-unit price, multiplying by stay nights and held quantity. Payment records are unique by reservation and idempotency key. Payment confirmation and reservation/hold state changes share a database transaction. This is an internal payment sandbox and does not process real money.

The educational cancellation policy permits full cancellation only before the property's local check-in date. Cancellation atomically marks the reservation cancelled, releases the hold, and creates a pending refund. A failed refund leaves the reservation cancelled and allows a new sandbox retry key.

## Evidence

- A fresh PostgreSQL 16 database accepted `001_initial.sql` through the migration command.
- API tests passed for traveler registration/login, role restriction, token requirement, invalid input, overlapping inventory races, hold expiry, reservation amount, failed payment release, successful confirmation, and payment replay/conflict.
- The web/API production build and type checks pass; pricing tests pass separately.

## Remaining before acceptance

- Search and availability endpoints, itinerary and property inventory APIs.
- OpenAPI/Swagger and Postman collection with error and auth examples.
- Rate limiting, auth/session hardening, audit events, real external callback contracts, and end-to-end UI flow.
- CI workflow run evidence.

This is partial implementation evidence. Payment is simulated and no live payment provider is connected.
