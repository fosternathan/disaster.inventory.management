---
name: ui-standard
description: Use when building or changing screens, dialogs, forms or components in the DIMS web app (React + Fluent UI v9).
---

# UI standard

- **Fluent UI v9 only**; style with `makeStyles` and theme tokens (no hard-coded colours) so light and dark mode both work. Required fields get the dark-mode-safe required tint used by existing forms.
- **Every drop-down is a type-ahead drop-down** — use the shared `components/Dropdown`, not a raw `Dropdown`.
- **Grids** follow `grid-standard`; lists use `DataTable`.
- **Dialogs**: form state in a `…FormDialog`, pure logic in a sibling `.ts` file (for example `itemForm.ts`) so it is unit-tested without rendering. Keep page components under ~300 lines: extract hooks, column definitions and dialogs rather than growing a page.
- **Data**: one `*.api.ts` per feature with React Query hooks; polling uses `GRID_REFRESH_INTERVAL_MS`; edit dialogs use `useRecordChange`.
- **Roles**: hide admin-only UI with `RoleGate`/`isAdmin`, but never rely on it — the API enforces.
- **Preferences** (layout, filters) go through `PreferencesContext`, not `localStorage`.
- **Accessibility**: every icon button has an `aria-label`/Tooltip; inputs have labels; keyboard reachable; check contrast in dark mode.
- **Navigation between records** uses `EntityLink` and router state (`editId`, `fromLabel`) as in `docs/features/data-grids.md`.
- Tests: `testing-standard` (Testing Library, mock at the `.api` boundary).
