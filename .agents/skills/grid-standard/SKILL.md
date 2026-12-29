---
name: grid-standard
description: Use when adding a new data grid/list screen, auditing an existing grid, or touching a grid's toolbar (export, column visibility) in the DIMS web app — defines the required feature set and the toolbar pattern every grid must follow.
---

# Grid standard

Every data grid in this app (Inventory, Cases, Shipments, Locations, Vendors, Staff, Vehicles, Hotels, and any future list screen) must support five features:

1. **Sorting** — click a column header to sort; shows a `^`/`v` indicator.
2. **Filtering** — a per-column text filter input under the header.
3. **Resizing** — a drag handle on the right edge of each header cell.
4. **Column show/hide** — a multi-select Dropdown (not a `<details>`/`Checkbox` list), labeled "Columns", with its button text reading `"{N} of {M} columns shown"`.
5. **Export** — a "Export CSV" button that exports the currently visible columns and (filtered/sorted) rows.

## Toolbar layout

The Columns dropdown and the Export button sit together in one row, right above the grid:

```tsx
<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
  <Dropdown multiselect placeholder="Columns" selectedOptions={visibleColumnIds} value={`${visibleColumnIds.length} of ${hideableColumns.length} columns shown`} onOptionSelect={...} style={{ minWidth: 220 }}>
    {hideableColumns.map((column) => <Option key={column.id} value={column.id} text={label}>{label}</Option>)}
  </Dropdown>
  <Button appearance="secondary" icon={<ArrowDownloadRegular />} onClick={exportCsv}>Export CSV</Button>
</div>
```

Columns dropdown on the left, Export button right-aligned via `justify-content: space-between` on the shared row — not two stacked, independently left-aligned elements.

## Auto-refresh

A grid backed by a list query must poll (`refetchInterval: GRID_REFRESH_INTERVAL_MS`) and show when it last refreshed: pass `updatedAt={dataUpdatedAt}` and `isRefreshing={isFetching}` to `DataTable` (or render `LastRefreshed` beside Export CSV in a hand-rolled grid). The global *Refreshing data…* pill is automatic for any polling query. An edit dialog opened from the grid must use `useRecordChange` so the user is warned, with a Refresh action, when the record changes underneath them.

## How to implement it

**Default: use the shared `DataTable` component** (`web/src/components/DataTable.tsx`). It already implements all five features via TanStack Table (`@tanstack/react-table`) and the toolbar above. Pass `columns`, `data`, `getRowId`, `initialSorting`, `exportFileName`. This covers every flat (non-hierarchical) grid.

**When a grid can't use `DataTable` directly** (e.g. Shipments, if they render case rows with nested item rows — a shape `DataTable` doesn't support), it must still hand-roll the same five features using the same TanStack Table primitives (`useReactTable`, `getCoreRowModel`, `getSortedRowModel`, `getFilteredRowModel`, `columnResizeMode: 'onChange'`, `enableColumnResizing: true`) and the exact toolbar markup above — copy the toolbar and column handling from `DataTable.tsx`. Do not fall back to a lesser pattern (no per-column filter, a `<details>` disclosure for column visibility, a left-aligned/standalone Export button) just because the grid is hierarchical.

A column's `cell` is called as a plain function, so the buttons in a row keep their focus, and a click under way, when the page redraws. It cannot use hooks; put those in a component that it returns.

## Using the Access app as a reference, and where the web app should exceed it

The legacy source is the Access database: forms and reports are exported under `docs/discovery` (see `object-inventory.md`, and `tools/Export-AccessSource.ps1` to re-export). Use the matching Access form, report or query for the real field set and labels when building or auditing a grid's columns — don't guess column names. The Access grids (datasheets and continuous forms) do not offer per-user column resizing, column show/hide or CSV export; the five grid features above are a deliberate improvement, so don't strip them back to match Access.


## Verifying a change

After touching a grid's toolbar or feature set, confirm in the running app (not just `tsc --noEmit`):
- the Columns dropdown opens, shows every hideable column, and toggling one actually hides/shows that column and updates the "N of M" count
- the Export button is visually right-aligned opposite the Columns dropdown
- sorting, per-column filtering, and column resizing still work after the change
