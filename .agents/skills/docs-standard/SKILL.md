---
name: docs-standard
description: Use whenever a change adds, removes or alters something a user or admin can see or an API route — keeps docs/features, docs/features/README.md and docs/architecture.md in step with the code. Also use when asked to audit or write documentation.
---

# Documentation standard

Every user-visible or API change updates the docs **in the same change**. Docs that say "not built yet" about something that is built
are treated as bugs.

## Checklist

1. **Feature page** — one page per area in `docs/features/`. New screen or route → new page (use the shape below); changed behaviour → edit the existing page.
2. **Index** — add or update the row in `docs/features/README.md` (page, what it is, who can change data).
3. **Architecture** — a new controller/route goes in the *API surface* table in `docs/architecture.md`; a new cross-cutting rule (limits, auth, storage) goes under *Cross-cutting behaviour*; a new entity goes in the data model table.
4. **Roles** — if permissions change, update `docs/features/roles-and-permissions.md`.
5. **Operations** — new setting, secret or environment variable → `docs/features/settings.md`, `docs/setup.md`, `docs/deployment.md` as relevant.
6. **Stale scan** — `grep -rniE "not built|not yet|placeholder|TODO" docs` and fix what the change made untrue.
7. **Security** — a known gap goes in `docs/security-backlog.md`; remove the row when fixed.

## Feature page shape

`# Title` → one-paragraph purpose and who can use it → *Using it* (what the user sees: grid columns, buttons, dialogs, in the app's own words) → *Rules* (validation, limits, protection, edge cases) → *API* (routes and roles, one line each). Link to the neighbouring pages instead of repeating them. Write from reading the code and UI, never from memory.

## Before finishing

State in the summary which doc files changed. If nothing user-visible changed, say so.
