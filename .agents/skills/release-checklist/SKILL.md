---
name: release-checklist
description: Use when preparing to push, open a pull request, merge to main, or deploy DIMS to the test or production environment.
---

# Release checklist

1. `testing-standard` full gate, after the last code change: `npm test --prefix web`, `npm run build --prefix web`, `dotnet test api/Dims.slnx -c Release`. Report the counts.
2. Lint/format: `npm run lint --prefix web` and `dotnet format api/Dims.slnx --verify-no-changes`.
3. Docs updated (`docs-standard`); no stale "not built" text; migrations reviewed (`ef-migration-standard`).
4. Branch → PR to `main`. CI jobs: `backend`, `frontend`, `e2e`, `iac` must all pass; fix, don't retry-and-hope.
5. Merge to `main` deploys **test** automatically. Check the deployed site: sign in with both methods (Entra and email code), a grid, a receive-by-scan on a phone, Application Insights and the browser console (CSP errors).
6. Production is a manual *Run workflow → production*; only after test is verified. Production settings/secrets are in Key Vault (`Set-AppSecrets.ps1`); see `docs/deployment.md`.
7. Never push or deploy without the user's go-ahead.
