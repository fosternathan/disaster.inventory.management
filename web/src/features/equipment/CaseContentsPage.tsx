import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Input, Field, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { BoxMultipleRegular, EditRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { ItemType } from '../../api/types';
import { useItemTypes, useSetItemTypeCases } from './equipment.api';

/** The cardboard box takes anything, so it is never something to choose. */
const BOX = 'CASE-BOX';

function ShipsInDialog({ type, cases, onClose }: { type: ItemType; cases: ItemType[]; onClose: () => void }) {
  const save = useSetItemTypeCases();
  const [chosen, setChosen] = useState<number[]>(type.validCaseTypeIds);
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const shown = cases.filter((c) => !term || `${c.name} ${c.description}`.toLowerCase().includes(term));
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(560px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Cases ${type.name} ships in`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            <span>{type.description}. With none ticked it fits any case. It always fits a cardboard box.</span>
            <Field label="Find a case type"><Input value={search} onChange={(_, d) => setSearch(d.value)} /></Field>
            <div role="group" aria-label="Case types" style={{ display: 'flex', flexDirection: 'column' }}>
              {shown.map((c) => (
                <Checkbox key={c.id} label={`${c.name} – ${c.description}`} checked={chosen.includes(c.id)}
                  onChange={(_, d) => setChosen((list) => (d.checked ? [...list, c.id] : list.filter((x) => x !== c.id)))} />
              ))}
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={save.isPending} onClick={() => save.mutate({ id: type.id, caseTypeIds: chosen }, { onSuccess: onClose })}>Save</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function CaseContentsPage() {
  const { data, isLoading, isError, error, dataUpdatedAt, isFetching } = useItemTypes();
  const [editing, setEditing] = useState<ItemType | null>(null);
  const types = data ?? [];
  const cases = types.filter((t) => t.isCase && t.isActive && t.name !== BOX).sort((a, b) => a.name.localeCompare(b.name));
  const shipsIn = (t: ItemType) => (t.validCaseTypeIds.length === 0 ? 'Any case' : cases.filter((c) => t.validCaseTypeIds.includes(c.id)).map((c) => c.name).join(', '));
  const columns: ColumnDef<ItemType>[] = [
    { id: 'name', accessorFn: (t) => t.name, header: 'Item type' },
    { id: 'description', accessorFn: (t) => t.description, header: 'Description' },
    { id: 'shipsIn', accessorFn: shipsIn, header: 'Ships in' },
    {
      id: 'actions', size: 64, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => <Button appearance="subtle" aria-label={`Edit the cases for ${row.original.name}`} icon={<EditRegular />} onClick={() => setEditing(row.original)} />,
    },
  ];
  return (
    <div>
      <PageHeader title="Case Contents" icon={<BoxMultipleRegular />} />
      <p>Which cases each kind of item can be packed in. A cardboard box (CASE-BOX) takes anything. Filter the Ships in column to see what one case type holds.</p>
      {isLoading && <Spinner label="Loading item types..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(error)}</MessageBarBody></MessageBar>}
      {data && (
        <DataTable columns={columns} data={types.filter((t) => !t.isCase && t.isActive)} getRowId={(t) => String(t.id)} initialSorting={[{ id: 'name', desc: false }]}
          gridId="case-contents" exportFileName="case-contents.csv" updatedAt={dataUpdatedAt} isRefreshing={isFetching} />
      )}
      {editing && <ShipsInDialog key={editing.id} type={editing} cases={cases} onClose={() => setEditing(null)} />}
    </div>
  );
}
