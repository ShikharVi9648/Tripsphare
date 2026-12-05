# Assessment 04: Booking authentication and authorization

## Current implementation

- Traveler registration and login use normalized email addresses and bcrypt password hashes (cost 12); public registration can only create the traveler role.
- Access tokens are signed HS256 JWTs with a 15-minute lifetime, fixed issuer/audience, and a required 32-character `JWT_SECRET`.
- Hold creation requires a verified traveler token. The traveler ID is derived from the signed subject claim; the request body cannot choose another traveler.
- Non-traveler roles receive 403 on traveler-only hold routes. Password hashes are excluded from responses.
- Property-manager routes are role-gated, and room/rate inserts are filtered by the authenticated manager's ownership of the property.
- Sandbox callback signatures use HMAC-SHA256 with timing-safe comparison; event IDs are transactionally deduplicated.
- The browser proxy stores the short-lived access token in an HTTP-only `SameSite=Lax` cookie.

## Evidence

API tests cover unauthenticated access, traveler/manager role rejection, and invalid/valid signature handling. The PostgreSQL integration test covers signup, role escalation rejection, case-insensitive login, and wrong-password behavior when configured. A temporary PostgreSQL 16 run passed the prior account and inventory suite; CI provisions PostgreSQL for the current expanded suite.

## Remaining before acceptance

- Support/admin audit rules and negative manager cross-owner tests.
- Token revocation/refresh or secure session-cookie design, login throttling, password reset, and email verification.
- Full authorization matrix, security scans, and browser security tests.
- CI run evidence and a documented operational secret-rotation procedure.

This is partial assessment evidence, not a production-ready identity system.
