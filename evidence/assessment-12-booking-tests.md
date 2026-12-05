# Assessment 12 — Reservation regression cases

| Case | Current regression coverage | Result/evidence |
|---|---|---|
| Invalid and reversed calendar dates | API search/hold input tests and web form validation tests | Pass locally |
| Overlapping requests against one room | PostgreSQL concurrency integration test | Passed against PostgreSQL 16 earlier; requires `TEST_DATABASE_URL` |
| Idempotent hold retry | PostgreSQL integration test | Passed against PostgreSQL 16 earlier; requires `TEST_DATABASE_URL` |
| Expired hold releases capacity | PostgreSQL integration test | Passed against PostgreSQL 16 earlier; requires `TEST_DATABASE_URL` |
| Payment failure never confirms reservation | PostgreSQL integration test | Passed against PostgreSQL 16 earlier; requires `TEST_DATABASE_URL` |
| Successful payment and repeated payment key | PostgreSQL integration test | Passed against PostgreSQL 16 earlier; requires `TEST_DATABASE_URL` |
| Cancellation and sandbox refund replay | PostgreSQL integration test | Passed against PostgreSQL 16 earlier; requires `TEST_DATABASE_URL` |
| Signed callback replay and conflicting duplicate | PostgreSQL integration test | Added; pending fresh PostgreSQL run |
| Time-zone cancellation boundary | Uses property-local current day in cancellation service | No dedicated boundary matrix yet |

The standard unit/API/web suites currently pass without a database. They skip the registration database test and booking concurrency/integration test unless the CI-provided PostgreSQL variables are set. Expand the time-zone boundary matrix and attach the next full CI report before acceptance.
