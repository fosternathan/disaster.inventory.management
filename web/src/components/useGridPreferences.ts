import { useEffect, useRef, useState } from 'react';
import type { ColumnFiltersState, ColumnSizingState, SortingState, VisibilityState } from '@tanstack/react-table';
import { usePreferences } from '../app/PreferencesContext';

/** What is remembered per grid for each user: how it is sorted, how wide its columns are, and which are hidden. */
export interface GridPreferences {
  sorting: SortingState;
  columnSizing: ColumnSizingState;
  columnVisibility: VisibilityState;
  /** The per-column filters typed under the headers; optional so a grid without them (or an older saved layout) still fits. */
  columnFilters?: ColumnFiltersState;
}

/** Keeps only what still applies to the grid's current columns, so a renamed or removed column cannot break a saved layout. */
function sanitize(raw: Partial<GridPreferences> | undefined, columnIds: string[]): Partial<GridPreferences> {
  if (!raw || typeof raw !== 'object') return {};
  const known = new Set(columnIds);
  const out: Partial<GridPreferences> = {};
  if (Array.isArray(raw.sorting)) {
    const sorting = raw.sorting.filter((s) => s && known.has(s.id) && typeof s.desc === 'boolean');
    if (sorting.length > 0) out.sorting = sorting;
  }
  if (raw.columnSizing && typeof raw.columnSizing === 'object') {
    out.columnSizing = Object.fromEntries(Object.entries(raw.columnSizing).filter(([id, w]) => known.has(id) && typeof w === 'number' && w > 0));
  }
  if (raw.columnVisibility && typeof raw.columnVisibility === 'object') {
    out.columnVisibility = Object.fromEntries(Object.entries(raw.columnVisibility).filter(([id, v]) => known.has(id) && typeof v === 'boolean'));
  }
  if (Array.isArray(raw.columnFilters)) {
    const columnFilters = raw.columnFilters.filter((f) => f && known.has(f.id) && f.value !== undefined && f.value !== null && f.value !== '');
    if (columnFilters.length > 0) out.columnFilters = columnFilters;
  }
  return out;
}

/**
 * Remembers a grid's sort, column widths, column visibility and column filters for the signed-in user (stored in the database, so it
 * follows them to other computers). Returns the saved layout to start from, to be applied as the grid's initial state.
 * Pass no `gridId` to leave a grid unremembered. Call `useSaveGridPreferences` with the live state to keep it up to date.
 */
export function useSavedGrid(gridId: string | undefined, columnIds: string[]): Partial<GridPreferences> {
  const prefs = usePreferences();
  const [saved] = useState(() => (gridId ? sanitize(prefs.get<Partial<GridPreferences>>(`grid:${gridId}`), columnIds) : {}));
  return saved;
}

/** Saves the grid's layout whenever it changes from what was last saved (the start state is not saved, so untouched grids leave no trace). */
export function useSaveGridPreferences(gridId: string | undefined, state: GridPreferences, startedWith: GridPreferences) {
  const prefs = usePreferences();
  const last = useRef(JSON.stringify(startedWith));
  const json = JSON.stringify(state);
  useEffect(() => {
    if (!gridId || json === last.current) return;
    last.current = json;
    prefs.set(`grid:${gridId}`, JSON.parse(json));
  }, [gridId, json, prefs]);
}
