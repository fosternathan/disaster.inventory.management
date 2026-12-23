import { useCallback, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';

/**
 * A screen's own filter choice, remembered for the signed-in user (in the database, like grid layouts) and restored next time.
 * Unlike the Disaster Response selection, which is shared by every screen, each `screenId` + `name` is remembered separately.
 * A saved value that no longer fits (`accept` returns false, e.g. an option that was removed) is ignored in favour of the default.
 */
export function useRememberedFilter<T>(screenId: string, name: string, initial: T, accept: (value: unknown) => value is T): [T, (value: T) => void] {
  const prefs = usePreferences();
  const key = `filter:${screenId}:${name}`;
  const [value, setValue] = useState<T>(() => {
    const saved = prefs.get<unknown>(key);
    return saved !== undefined && accept(saved) ? saved : initial;
  });
  const update = useCallback((next: T) => {
    setValue(next);
    prefs.set(key, next);
  }, [prefs, key]);
  return [value, update];
}

/** Like `useRememberedFilter` for a set of choices (a status list, say); a set is stored as an array and only known options are restored (any string when no `options` are given). */
export function useRememberedSetFilter<T extends string>(
  screenId: string,
  name: string,
  initial: ReadonlySet<T>,
  options?: readonly T[],
  /** True when something else (e.g. a Home tile) chose the starting filter, so the remembered one is not used for this visit. */
  ignoreSaved = false,
): [Set<T>, (value: Set<T>) => void] {
  const prefs = usePreferences();
  const key = `filter:${screenId}:${name}`;
  const [value, setValue] = useState<Set<T>>(() => {
    const saved = prefs.get<unknown>(key);
    if (ignoreSaved || !Array.isArray(saved)) return new Set(initial);
    return new Set(saved.filter((item): item is T => typeof item === 'string' && (!options || (options as readonly unknown[]).includes(item))));
  });
  const update = useCallback((next: Set<T>) => {
    setValue(next);
    prefs.set(key, [...next]);
  }, [prefs, key]);
  return [value, update];
}

/** True when two sets hold the same items (used to tell whether a filter differs from its default). */
export function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  return a.size === b.size && [...a].every((item) => b.has(item));
}
