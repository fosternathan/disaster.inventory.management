import { useState, type ReactElement } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner, Textarea } from '@fluentui/react-components';
import { AddRegular, DeleteRegular, EditRegular } from '@fluentui/react-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { apiClient } from '../../api/client';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useRequiredDr } from '../equipment/NoCurrentDr';

export interface Choice { value: string; label: string }
export interface FieldSpec {
  key: string;
  label: string;
  type?: 'text' | 'date' | 'check' | 'long' | 'choice';
  required?: boolean;
  max?: number;
  /** A list, or one worked out from the rest of the form (cascading choices). */
  choices?: Choice[] | ((form: Record<string, unknown>) => Choice[]);
  /** Fields emptied when this one changes, because their choices depend on it. */
  clears?: string[];
  /** Fields that must be filled in before this one can be chosen. */
  needs?: string;
  /** A choice saved as a number (a hotel or vehicle id). */
  numeric?: boolean;
}
export type Row = Record<string, unknown> & { id: number };

export interface RecordPageProps {
  title: string;
  /** What one row is called, in buttons and titles. */
  noun: string;
  icon: ReactElement;
  /** The path under the Disaster Response. */
  path: string;
  fields: FieldSpec[];
  columns: ColumnDef<Row>[];
  name: (row: Row) => string;
  blank: () => Record<string, unknown>;
  canDelete?: boolean;
}

function RecordDialog({ drId, row, props, onClose }: { drId: number; row: Row | null; props: RecordPageProps; onClose: () => void }) {
  const client = useQueryClient();
  const [form, setForm] = useState<Record<string, unknown>>(() => ({ ...props.blank(), ...row }));
  const save = useMutation({
    mutationFn: async () => {
      const url = `/disaster-responses/${drId}/${props.path}`;
      await (row ? apiClient.put(`${url}/${row.id}`, form) : apiClient.post(url, form));
    },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['staffing', drId] }); onClose(); },
  });
  const set = (key: string, value: unknown) => setForm((f) => {
    const next: Record<string, unknown> = { ...f, [key]: value };
    if (f[key] !== value) for (const other of props.fields.find((s) => s.key === key)?.clears ?? []) next[other] = '';
    return next;
  });
  const ready = props.fields.every((f) => !f.required || String(form[f.key] ?? '').trim() !== '');
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(820px, 95vw)', maxWidth: 'min(820px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{row ? `Edit ${props.name(row)}` : `New ${props.noun}`}</ThemedDialogTitle>
          <DialogContent className="form-grid">
            {save.isError && <MessageBar intent="error" layout="multiline" className="full"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            {props.fields.map((f) => {
              const text = String(form[f.key] ?? '');
              const choices = typeof f.choices === 'function' ? f.choices(form) : f.choices ?? [];
              if (f.type === 'check') return <Checkbox key={f.key} className="full" label={f.label} checked={Boolean(form[f.key])} onChange={(_, d) => set(f.key, Boolean(d.checked))} />;
              return (
                <Field key={f.key} label={f.label} required={f.required} className={f.type === 'long' ? 'full' : undefined}>
                  {f.type === 'choice' ? (
                    <Dropdown value={choices.find((c) => c.value === text)?.label ?? ''} selectedOptions={[text]}
                      disabled={f.needs !== undefined && !form[f.needs]}
                      onOptionSelect={(_, d) => set(f.key, !d.optionValue ? (f.numeric ? null : '') : f.numeric ? Number(d.optionValue) : d.optionValue)}>
                      <Option key="none" value="" text="None">None</Option>
                      {choices.map((c) => <Option key={c.value} value={c.value} text={c.label}>{c.label}</Option>)}
                    </Dropdown>
                  ) : f.type === 'long' ? (
                    <Textarea value={text} rows={6} maxLength={f.max} resize="vertical" onChange={(_, d) => set(f.key, d.value)} />
                  ) : (
                    <Input type={f.type === 'date' ? 'date' : 'text'} value={text} maxLength={f.max} onChange={(_, d) => set(f.key, f.type === 'date' ? d.value || null : d.value)} />
                  )}
                </Field>
              );
            })}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!ready || save.isPending} onClick={() => save.mutate()}>Save</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function Records({ drId, props }: { drId: number; props: RecordPageProps }) {
  const { canEditEquipment } = useAuth();
  const client = useQueryClient();
  const rows = useQuery({ queryKey: ['staffing', drId, props.path], queryFn: async () => (await apiClient.get<Row[]>(`/disaster-responses/${drId}/${props.path}`)).data });
  const [editing, setEditing] = useState<{ row: Row | null } | null>(null);
  const remove = useMutation({
    mutationFn: async (id: number) => { await apiClient.delete(`/disaster-responses/${drId}/${props.path}/${id}`); },
    onSuccess: () => client.invalidateQueries({ queryKey: ['staffing', drId] }),
  });
  const columns: ColumnDef<Row>[] = [
    ...(canEditEquipment ? [{
      id: 'actions', size: props.canDelete ? 96 : 56, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => (
        <span style={{ display: 'inline-flex' }}>
          <Button appearance="subtle" aria-label={`Edit ${props.name(row.original)}`} icon={<EditRegular />} onClick={() => setEditing({ row: row.original })} />
          {props.canDelete && <Button appearance="subtle" aria-label={`Delete ${props.name(row.original)}`} icon={<DeleteRegular />}
            onClick={() => { if (window.confirm(`Delete ${props.name(row.original)}?`)) remove.mutate(row.original.id); }} />}
        </span>
      ),
    } satisfies ColumnDef<Row>] : []),
    ...props.columns,
  ];
  return (
    <>
      {canEditEquipment && <div style={{ marginBottom: 8 }}><Button appearance="primary" icon={<AddRegular />} onClick={() => setEditing({ row: null })}>{`New ${props.noun}`}</Button></div>}
      {remove.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(remove.error)}</MessageBarBody></MessageBar>}
      {rows.isLoading && <Spinner label={`Loading ${props.title.toLowerCase()}...`} />}
      {rows.isError && <MessageBar intent="error"><MessageBarBody>{`Couldn't load ${props.title.toLowerCase()}. Is the API running?`}</MessageBarBody></MessageBar>}
      {rows.data && (
        <DataTable updatedAt={rows.dataUpdatedAt} isRefreshing={rows.isFetching} data={rows.data} columns={columns} getRowId={(r) => String(r.id)}
          initialSorting={[]} gridId={props.path} fitToColumnSizes exportFileName={`${props.path}.csv`} />
      )}
      {editing && <RecordDialog drId={drId} row={editing.row} props={props} onClose={() => setEditing(null)} />}
    </>
  );
}

/** A list of one kind of record on the current Disaster Response, with add, edit and (where allowed) delete. */
export function RecordPage(props: RecordPageProps) {
  const { dr, notice } = useRequiredDr();
  return (
    <div>
      <PageHeader title={props.title} icon={props.icon} />
      {notice}
      {dr && <Records key={dr.id} drId={dr.id} props={props} />}
    </div>
  );
}
