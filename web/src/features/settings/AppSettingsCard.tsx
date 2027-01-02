import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Body1Strong,
  Button,
  Caption1,
  Card,
  CardHeader,
  Input,
  MessageBar,
  MessageBarBody,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Textarea,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { ChevronRightRegular, EditRegular, SearchRegular } from '@fluentui/react-icons';
import { useAppSettings, useUpdateAppSetting } from './settings.api';
import { getErrorMessage } from '../../api/errors';
import type { AppSetting } from '../../api/types';
import { DEFAULT_NAME } from '../../app/brandingStore';
import { useItemGroupTiles } from '../stock-tiles/stockTiles.api';
import { useBranding } from './branding.api';
import { useSavedCaseOptions } from '../cases/caseOptions.api';

/**
 * Admin key/value application settings: search the grid, click a row's edit icon, and the
 * setting opens in an editor below the grid where it can be saved or cancelled.
 * Add new settings server-side in AppSettingKeys — they show up here automatically.
 * Settings with a page of their own (SettingPages) have a line here that opens it.
 */
/** The name column wraps long names onto extra lines instead of running into the value column. */
const NAME_WIDTH = 'min(240px, 30vw)';
const NAME_CELL_STYLE = { width: NAME_WIDTH, minWidth: 0, overflow: 'hidden', whiteSpace: 'normal', overflowWrap: 'anywhere' } as const;

/** A line of the grid: a value edited below it, or a setting that opens its own page. */
type Row = { label: string; value: string; setting: AppSetting } | { label: string; value: string; to: string };

const settingLabel = (s: AppSetting) => s.displayName?.trim() || s.key;

export function AppSettingsCard() {
  const { data, isLoading, isError } = useAppSettings();
  const update = useUpdateAppSetting();
  const navigate = useNavigate();
  const groups = useItemGroupTiles().data;
  const branding = useBranding().data;
  const cases = useSavedCaseOptions().data;
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');


  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!data) return [];
    const all: Row[] = [
      ...data.map((setting) => ({ label: settingLabel(setting), value: setting.value, setting })),
      { label: 'Dashboard and SitRep tiles', to: '/settings/tiles', value: groups ? `${groups.filter((g) => g.showOnDashboard).length} on the dashboard, ${groups.filter((g) => g.showOnSitrep).length} on the SitRep` : '' },
      { label: 'Cases and seals', to: '/settings/cases', value: cases ? `Seals are ${cases.useSeals ? 'used' : 'not used'}, cases in ${cases.caseWeight.toLowerCase()}${cases.caseItalic ? ' italic' : ''} type` : '' },
      { label: 'Header logo', to: '/settings/logo', value: branding ? (branding.logoDataUrl ? 'Your own logo' : 'The default logo') : '' },
      { label: 'Names and color', to: '/settings/names', value: branding ? `${branding.appName || DEFAULT_NAME}, ${branding.color || 'built-in color'}` : '' },
    ].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
    return term ? all.filter((r) => `${'setting' in r ? r.setting.key : ''} ${r.label} ${r.value}`.toLowerCase().includes(term)) : all;
  }, [data, search, groups, branding, cases]);

  const editing = data?.find((s) => s.id === editingId) ?? null;

  const startEditing = (setting: AppSetting) => {
    update.reset();
    setDraft(setting.isSecret ? '' : setting.value); // a saved secret is never sent back, so start blank
    setEditingId(setting.id);
  };
  const stopEditing = () => {
    update.reset();
    setEditingId(null);
  };

  return (
    <Card style={{ marginBottom: tokens.spacingVerticalL }}>
      <CardHeader header={<Body1Strong>Application Settings</Body1Strong>} />
      <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Input
          aria-label="Search table"
          placeholder="Search table"
          contentBefore={<SearchRegular />}
          value={search}
          onChange={(_, d) => setSearch(d.value)}
        />

        {isLoading && <Spinner label="Loading settings..." />}
        {isError && (
          <MessageBar intent="error">
            <MessageBarBody>Couldn't load settings. Is the API running?</MessageBarBody>
          </MessageBar>
        )}

        {data && (
          <Table aria-label="Application settings" style={{ tableLayout: 'fixed', width: '100%' }}>
            <TableHeader>
              <TableRow>
                <TableHeaderCell style={{ width: 40, minWidth: 40, maxWidth: 40 }} aria-label="Actions" />
                <TableHeaderCell style={{ width: NAME_WIDTH }}>Setting</TableHeaderCell>
                <TableHeaderCell>Value</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={'to' in row ? row.to : row.setting.id}
                  style={'setting' in row && row.setting.id === editingId ? { backgroundColor: tokens.colorNeutralBackground1Selected } : undefined}
                >
                  <TableCell style={{ width: 40, minWidth: 40, maxWidth: 40 }}>
                    {'to' in row ? (
                      <Tooltip content={`Open ${row.label}`} relationship="label">
                        <Button appearance="subtle" size="small" icon={<ChevronRightRegular />} onClick={() => navigate(row.to, { state: { fromLabel: 'Settings' } })} />
                      </Tooltip>
                    ) : (
                      <Tooltip content={`Edit ${row.setting.key}`} relationship="label">
                        <Button appearance="subtle" size="small" icon={<EditRegular />} onClick={() => startEditing(row.setting)} />
                      </Tooltip>
                    )}
                  </TableCell>
                  <TableCell style={NAME_CELL_STYLE} title={'setting' in row ? row.setting.description ?? undefined : undefined}>
                    {row.label}
                  </TableCell>
                  <TableCell style={{ minWidth: 0, overflow: 'hidden' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'to' in row ? 'normal' : 'nowrap' }} title={row.value}>
                      {row.value || <Caption1>(not set)</Caption1>}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell><Caption1>No settings match.</Caption1></TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}

        {editing && (
          <section
            aria-label={`Edit ${editing.key}`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: 16,
              border: `1px solid ${tokens.colorNeutralStroke2}`,
              borderRadius: tokens.borderRadiusMedium,
            }}
          >
            <Body1Strong>Edit {settingLabel(editing)}</Body1Strong>
            {editing.description && <Caption1>{editing.description}</Caption1>}
            {update.isError && (
              <MessageBar intent="error">
                <MessageBarBody>{getErrorMessage(update.error)}</MessageBarBody>
              </MessageBar>
            )}
            {editing.isSecret ? (
              <>
                <Input
                  aria-label="Value"
                  type="password"
                  autoComplete="new-password"
                  placeholder={editing.value ? 'Enter a new value to replace the saved one' : 'Not set'}
                  value={draft}
                  onChange={(_, d) => setDraft(d.value)}
                />
                <Caption1>Saved secrets are hidden. Saving a blank value clears it.</Caption1>
              </>
            ) : (
              <Textarea aria-label="Value" rows={4} value={draft} onChange={(_, d) => setDraft(d.value)} />
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                appearance="primary"
                disabled={update.isPending}
                onClick={() => update.mutate({ id: editing.id, value: draft }, { onSuccess: stopEditing })}
              >
                Save
              </Button>
              <Button appearance="secondary" onClick={stopEditing}>Cancel</Button>
            </div>
          </section>
        )}
      </div>
    </Card>
  );
}
