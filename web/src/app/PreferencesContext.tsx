import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';

const QUERY_KEY = ['user-preferences'];
const SAVE_DELAY_MS = 600;

type Stored = Record<string, string>;

export interface PreferencesValue {
  /** The saved value for a key (already parsed), or undefined when the user has never saved one. */
  get: <T>(key: string) => T | undefined;
  /** Remembers a value now and saves it to the server shortly after (rapid changes, e.g. dragging a column, collapse into one save). */
  set: (key: string, value: unknown) => void;
  /** Forgets one saved preference so its default applies again. */
  remove: (key: string) => Promise<void>;
  /** Forgets every saved preference (the "reset to defaults" action). */
  resetAll: () => Promise<void>;
}

/** Outside a provider (tests, public pages) preferences are simply not remembered. */
const PreferencesContext = createContext<PreferencesValue>({
  get: () => undefined,
  set: () => {},
  remove: async () => {},
  resetAll: async () => {},
});

/**
 * Loads the signed-in user's saved UI preferences (theme, navigation, grid columns) from the API once and
 * holds back its children until they are known, so screens start in the user's own layout. If the load fails
 * the app still opens with defaults.
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => (await apiClient.get<Stored>('/me/preferences')).data,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Values not yet sent to the server, so they can be flushed when the page is hidden or closed.
  const pending = useRef(new Map<string, string>());

  const send = useCallback((key: string) => {
    const timer = timers.current.get(key);
    if (timer) clearTimeout(timer);
    timers.current.delete(key);
    const json = pending.current.get(key);
    if (json === undefined) return;
    pending.current.delete(key);
    void apiClient.put(`/me/preferences/${encodeURIComponent(key)}`, { value: json }).catch(() => {
      /* a missed save only means the preference is not remembered this time */
    });
  }, []);

  const flushAll = useCallback(() => {
    for (const key of [...pending.current.keys()]) send(key);
  }, [send]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushAll();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushAll);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushAll);
      flushAll();
    };
  }, [flushAll]);

  const value = useMemo<PreferencesValue>(() => {
    const cache = () => queryClient.getQueryData<Stored>(QUERY_KEY) ?? {};
    return {
      get: <T,>(key: string) => {
        const raw = cache()[key];
        if (raw === undefined) return undefined;
        try {
          return JSON.parse(raw) as T;
        } catch {
          return undefined;
        }
      },
      set: (key, v) => {
        const json = JSON.stringify(v);
        if (cache()[key] === json) return;
        queryClient.setQueryData<Stored>(QUERY_KEY, { ...cache(), [key]: json });
        pending.current.set(key, json);
        const existing = timers.current.get(key);
        if (existing) clearTimeout(existing);
        timers.current.set(key, setTimeout(() => send(key), SAVE_DELAY_MS));
      },
      remove: async (key) => {
        const { [key]: _removed, ...rest } = cache();
        queryClient.setQueryData<Stored>(QUERY_KEY, rest);
        pending.current.delete(key);
        const timer = timers.current.get(key);
        if (timer) clearTimeout(timer);
        timers.current.delete(key);
        return apiClient.delete(`/me/preferences/${encodeURIComponent(key)}`).then(() => undefined, () => undefined);
      },
      resetAll: async () => {
        for (const timer of timers.current.values()) clearTimeout(timer);
        timers.current.clear();
        pending.current.clear();
        await apiClient.delete('/me/preferences');
        queryClient.setQueryData<Stored>(QUERY_KEY, {});
      },
    };
  }, [queryClient, send]);

  if (query.isPending) return null;
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  return useContext(PreferencesContext);
}

/** Every preference the signed-in user has saved, as raw JSON strings keyed by name. Live: it updates as preferences change. */
export function usePreferenceList(): Stored {
  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => (await apiClient.get<Stored>('/me/preferences')).data,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return data ?? {};
}
