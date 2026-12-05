# GitHub workflow for the 15 assessments

## Start with a remote

Create an empty GitHub repository, connect it as `origin`, and push the first `main` branch. Do not commit `.env`, credentials, production data, or real customer information. Use synthetic records and the local payment sandbox.

## One branch and pull request per assessment

1. Update local `main`, then create `assessment/NN-short-name` (example: `assessment/01-traveler-journey`).
2. Keep the branch focused on one assessment. Use commits such as `feat(web): connect traveler checkout to booking API`.
3. Run the checks listed in the README and add implementation notes/evidence to `docs/ASSESSMENTS.md` and `evidence/`.
4. Open a pull request using `.github/PULL_REQUEST_TEMPLATE.md`. Link its assessment, note known limitations, and include test output and screenshots or API examples.
5. Review the diff, require CI to pass, then merge. Tag a release only after the capstone's acceptance checklist is satisfied.

The initial repository currently has no commits or remote. GitHub branch protection, hosted CI results, review links, and release tags can only be recorded after publishing it to the user's GitHub account.
