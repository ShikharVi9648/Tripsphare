# Reservation database

Migration `infra/db/migrations/001_initial.sql` creates traveler/property accounts, properties, room types, rate plans, inventory holds, reservations, payments, refunds, and provider event records. Money uses integer minor units with an ISO currency code. Database checks and unique constraints enforce valid quantities, date ranges, state vocabularies, idempotency keys, and one reservation per hold.

## Relationship map

```mermaid
erDiagram
  USERS ||--o{ PROPERTIES : manages
  PROPERTIES ||--o{ ROOM_TYPES : offers
  ROOM_TYPES ||--o{ RATE_PLANS : prices
  ROOM_TYPES ||--o{ INVENTORY_HOLDS : held_as
  RATE_PLANS ||--o{ INVENTORY_HOLDS : selected_for
  USERS ||--o{ INVENTORY_HOLDS : places
  INVENTORY_HOLDS ||--o| RESERVATIONS : converts_to
  USERS ||--o{ RESERVATIONS : books
  RESERVATIONS ||--o{ PAYMENTS : paid_by
  RESERVATIONS ||--o| REFUNDS : may_refund
  PROVIDER_EVENTS {
    string provider PK
    string event_id PK
    timestamp received_at
    timestamp processed_at
    string outcome
  }
```

## Local evidence

The migration is applied and recorded by the API migration command and on Compose API startup; repeated starts skip an already applied version. Set `SEED_DEMO_DATA=true` to insert repeatable synthetic records from `infra/db/seed/demo.sql`. The PostgreSQL integration suite covers concurrent overlapping holds, replay handling, expiry, payment state changes, cancellation, and refunds when `TEST_DATABASE_URL` points at a disposable database. Never point those destructive tests at production data.
