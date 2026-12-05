# Assessment 08 — Travel integrations

## Current adapters and boundaries

- Payment and refund are explicit sandbox flows. The normal reservation endpoints simulate results; the callback endpoint accepts an HMAC-SHA256 signed event, reconciles it transactionally, and rejects invalid signatures, duplicate events with changed outcomes, and invalid reservation states.
- The local hotel inventory/provider is PostgreSQL-backed synthetic data. Search can continue with price ordering if the FastAPI ranking service is unavailable.
- Property detail links to OpenStreetMap search without requiring an API key. Successful sandbox payments record a mock confirmation-email event in the same transaction; no email is delivered.

## Verification and remaining evidence

- API unit tests check an invalid webhook signature.
- The PostgreSQL integration case exercises callback success, event replay, and conflicting replay when `TEST_DATABASE_URL` is available.
- Add callback contract fixtures, provider outage tests, a real notification outbox/worker or provider delivery, and a full reconciliation run before marking complete. No real payment, email, mapping, or hotel-provider credentials are configured.
