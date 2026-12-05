# Assessment tracker

The source brief requires all 15 assessments. Each is scored on functional correctness (30), architecture (25), code quality (15), tests and error handling (15), and documentation/demo (15). Every assessment needs runnable code, success and failure tests, setup/design notes, and evidence appropriate to the feature. Mark an item complete only after that evidence is recorded.

| # | Assessment | Planned implementation | Evidence to attach | Status |
|---|---|---|---|---|
| 01 | Travel frontend | Search, filters, property detail, room selection, dates, checkout, traveler account, property portal | Accessible UI checks, screenshots, end-to-end test | In progress |
| 02 | Booking backend APIs | Versioned search, availability, hold, reservation, payment sandbox, cancellation, refund, itinerary, manager inventory routes | API tests and OpenAPI collection | In progress |
| 03 | Reservation database | PostgreSQL schema, migrations, constraints, indexes, seed data | Migration/constraint tests and ER diagram | In progress |
| 04 | Booking security | Authentication, roles, ownership checks, safe references, webhook verification | Authorization matrix and security tests | In progress |
| 05 | Python pricing engine | Seasonal rates, occupancy, discounts, tax and cancellation fees with Decimal | Unit tests, examples, benchmark | In progress |
| 06 | FastAPI search/recommendation | Availability aggregation, filtering, ranking and destination analytics | API tests and ranking rationale | In progress |
| 07 | Reservation consistency engine | Expiring inventory holds, transactional confirmation, cancellation and concurrency safety | Concurrent booking and retry tests | In progress |
| 08 | Travel integrations | Payment sandbox, maps, email and hotel-provider adapter/mock, callback reconciliation | Contract tests, callback examples, limitations | In progress |
| 09 | Docker travel stack | Frontend, APIs, workers, PostgreSQL, Redis with health checks and persistence | Compose startup and recovery evidence | In progress |
| 10 | Git collaboration | Assessment branches, focused commits, PR review template, release tags | GitHub PR/commit links and release notes | In progress |
| 11 | Travel CI/CD | Unit/integration/concurrency/E2E/security checks and build/release workflow | Successful workflow run | In progress |
| 12 | Reservation testing | Overlapping dates, time zones, expired holds, payment failures, cancellation, duplicate callbacks | Test report and regression cases | In progress |
| 13 | Travel API documentation | Search, availability, hold, reservation, payment, cancellation, refund, inventory contracts | OpenAPI spec and Postman collection | In progress |
| 14 | Production deployment | HTTPS UI and portal, private database, monitoring, backups, environment separation | Deployment URL, TLS and restore evidence | In progress |
| 15 | Travel incident simulation | Double booking, stale inventory, payment mismatch, cancellation failure, provider outage | Incident log, root cause analysis, regression tests | In progress |

## Shared acceptance checklist

- [ ] Feature runs from documented setup instructions.
- [ ] Business behavior is enforced by the server/service.
- [ ] Tests cover success, invalid input, authorization/boundary cases, and a failure path.
- [ ] Errors are safe and useful; logs contain no secrets or sensitive records.
- [ ] Design decisions, assumptions, and mocked integrations are documented.
- [ ] Test results and appropriate screenshot, recording, API collection, or deployment evidence are attached.
- [ ] Commits are on the GitHub project repository with meaningful history.

## Current implementation evidence

- Search, filters, property detail, room/rate selection, account registration/login, sandbox checkout, traveler itinerary/cancel, and a basic property-manager portal are implemented in the web app. The checkout uses the same-origin HTTP-only cookie proxy described in [Assessment 01 evidence](../evidence/assessment-01-traveler-journey.md). Browser screenshots and accessibility/end-to-end evidence remain outstanding.
- API, database, pricing/cancellation fees, search/ranking, auth, inventory-hold, and integration implementation notes/test summaries are linked from the `evidence/` directory. Python has 7 passing tests. The database-backed API suite has been exercised against PostgreSQL during development; the current environment-variable-free `pnpm test` run skips its 2 PostgreSQL-only tests.
- Compose now builds and runs the web app, API, PostgreSQL, Redis, and pricing/search service. GitHub Actions is configured to build the app containers on PR/push; container startup and recovery still need recorded runtime evidence.
- Signed payment callbacks, mock confirmation-email records, OpenStreetMap links, the reservation test matrix, and cloud deployment preparation are documented in [Assessment 08](../evidence/assessment-08-integrations.md), [Assessment 12](../evidence/assessment-12-booking-tests.md), and [DEPLOYMENT.md](DEPLOYMENT.md).
- Assessments 01–15 have implementation and evidence artifacts, but every row remains in progress or planned until its acceptance evidence is complete. GitHub publication, hosted workflow results, Docker runtime/recovery, production deployment, and the live review still need external execution.

- Assessment 10 now has a PR template and Git workflow; Assessment 11 has CI workflow configuration; Assessment 13 has draft OpenAPI and Postman files; Assessment 14 has a deployment guide; Assessment 15 has a tabletop scenario record. These remain in progress pending execution/review evidence. CI is configured in GitHub Actions, but this local repository has no commits, GitHub remote, or hosted workflow run. See evidence files for [Git](../evidence/assessment-10-git.md), [CI](../evidence/assessment-11-ci.md), [deployment](../evidence/assessment-14-deployment.md), [Compose](../evidence/assessment-09-compose.md), and [API docs](../evidence/assessment-13-api-docs.md).

The PDF defines a live review and a cross-cutting capstone challenge: two users must not reserve the same room for overlapping dates; expired holds release inventory; payment failures cannot leave confirmed bookings. Deployment and third-party integrations remain explicitly sandboxed until exercised with real evaluator-approved services.
