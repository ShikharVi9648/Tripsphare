# Assessment 03 — Reservation database

## Implemented

- PostgreSQL migration creates users, properties, room types, rate plans, inventory holds, reservations, payments, refunds, and provider event records.
- Constraints protect valid date ranges, room quantities, role/state values, unique property slugs, reservation-per-hold, and idempotency uniqueness.
- Migration execution is protected by a PostgreSQL advisory lock and recorded in `schema_migrations`; repeated service starts skip the applied version.
- Optional, repeatable synthetic property and inventory seed is in `infra/db/seed/demo.sql`.
- See the relationships in [DATABASE.md](../docs/DATABASE.md).

## Verification and remaining evidence

- CI applies the migration against PostgreSQL before running API tests.
- During development, the schema and database-backed booking/concurrency suite were exercised against PostgreSQL 16.
- This environment currently has no PostgreSQL or Docker daemon, so the latest migration/seed edits could not be applied here. Re-run Compose and attach startup/constraint evidence before marking complete.
