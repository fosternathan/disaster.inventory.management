import { useMemo, useState } from 'react';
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
import { EditRegular, SearchRegular } from '@fluentui/react-icons';
import { useAppSettings, useUpdateAppSetting } from './settings.api';
import { getErrorMessage } from '../../api/errors';
import type { AppSetting } from '../../api/types';

/**
 * Admin key/value application settings: search the grid, click a row's edit icon, and the
 * setting opens in an editor below the grid where it can be saved or cancelled.
 * Add new settings server-side in AppSettingKeys — they show up here automatically.
 */
/** The name column wraps long names onto extra lines instead of running into the value column. */
const NAME_CELL_STYLE = { width: 240, minWidth: 0, overflow: 'hidden', whiteSpace: 'normal', overflowWrap: 'anywhere' } as const;

const settingLabel = (s: AppSetting) => s.displayName?.trim() || s.key;

export function AppSettingsCard() {
  const { data, isLoading, isError } = useAppSettings();
  const update = useUpdateAppSetting();
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState('');


  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!data) return [];
    const all = [...data].sort((a, b) => settingLabel(a).localeCompare(settingLabel(b), undefined, { sensitivity: 'base' }));
    return term ? all.filter((s) => `${s.key} ${settingLabel(s)} ${s.value}`.toLowerCase().includes(term)) : all;
  }, [data, search]);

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
    <Card>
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
                <TableHeaderCell style={{ width: 240 }}>Setting</TableHeaderCell>
                <TableHeaderCell>Value</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((setting) => (
                <TableRow
                  key={setting.id}
                  style={setting.id === editingId ? { backgroundColor: tokens.colorNeutralBackground1Selected } : undefined}
                >
                  <TableCell style={{ width: 40, minWidth: 40, maxWidth: 40 }}>
                    <Tooltip content={`Edit ${setting.key}`} relationship="label">
                      <Button appearance="subtle" size="small" icon={<EditRegular />} onClick={() => startEditing(setting)} />
                    </Tooltip>
                  </TableCell>
                  <TableCell style={NAME_CELL_STYLE} title={setting.description ?? undefined}>
                    {settingLabel(setting)}
                  </TableCell>
                  <TableCell style={{ minWidth: 0, overflow: 'hidden' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={setting.value}>
                      {setting.value || <Caption1>(not set)</Caption1>}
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
