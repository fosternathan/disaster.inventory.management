---
name: testing-standard
description: Use whenever implementing a new feature, fixing a bug, or changing behavior in any DIMS project (web, API, Application, Domain, Infrastructure), and before any git push — defines the required unit tests, how to run targeted vs. full test runs, and the full-run gate before pushing.
---

# Testing standard

Every change to behavior in this repo ships with unit tests, and nothing is pushed without a **full** test run passing.

## The rules

1. **Write tests for every feature or fix, in every project it touches, where possible.**
   - Web (`web/`) — Vitest + Testing Library. Put tests next to the code: `Foo.tsx` → `Foo.test.tsx`.
   - API / Application / Domain / Infrastructure (`api/`) — xUnit in `api/Dims.Tests`, named `<Subject>Tests.cs`.
   - Cover the new behavior, its main edge cases (empty data, errors/409s, permissions such as admin-only), and any regression the change could cause. Update existing tests when a format or contract intentionally changes — never delete or weaken an assertion just to get green.
   - "Where possible" means: if something genuinely can't be unit tested (e.g. pure styling or layout, an Azure-only integration), say so explicitly in the summary to the user and describe how it was verified instead.
2. **While implementing, run targeted tests** for fast feedback (see commands below).
3. **Before finishing a feature, run the full suites for every project you changed** and report the pass counts.
4. **Never `git push` (or open/update a PR) without a full test run of BOTH suites passing in the same session, after the last code change.** If either suite fails, fix it or stop and tell the user; do not push "to fix in CI". CI (`.github/workflows/deploy.yml`) runs the same suites, plus `npm run build`, and blocks deploy on failure — the local gate exists so it never gets there.

## Commands

Run from the repository root (`C:\source\disaster.inventory.management` locally).

### Targeted (during development)

```powershell
# Web — a folder, one file, or tests matching a name (paths are relative to web/)
cd web; npx vitest run src/features/inventory; cd ..
cd web; npx vitest run src/features/inventory/ItemFormDialog.test.tsx -t "delete"; cd ..

# API — filter by class or test name
dotnet test api/Dims.Tests -c Release --filter "FullyQualifiedName~RequestIdGeneratorTests"
```

### Full (before finishing, and always before a push)

```powershell
npm test --prefix web
npm run build --prefix web                     # type-checks ALL files incl. tests (tsc -b) + Vite build, exactly as CI
dotnet test api/Dims.slnx -c Release
```

Report both results, e.g. "web 24/24, API 5/5".

## Gotchas (learned the hard way)

- **`npx tsc --noEmit -p .` in `web/` checks nothing** — the root `tsconfig.json` only has project references. Vitest does not type-check either, so a test file can pass `npm test` and still break CI. Use `npm run build --prefix web` (or `cd web; npx tsc -b`) as the type-check.

- **The developer usually has the API running locally**, which locks `api/**/bin/Debug`. Build and test with `-c Release` (as CI does) instead of stopping their process. The same applies to `dotnet ef ... --configuration Release`.
- **Do not run `npm ci` while the Vite dev server is running.** It wipes `node_modules`, fails with `EPERM` on Rolldown's native `.node` binary, and leaves `node_modules` half-deleted (then `npm test` fails with `'vitest' is not recognized`). Stop the dev server first, or use `npm install` for a normal refresh.
- **Vitest globals are off**, so Testing Library's auto-cleanup doesn't run: add `afterEach(() => cleanup())` in component test files, or renders leak between tests ("Found multiple elements…").
- **jsdom has no `ResizeObserver`**; a stub lives in `web/src/test/setup.ts` — extend that file for other missing browser APIs rather than per-test.
- **An open dialog stays findable by role**: `web/src/test/setup.ts` stops Fluent's focus manager from hiding the top dialog in jsdom, which it otherwise did after a quarter of a second, so slow machines failed at random. If a dialog "cannot be found", look for the cause; a longer timeout or a retry does not help.
- **Fluent UI in tests:**
  - Inside a `Dialog`, Popovers and Dropdown listboxes render in portals and the dialog's modalizer marks content `aria-hidden` → query with `{ hidden: true }`.
  - Multiselect `Dropdown` options have role `menuitemcheckbox`, not `option`.
  - To assert a button's appearance (e.g. primary/theme color), compare its `className` with a reference `<Button appearance="primary" …>` rendered with the same props — Griffel classes are deterministic.
- **Mock at the API-hook boundary** (`vi.mock('./foo.api', …)`) for component tests, and at `../api/client` for hook tests (see `web/src/features/featureApis.test.tsx`). Use `MemoryRouter` + a small location probe to assert navigation and router state.
- **API tests** use the in-memory `TestDbContextFactory.Create()`; seed only what the test needs. Anything the in-memory provider cannot show (row versions, migrations, raw SQL, real constraints) goes in `api/Dims.Tests.SqlServer`, which uses `SqlServerFixture` (one container, a fresh migrated database per test; needs Docker).
