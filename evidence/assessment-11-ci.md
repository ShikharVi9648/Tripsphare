# Assessment 11 — Travel CI/CD

GitHub Actions workflow `.github/workflows/ci.yml` runs on pull requests and pushes to `main`. It tests Python pricing/search, provisions PostgreSQL and runs migration plus pnpm typecheck/test/build, and builds the API, web, and pricing Docker images.

The workflow file is prepared, but no GitHub remote or commit exists, so there is no hosted run link yet. Deployment and release publication are not configured. Once pushed, require a green workflow before merge and attach its run URL here.
