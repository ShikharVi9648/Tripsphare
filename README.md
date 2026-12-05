# TripSphere

TripSphere is an educational travel search, hotel inventory, and reservation platform built against the Project 11 brief. The brief defines **one capstone project with 15 mandatory assessments**. This repository keeps those assessments in one codebase and records evidence for each; it does not claim an assessment is complete until its code, tests, documentation, and demonstration evidence exist.

## Project status

The repository includes a working travel search and sandbox booking foundation. It is still an in-progress capstone: see [the assessment tracker](docs/ASSESSMENTS.md) for implemented areas, missing evidence, and the remaining assignments. Integrations that require third-party credentials use safe local sandboxes or documented mocks.

## Architecture

- `apps/web`: Next.js App Router, TypeScript, responsive traveler and property-manager interface.
- `apps/api`: Express REST API; owner of business rules and PostgreSQL records.
- `services/pricing`: Python/FastAPI pricing and search-ranking service.
- PostgreSQL: authoritative system of record; migrations live in `infra/db/migrations`.
- Redis: cache and retry-safe asynchronous work where needed.
- Docker Compose: reproducible local infrastructure.

The API owns reservation state. The pricing service returns calculations and rankings but cannot write bookings. A reservation must acquire an expiring inventory hold and confirm it transactionally after a successful sandbox payment. Provider callbacks must be authenticated, deduplicated, and reconciled.

## Run locally

1. Install Node.js 20+, pnpm, Python 3.11+, and Docker Compose.
2. Copy `.env.example` to `.env` and replace the development-only secret.
3. Start the complete stack: `docker compose up --build` (web `http://localhost:3000`, API `http://localhost:4000`, pricing service `http://localhost:8000`). The API applies the initial migration on startup. PostgreSQL data persists in a named volume.
4. For development with hot reload, install JavaScript dependencies with `pnpm install`, start supporting services with `docker compose up -d postgres redis pricing-search`, apply the schema with `pnpm --filter @tripsphere/api migrate`, then run `pnpm dev` for the web and API. The API reads the root `.env` file.

To run pricing/search outside Docker: `cd services/pricing && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000`. The quote and cancellation-fee endpoints have interactive docs at `http://localhost:8000/docs`.

The API base URL is `http://localhost:4000/api/v1`; health endpoints are `/health/live` and `/health/ready`. On the web app, search a destination, select a room, then register or sign in at checkout to place a hold, create a reservation, and choose a sandbox payment outcome. The same-origin web proxy stores the short-lived access token in an HTTP-only cookie. Property-manager and administrator roles must be provisioned by a trusted operator, not public registration. Payment and refund outcomes are explicitly sandboxed; no real charges occur. No live payment, email, mapping, or hotel-provider credentials are required for local development.

With `SEED_DEMO_DATA=true`, startup adds repeatable synthetic Bali and Goa properties plus room inventory. The property portal is available at `http://localhost:3000/host`; a seeded property-manager account is available locally as `demo-manager@example.test` / `demo-manager-password-12`. Change or disable that account before any shared environment.

## Checks

Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`; run pricing checks with `cd services/pricing && python -m pytest`. The API concurrency integration test uses `TEST_DATABASE_URL`; without it that test is skipped. CI provisions PostgreSQL and applies the migration before running the suite. `docker compose up --build` exercises the container build and health-checked startup. Add evidence and known limitations per assessment in `docs/ASSESSMENTS.md` and `evidence/`.

See [the deployment preparation guide](docs/DEPLOYMENT.md) for the production checklist; a hosted environment and restore test have not been created.

Use the [capstone walkthrough](docs/DEMO.md) to review the traveler booking flow and property-manager portal.

## GitHub workflow

Use one feature branch and pull request per assessment (for example `assessment/01-traveler-journey`), keep commits focused, and update the tracker with test and demo evidence before merging. Start with [the Git workflow](docs/GIT_WORKFLOW.md) and [the PR template](.github/PULL_REQUEST_TEMPLATE.md). GitHub Actions is configured to check pull requests. Set branch protection after creating the GitHub repository. This local folder currently has no commits or remote.

## Security and data

Use synthetic traveler and payment data only. Never commit `.env`, real credentials, personal identity documents, or production data. This is an educational sandbox and is not production certified. See [architecture notes](docs/ARCHITECTURE.md) and [assessment tracker](docs/ASSESSMENTS.md).
