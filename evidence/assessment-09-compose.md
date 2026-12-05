# Assessment 09 — Docker travel stack

## Stack

Compose builds web and API containers and runs PostgreSQL with a named data volume, Redis, and the FastAPI pricing/search service. Health checks gate API startup on PostgreSQL/pricing readiness and web startup on API readiness. The API records its migration version and can seed repeatable local inventory. The container API can be checked at `/health/ready`.

## Verification

- `docker compose config --quiet` passes.
- API/web lint, typecheck, and production builds pass.
- Container image build, first startup, restart against a persistent database, and recovery evidence remain unverified because the Docker daemon is not running in this environment.
