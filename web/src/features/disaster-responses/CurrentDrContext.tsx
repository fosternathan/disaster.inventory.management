import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useDisasterResponses } from './disasterResponses.api';
import type { DisasterResponse } from '../../api/types';

const STORAGE_KEY = 'dims.currentDr';

function readStored(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const id = raw === null ? NaN : Number(raw);
    return Number.isInteger(id) ? id : null;
  } catch {
    return null;
  }
}

const ALL_KEY = 'dims.allDrs';

/** The saved All DRs choice: true or false, or null when the user has never chosen. */
function readAll(): boolean | null {
  try {
    const raw = localStorage.getItem(ALL_KEY);
    return raw === null ? null : raw === '1';
  } catch {
    return null;
  }
}

export interface CurrentDr {
  /** The Disaster Responses this user may work with (the API already limits non-admins to their assigned ones). */
  options: DisasterResponse[];
  /** The DR the equipment screens are showing: the saved choice if it still exists, else the first open one, else the first. */
  current: DisasterResponse | null;
  select: (id: number) => void;
  /** Admin and Logistics Fulfillment can look across every DR: the header then offers "All DRs", and it is their default. */
  canViewAll: boolean;
  /** True while the All DRs view is chosen. `current` still names a DR, for the screens that work in one. */
  allSelected: boolean;
  selectAll: () => void;
}

const CurrentDrContext = createContext<CurrentDr | null>(null);

/**
 * Equipment belongs to one Disaster Response, so every equipment screen works in the "current" DR chosen in the header, and
 * the choice follows the user between visits on this device. Users assigned to a single DR never have to choose: the header names it.
 * `onlyCurrent` keeps to the current one even when the API returns more, for an Admin acting as a DR user, who then sees what one sees.
 */
export function CurrentDrProvider({ children, canViewAll = false, onlyCurrent = false }: { children: ReactNode; canViewAll?: boolean; onlyCurrent?: boolean }) {
  const { data } = useDisasterResponses();
  const [storedId, setStoredId] = useState<number | null>(readStored);
  // No saved choice yet means All DRs for the roles that can see every DR.
  const [allChosen, setAllChosen] = useState<boolean>(() => readAll() ?? true);
  const allSelected = canViewAll && allChosen;

  const reachable = useMemo(() => data ?? [], [data]);
  const current = useMemo(
    () => reachable.find((d) => d.id === storedId) ?? reachable.find((d) => d.status === 'Open') ?? reachable[0] ?? null,
    [reachable, storedId],
  );
  const options = useMemo(() => (onlyCurrent && current ? [current] : reachable), [onlyCurrent, current, reachable]);

  const selectAll = useCallback(() => {
    setAllChosen(true);
    try {
      localStorage.setItem(ALL_KEY, '1');
    } catch {
      // Storage can be unavailable; the choice then lasts until the page is closed.
    }
  }, []);

  const select = useCallback((id: number) => {
    setStoredId(id);
    setAllChosen(false);
    try {
      localStorage.setItem(ALL_KEY, '0');
      localStorage.setItem(STORAGE_KEY, String(id));
    } catch {
      // Storage can be unavailable (private mode); the choice then lasts until the page is closed.
    }
  }, []);

  const value = useMemo(() => ({ options, current, select, canViewAll, allSelected, selectAll }), [options, current, select, canViewAll, allSelected, selectAll]);
  return <CurrentDrContext.Provider value={value}>{children}</CurrentDrContext.Provider>;
}

/** The current Disaster Response, or null outside the provider (the sign-in screen). */
export function useCurrentDr(): CurrentDr | null {
  return useContext(CurrentDrContext);
}
