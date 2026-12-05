# Assessment 15 — Incident simulation record

This is a tabletop runbook and regression map, not evidence of a production incident. Production deployment is not configured. Use synthetic data and the local sandbox only.

| Scenario | Detection signal | Containment | Recovery and regression | Current evidence |
|---|---|---|---|---|
| Two travelers attempt the same inventory on overlapping dates | One hold succeeds; the other receives `409 UNAVAILABLE` | Keep the database transaction as the inventory authority; do not confirm a losing request | Retry only with a new user action; run the concurrent-hold PostgreSQL test | Assessment 07 integration test covers overlapping inventory when `TEST_DATABASE_URL` is set |
| A hold expires before reservation creation | Reservation returns a conflict and no confirmation code | Do not revive expired inventory | Search again and create a fresh hold; run expired-hold integration test | Assessment 07 integration test covers expiry when PostgreSQL is configured |
| Payment returns failure | Payment response is failed; reservation is not confirmed | Do not issue itinerary/confirmation | Traveler may retry according to product policy; verify payment-failure integration case | Assessment 02/07 payment sandbox tests |
| Cancellation transaction fails | Cancellation request returns a safe error; reservation transaction rolls back | Do not report cancellation to the traveler until the transaction commits | Inspect database health, retry with the same idempotency key, verify no partial refund state | Needs a fault-injection test |
| Pricing/search service is unavailable | Search metadata reports price fallback; analytics returns `503` | Search continues with deterministic price sorting | Restore service; compare rankings and inspect readiness | Fallback exists in API; service-outage integration test still needed |
| Payment provider reports a mismatched event | Sandbox currently has no external callbacks | Do not trust unsigned or unknown provider events | Add provider adapter, authenticated signature validation, event deduplication, and replay tests before live integration | Live callback path is not implemented |

## Review checklist

- Record timestamp, synthetic request IDs, observed status, and outcome for each executed scenario.
- Confirm no secrets, password hashes, or payment details appear in logs or evidence.
- Attach CI output and regression test IDs after each simulated failure is executed.
- Mark this assessment complete only after all scenarios have executable, passing regression evidence.
