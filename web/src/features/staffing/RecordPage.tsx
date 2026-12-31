import { cloneElement, Fragment, useState, type ReactElement, type ReactNode } from 'react';
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, Label, MessageBar, MessageBarBody, Option, Spinner, Textarea } from '@fluentui/react-components';
import { AddRegular, DeleteRegular, EditRegular, OpenRegular } from '@fluentui/react-icons';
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
  /** The height of a long text. */
  rows?: number;
  /** A list, or one worked out from the rest of the form (cascading choices). */
  choices?: Choice[] | ((form: Record<string, unknown>) => Choice[]);
  /** Fields emptied when this one changes, because their choices depend on it. */
  clears?: string[];
  /** Fields that must be filled in before this one can be chosen. */
  needs?: string;
  /** A choice saved as a number (a hotel or vehicle id). */
  numeric?: boolean;
  /** For a choice kept in more than one form key: which choice is picked, and what picking one sets. */
  picked?: (form: Record<string, unknown>) => string;
  pick?: (value: string) => Record<string, unknown>;
  /** Shown under the field. */
  hint?: string;
  /** A long text under a heading that opens and closes. */
  collapsible?: boolean;
  /** Something of the page's own after this field. row is null for a new one. */
  after?: (props: { drId: number; row: Row | null; form: Record<string, unknown>; set: (key: string, value: unknown) => void }) => ReactNode;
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
  /** Shown above the list. */
  above?: (drId: number) => ReactNode;
  /** Why this user cannot add or change rows here, when they otherwise could. Shown in place of the buttons. */
  locked?: string;
  /** Something that can be done with a saved row, offered in the grid and in its dialog. Answers what to tell the user. */
  rowAction?: { label: string; icon: ReactElement; run: (drId: number, row: Row) => Promise<string> };
  /** A dialog to read one row in, opened from the grid by anyone who sees the page. onEdit is missing for someone who cannot edit. */
  view?: (props: { drId: number; row: Row; onClose: () => void; onEdit?: () => void }) => ReactNode;
}

/** Runs a page's row action and shows how it went. */
function useRowAction(drId: number, action: RecordPageProps['rowAction']) {
  return useMutation({ mutationFn: (row: Row) => action!.run(drId, row) });
}

function RecordDialog({ drId, row, props, onClose }: { drId: number; row: Row | null; props: RecordPageProps; onClose: () => void }) {
  const client = useQueryClient();
  const act = useRowAction(drId, props.rowAction);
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
    // A stray click outside must not throw away a long text.
    <Dialog open modalType={props.fields.some((f) => f.type === 'long') ? 'alert' : 'modal'} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(820px, 95vw)', maxWidth: 'min(820px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{row ? `Edit ${props.name(row)}` : `New ${props.noun}`}</ThemedDialogTitle>
          <DialogContent className="form-grid">
            {act.isError && <MessageBar intent="error" layout="multiline" className="full"><MessageBarBody>{getErrorMessage(act.error)}</MessageBarBody></MessageBar>}
            {act.isSuccess && <MessageBar intent="success" layout="multiline" className="full"><MessageBarBody>{act.data}</MessageBarBody></MessageBar>}
            {save.isError && <MessageBar intent="error" layout="multiline" className="full"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            {props.fields.map((f) => {
              const text = f.picked ? f.picked(form) : String(form[f.key] ?? '');
              const choices = typeof f.choices === 'function' ? f.choices(form) : f.choices ?? [];
              if (f.type === 'check') return <Checkbox key={f.key} className="full" label={f.label} checked={Boolean(form[f.key])} onChange={(_, d) => set(f.key, Boolean(d.checked))} />;
              const longText = (
                <Textarea value={text} rows={f.rows ?? 6} maxLength={f.max} resize="vertical" onChange={(_, d) => set(f.key, d.value)} />
              );
              if (f.collapsible) return (
                <Accordion key={f.key} className="full" collapsible defaultOpenItems={f.key}>
                  <AccordionItem value={f.key}>
                    <AccordionHeader><Label required={f.required}>{f.label}</Label></AccordionHeader>
                    <AccordionPanel>
                      <Field hint={f.hint} required={f.required}>{cloneElement(longText, { 'aria-label': f.label })}</Field>
                    </AccordionPanel>
                  </AccordionItem>
                </Accordion>
              );
              return (
                <Fragment key={f.key}>
                <Field label={f.label} required={f.required} hint={f.hint} className={f.type === 'long' ? 'full' : undefined}>
                  {f.type === 'choice' ? (
                    <Dropdown value={choices.find((c) => c.value === text)?.label ?? ''} selectedOptions={[text]}
                      disabled={f.needs !== undefined && !form[f.needs]}
                      onOptionSelect={(_, d) => f.pick ? setForm((now) => ({ ...now, ...f.pick!(d.optionValue ?? '') })) : set(f.key, !d.optionValue ? (f.numeric ? null : '') : f.numeric ? Number(d.optionValue) : d.optionValue)}>
                      <Option key="none" value="" text="None">None</Option>
                      {choices.map((c) => <Option key={c.value} value={c.value} text={c.label}>{c.label}</Option>)}
                    </Dropdown>
                  ) : f.type === 'long' ? longText : (
                    <Input type={f.type === 'date' ? 'date' : 'text'} value={text} maxLength={f.max} onChange={(_, d) => set(f.key, f.type === 'date' ? d.value || null : d.value)} />
                  )}
                </Field>
                {f.after && <div className="full">{f.after({ drId, row, form, set })}</div>}
                </Fragment>
              );
            })}
          </DialogContent>
          <DialogActions>
            {/* What is sent is what is saved, so it waits until there is nothing unsaved. */}
            {props.rowAction && row && (
              <Button icon={props.rowAction.icon} disabled={act.isPending || props.fields.some((f) => String(form[f.key] ?? '') !== String(row[f.key] ?? ''))}
                onClick={() => act.mutate(row)}>{props.rowAction.label}</Button>
            )}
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
  const [viewing, setViewing] = useState<Row | null>(null);
  const remove = useMutation({
    mutationFn: async (id: number) => { await apiClient.delete(`/disaster-responses/${drId}/${props.path}/${id}`); },
    onSuccess: () => client.invalidateQueries({ queryKey: ['staffing', drId] }),
  });
  const act = useRowAction(drId, props.rowAction);
  const columns: ColumnDef<Row>[] = [
    ...(canEditEquipment || props.view ? [{
      id: 'actions', size: 56 + (!canEditEquipment ? 0 : (props.canDelete ? 40 : 0) + (props.rowAction ? 40 : 0) + (props.view ? 40 : 0)), header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => (
        <span style={{ display: 'inline-flex' }}>
          {props.view && <Button appearance="subtle" aria-label={`Open ${props.name(row.original)}`} icon={<OpenRegular />} onClick={() => setViewing(row.original)} />}
          {canEditEquipment && props.rowAction && <Button appearance="subtle" aria-label={`${props.rowAction.label} ${props.name(row.original)}`} icon={props.rowAction.icon} disabled={act.isPending} onClick={() => act.mutate(row.original)} />}
          {canEditEquipment && !props.locked && <Button appearance="subtle" aria-label={`Edit ${props.name(row.original)}`} icon={<EditRegular />} onClick={() => setEditing({ row: row.original })} />}
          {canEditEquipment && props.canDelete && <Button appearance="subtle" aria-label={`Delete ${props.name(row.original)}`} icon={<DeleteRegular />}
            onClick={() => { if (window.confirm(`Delete ${props.name(row.original)}?`)) remove.mutate(row.original.id); }} />}
        </span>
      ),
    } satisfies ColumnDef<Row>] : []),
    ...props.columns,
  ];
  return (
    <>
      {canEditEquipment && props.locked && <MessageBar intent="info" layout="multiline"><MessageBarBody>{props.locked}</MessageBarBody></MessageBar>}
      {canEditEquipment && !props.locked && <div style={{ marginBottom: 8 }}><Button appearance="primary" icon={<AddRegular />} onClick={() => setEditing({ row: null })}>{`New ${props.noun}`}</Button></div>}
      {act.isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(act.error)}</MessageBarBody></MessageBar>}
      {act.isSuccess && <MessageBar intent="success" layout="multiline"><MessageBarBody>{act.data}</MessageBarBody></MessageBar>}
      {remove.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(remove.error)}</MessageBarBody></MessageBar>}
      {rows.isLoading && <Spinner label={`Loading ${props.title.toLowerCase()}...`} />}
      {rows.isError && <MessageBar intent="error"><MessageBarBody>{`Couldn't load ${props.title.toLowerCase()}. Is the API running?`}</MessageBarBody></MessageBar>}
      {rows.data && (
        <DataTable updatedAt={rows.dataUpdatedAt} isRefreshing={rows.isFetching} data={rows.data} columns={columns} getRowId={(r) => String(r.id)}
          initialSorting={[]} gridId={props.path} fitToColumnSizes exportFileName={`${props.path}.csv`} />
      )}
      {viewing && props.view?.({
        drId, row: viewing, onClose: () => setViewing(null),
        onEdit: canEditEquipment && !props.locked ? () => { setEditing({ row: viewing }); setViewing(null); } : undefined,
      })}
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
      {dr && props.above?.(dr.id)}
      {dr && <Records key={dr.id} drId={dr.id} props={props} />}
    </div>
  );
}
