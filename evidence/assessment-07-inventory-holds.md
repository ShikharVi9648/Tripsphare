# Assessment 07: Inventory hold consistency

## Current implementation

`POST /api/v1/holds` validates the room/rate UUIDs, real calendar dates, quantity, and idempotency header. The service locks the room-type row in a PostgreSQL transaction, expires stale holds, counts overlapping live holds and paid/pending reservations, checks capacity, then inserts a ten-minute hold. A `(traveler_id, idempotency_key)` unique constraint and replay comparison make retries safe while rejecting reuse for changed request details.

Dates use half-open overlap logic: `existing.check_in < requested.check_out AND existing.check_out > requested.check_in`.

## Evidence run

- Applied `001_initial.sql` to a temporary PostgreSQL 16 instance with `pnpm --filter @tripsphere/api migrate`.
- Ran `DATABASE_URL=... TEST_DATABASE_URL=... JWT_SECRET=... pnpm test` against that database — web and API tests passed, including the database integration test.
- The database integration test raced two travelers for a single room on overlapping dates (exactly one hold succeeded), replayed the same idempotency key, and confirmed an expired hold releases capacity.
- A failed sandbox payment moves the reservation to `payment_failed` and releases its hold. A successful sandbox payment moves it to `confirmed`; repeating the same payment key returns the prior result, while reusing the key for a different outcome is rejected.
- Cancelling a future confirmed booking releases inventory and creates a pending full-refund record in one transaction. A sandbox refund outcome is idempotent and does not reverse the cancellation.
- The expanded integration suite now covers traveler-only itinerary results and signed callback success/replay/conflicting replay; the latest callback case is pending a fresh PostgreSQL run.

## Remaining before acceptance

- More timezone boundaries, retries, and load evidence.
- Expired access-token tests and more manager ownership boundary tests.
- Time-zone edge cases, more race repetitions, load evidence, and full end-to-end booking flow.
- Link a successful CI run and demo evidence in the final submission.

This is partial assessment evidence; no production payment or complete booking flow is claimed.
