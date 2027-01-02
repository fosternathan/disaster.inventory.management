# DIMS web app: instructions for AI assistants

Rebuild of the legacy Access database (Disaster Services Technology equipment tracking) as a web app, on the same stack and standards as Lodging Ops (`C:\source\arc_lodging_ops_nf`). Start with [docs/phase-0-discovery.md](docs/phase-0-discovery.md) and [docs/web-app-plan.html](docs/web-app-plan.html).

## Docs

Read [docs/test-scenarios.md](docs/test-scenarios.md) (the list of scenario files, one per feature in `docs/test-scenarios/`, with each scenario's sample data and test), [docs/seed-data.md](docs/seed-data.md), [docs/running.md](docs/running.md) and [docs/architecture.md](docs/architecture.md). A feature change updates its `docs/features` file, adds its scenarios and sample data, and tests each.

## Decisions

- **In scope:** equipment inventory and cases, ship/receive, relocate, issue/return, return to vendor, counts, **staffing, vehicles, hotels and situation reports**.
- **Tracking numbers are per case** (a shipment can carry several cases, each with its own tracking number). Manual entry first; carrier API later.
- **Stack:** .NET API (Clean Architecture, EF Core, SQL Server), React + Fluent UI v9 + TanStack Table, Azure (Container Apps, Azure SQL, Static Web Apps, Key Vault), Bicep plus Terraform for Entra. Sign-in is Entra ID or an emailed code, set per user, as in Lodging Ops.
- **Mobile:** iPhone and Android, installable PWA, camera barcode scanning, **offline use is required** (scans and actions queue on the device and sync later, with conflicts flagged, never silently overwritten).
- **Data source:** the empty legacy `.accdb` is the schema reference. Populated legacy databases live in the same OneDrive folder (`C:\Users\ngfos\OneDrive\ARC`) and are for data checks and migration trials only.

## Standards (skills in `.claude/skills`, mirrored in `.agents/skills`)

Use the matching skill before you start: `api-endpoint-standard`, `ef-migration-standard`, `ui-standard`, `grid-standard`, `testing-standard`, `security-review-standard`, `docs-standard`, `release-checklist`, and `access-parity-check` (for anything that existed in Access). Keep the two skill folders identical.

## Rules

- Every feature has seed data for its scenarios in the app (`ScenarioSeeder`), unit tests **and** end-to-end tests. None of the three is optional.
- Run the focused frontend, API and end-to-end tests for what you changed before calling work complete; run the full suites before any push.
- Fetch and pull the latest `main` before creating a branch.
- If `Dims.Api` is running and blocks a build or test, stop it by its process id.
- Equipment data is scoped by Disaster Response and location. Every query and write is filtered by the caller's assignments, with a test for the case where another DR's data must not be visible.
- Secrets live in Key Vault or user-secrets, never in the repo, settings tables, logs or the browser. Never commit `.accdb` files or exported Access forms.
- A downloaded Access database is untrusted: open it only with macros disabled (`tools/Export-AccessSource.ps1` does).
- Every mobile screen is checked at phone, tablet and desktop widths. Offline behavior (queueing, sync, conflicts) needs tests, not just the happy path.
- Keep `docs/` in step with the code (`docs-standard`).

## Status

Phase 0 (discovery, plan, infrastructure) and phase 1 (foundation) are done: `api/` and `web/` are copied from Lodging Ops and adapted, with sign-in, roles, Disaster Responses, lookups, logs, the equipment data model and migration, the catalog and test-only scenario seed. Phase 2 (inventory, locations, vendors, counts) is built, with API, screens, tests and e2e. Shipping and receiving (phase 3, per-case tracking, send, expect, receive with discrepancies) is built too, with the installable PWA, camera scanning and an offline receive queue (`web/src/offline`), and a shipper-file import whose real file format is not confirmed (`docs/features/shipper-import.md`). Sending and receiving are scan wizards (`web/src/features/shipping/*Wizard.tsx`), cases can be opened (`CasesController`, `web/src/features/cases`), a packing list prints, and anything issued leaves its case. Cases nest inside cases (`CaseTree`), and item types carry sizes that suggest what fits. Phase 4 is built: issue and return (`IssuesController`, `web/src/features/issue`, offline too) and returns, which are shipments to vendors (`VendorReturnsController`). Vendors are one list, internal (every DR) or external (one DR), see `docs/features/vendors.md`. The product name is Disaster Inventory Management System (DIMS); code namespaces and folders are `Dims`. A few old `tims` names stay on purpose, because existing data or Azure resources depend on them: the Azure database `TimsDb`, resource groups `rg-tims-*`, the deploy app registration, and the data-protection name and purpose. Phase 5 (dashboard and reports, `ReportsController`) and phase 6 (staff, hotels, vehicles, SitReps, `StaffingControllers.cs`) are built. Missing stock is tracked with email and in-app notices. Requests not yet built go in `docs/backlog.md`. DIMS uses its own local ports (web 5273, API 7233, SQL 14333) so it runs beside Lodging Ops; see docs/running.md. Skills in `.claude/skills` still mention Lodging Ops names in places; read them for the standard, and substitute `Dims` for `LodgingOps`.
