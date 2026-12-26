import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { FluentProvider } from '@fluentui/react-components';
import { useCustomization } from './brandingStore';
import { getAppEnvironment, getThemeFor, type ThemeMode, type ThemePreference } from './theme';

export const THEME_STORAGE_KEY = 'dims-theme-preference';

interface ThemeModeValue {
  preference: ThemePreference;
  mode: ThemeMode;
  setPreference: (p: ThemePreference) => void;
}

const ThemeModeContext = createContext<ThemeModeValue>({
  preference: 'light',
  mode: 'light',
  setPreference: () => {},
});

function readStored(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* storage unavailable */
  }
  return 'system';
}

function systemMode(): ThemeMode {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeModeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStored);
  const [system, setSystem] = useState<ThemeMode>(systemMode);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const mode: ThemeMode = preference === 'system' ? system : preference;
  const { color } = useCustomization();
  const theme = useMemo(() => getThemeFor(getAppEnvironment(), mode, color), [mode, color]);

  useEffect(() => {
    document.documentElement.style.colorScheme = mode;
    document.body.style.backgroundColor = theme.colorNeutralBackground1;
  }, [mode, theme]);

  const value = useMemo<ThemeModeValue>(
    () => ({
      preference,
      mode,
      setPreference: (p) => {
        setPreferenceState(p);
        try {
          localStorage.setItem(THEME_STORAGE_KEY, p);
        } catch {
          /* ignore */
        }
      },
    }),
    [preference, mode],
  );

  return (
    <ThemeModeContext.Provider value={value}>
      <FluentProvider theme={theme} style={{ height: '100%' }}>
        {children}
      </FluentProvider>
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode(): ThemeModeValue {
  return useContext(ThemeModeContext);
}
