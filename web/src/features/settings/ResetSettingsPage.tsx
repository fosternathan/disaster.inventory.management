import { useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  MessageBar,
  MessageBarBody,
  Text,
} from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowResetRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { usePreferenceList, usePreferences } from '../../app/PreferencesContext';
import { THEME_STORAGE_KEY, useThemeMode } from '../../app/ThemeModeContext';
interface SavedSetting {
  key: string;
  name: string;
  value: string;
}

/** The name a saved preference is shown under. Grid layouts are named after their grid. */
export function savedSettingName(key: string): string {
  if (key === 'theme') return 'Theme';
  if (key === 'navOpen') return 'Navigation menu (open or collapsed)';
  if (key.startsWith('grid:')) return `Grid layout: ${key.slice('grid:'.length)}`;
  if (key.startsWith('filter:')) {
    const [screen, ...name] = key.slice('filter:'.length).split(':');
    return `Filter: ${screen} (${name.join(':')})`;
  }
  return key;
}

const MAX_SHOWN = 160;

/** The saved value as text, shortened so a long grid layout does not fill the row. */
function shown(raw: string): string {
  return raw.length > MAX_SHOWN ? `${raw.slice(0, MAX_SHOWN - 3)}...` : raw;
}

/**
 * Lists every layout choice saved for the signed-in user (theme, navigation menu and each grid's sort order, column widths and
 * hidden columns), so each one can be reset on its own, or all of them together.
 */
export function ResetSettingsPage() {
  const prefs = usePreferences();
  const { setPreference } = useThemeMode();
  const saved = usePreferenceList();
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const rows = useMemo<SavedSetting[]>(
    () => Object.entries(saved).map(([key, raw]) => ({ key, name: savedSettingName(key), value: shown(raw) })),
    [saved],
  );

  const resetOne = async (row: SavedSetting) => {
    setBusy(true);
    setNotice(null);
    await prefs.remove(row.key);
    if (row.key === 'theme') {
      // Back to the default theme straight away; the theme is also kept in this browser.
      try {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } catch {
        /* storage unavailable */
      }
      setPreference('system');
      setNotice(`${row.name} was reset to its default.`);
    } else {
      setNotice(`${row.name} was reset. Reload the page to see it take effect everywhere.`);
    }
    setBusy(false);
  };

  const resetAll = async () => {
    setConfirmAll(false);
    setBusy(true);
    await prefs.resetAll();
    try {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } catch {
      /* storage unavailable */
    }
    // Reload so the theme, navigation and every grid start from their defaults.
    window.location.reload();
  };

  const columns: ColumnDef<SavedSetting>[] = [
    {
      id: 'actions',
      size: 110,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => (
        <Button
          size="small"
          appearance="subtle"
          icon={<ArrowResetRegular />}
          disabled={busy}
          aria-label={`Reset ${row.original.name}`}
          onClick={() => void resetOne(row.original)}
        >
          Reset
        </Button>
      ),
    },
    { accessorKey: 'name', header: 'Setting', size: 260 },
    { accessorKey: 'key', header: 'Key', size: 160 },
    { accessorKey: 'value', header: 'Saved value', size: 420 },
  ];

  return (
    <div>
      <PageHeader title="Reset Settings" icon={<ArrowResetRegular />} />
      <Text as="p">
        These are the layout choices saved for your account: your theme, the navigation menu, and each grid&apos;s sort order,
        column widths, hidden columns and filters. Reset one to its default, or reset them all.
      </Text>

      {notice && (
        <MessageBar intent="success" style={{ margin: '12px 0' }}>
          <MessageBarBody>{notice}</MessageBarBody>
        </MessageBar>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, margin: '12px 0' }}>
        <Text>{rows.length === 0 ? 'Nothing is saved. Everything is at its default.' : `${rows.length} saved ${rows.length === 1 ? 'setting' : 'settings'}`}</Text>
        <Button appearance="primary" icon={<ArrowResetRegular />} disabled={rows.length === 0 || busy} onClick={() => setConfirmAll(true)}>
          Reset all
        </Button>
      </div>

      {rows.length > 0 && (
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(item) => item.key}
          initialSorting={[{ id: 'name', desc: false }]}
          gridId="reset-settings"
          exportFileName="saved-settings.csv"
          columnOrder={['actions', 'name', 'key', 'value']}
        />
      )}

      <Dialog open={confirmAll} onOpenChange={(_, d) => !busy && setConfirmAll(d.open)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Reset all saved settings?</DialogTitle>
            <DialogContent>
              This puts your theme, navigation menu and every grid&apos;s sort order, column widths and hidden columns back to the
              defaults, on every computer you use. The page will reload.
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" disabled={busy} onClick={() => setConfirmAll(false)}>
                Cancel
              </Button>
              <Button appearance="primary" disabled={busy} onClick={() => void resetAll()}>
                Reset all
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
