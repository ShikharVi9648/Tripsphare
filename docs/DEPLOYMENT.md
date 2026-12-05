# Production deployment preparation

This repository is not deployed. Use this as a checklist for a future evaluator-approved cloud account; do not deploy the educational Compose defaults as production.

## Service layout

- Web: deploy the `apps/web/Dockerfile` container behind HTTPS. Set `API_BASE_URL` to the private API service address.
- API: deploy `apps/api/Dockerfile` on a private service network. Set `DATABASE_URL`, `JWT_SECRET`, `SANDBOX_WEBHOOK_SECRET`, and `PRICING_SERVICE_URL` through the provider's secret manager. Set `SEED_DEMO_DATA=false` and run migrations as a release task.
- Pricing: deploy `services/pricing/Dockerfile` privately. Restrict access to the API service.
- PostgreSQL: use a managed private instance with automated encrypted backups and a tested point-in-time restore. Do not expose the database port publicly.
- Redis: configure private networking and persistence/eviction appropriate to its cache/queue use. Booking state remains in PostgreSQL.

## Release and operations checks

1. Use separate development, staging, and production projects with distinct credentials and databases.
2. Rotate random secrets and webhook keys; never use `.env.example` or the local seeded account.
3. Require TLS at the edge, restrictive ingress, least-privilege service accounts, and dependency/security review.
4. Run migrations before shifting web/API traffic. Verify `/health/live` and `/health/ready`.
5. Configure request-ID-aware error monitoring, database capacity alerts, log retention without sensitive payloads, and backup failure alerts.
6. Restore a backup into an isolated database and run the integration suite before calling recovery tested.
7. Point an approved DNS name to the web edge and validate TLS, cookie security, and the hosted callback path.

Evidence still needed: provider/account choice, live deployment URL, TLS test, monitoring/alerts, staging-to-production release record, and a successful isolated restore. This capstone currently uses a local sandbox, not live payment/email/maps providers.
