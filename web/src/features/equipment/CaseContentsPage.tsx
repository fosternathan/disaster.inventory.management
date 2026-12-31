import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Input, Field, MessageBar, MessageBarBody, Spinner, Tooltip } from '@fluentui/react-components';
import { BoxMultipleRegular, EditRegular, PlugConnectedRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { ItemType } from '../../api/types';
import { useItemTypes, useSetItemTypeCases, useSetItemTypeSize } from './equipment.api';
import { fitsSize, sizeText } from './caseSize';
import { DefaultAccessoriesDialog } from './DefaultAccessoriesDialog';

/** The cardboard box takes anything, so it is never something to choose. */
const BOX = 'CASE-BOX';

function ShipsInDialog({ type, cases, onClose }: { type: ItemType; cases: ItemType[]; onClose: () => void }) {
  const save = useSetItemTypeCases();
  const saveSize = useSetItemTypeSize();
  const [size, setSize] = useState(() => [type.lengthInches, type.widthInches, type.heightInches].map((v) => (v ? String(v) : '')));
  const [holds, setHolds] = useState(type.capacity ? String(type.capacity) : '');
  const capacity = holds.trim() ? Number(holds) : null;
  const holdsProblem = capacity !== null && !(Number.isInteger(capacity) && capacity >= 1 && capacity <= 500) ? 'A whole number from 1 to 500.' : '';
  const measured = size.map((v) => (v.trim() ? Number(v) : null));
  const sizeProblem = measured.some((v) => v === null) && measured.some((v) => v !== null) ? 'Give all three measurements, or none.'
    : measured.some((v) => v !== null && !(v > 0 && v <= 500)) ? 'A measurement is more than 0 and at most 500 inches.' : '';
  const thing = { lengthInches: measured[0], widthInches: measured[1], heightInches: measured[2] };
  const bigEnough = cases.filter((c) => c.id !== type.id && fitsSize(thing, c));
  const failed = save.error ?? saveSize.error;
  const submit = async () => {
    try {
      await saveSize.mutateAsync({ id: type.id, ...thing, capacity: type.isCase ? capacity : null });
      await save.mutateAsync({ id: type.id, caseTypeIds: chosen });
      onClose();
    } catch {
      // The mutations hold their messages.
    }
  };
  const [chosen, setChosen] = useState<number[]>(type.validCaseTypeIds);
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const shown = cases.filter((c) => !term || `${c.name} ${c.description}`.toLowerCase().includes(term));
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(880px, 95vw)', maxWidth: 'min(880px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`${type.name}: size and cases`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {failed && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(failed)}</MessageBarBody></MessageBar>}
            <span>{type.description}. With none ticked it fits any case. It always fits a cardboard box.</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              {['Length', 'Width', 'Height'].map((name, i) => (
                <Field key={name} label={`${name} (inches)`}>
                  <Input type="number" min={0} step="0.25" style={{ minWidth: 0 }} input={{ style: { minWidth: 0, width: '100%' } }} value={size[i]} onChange={(_, d) => setSize((s) => s.map((v, at) => (at === i ? d.value : v)))} />
                </Field>
              ))}
            </div>
            <span>{type.isCase ? 'For a case, the space inside it.' : 'The size of the item.'}{sizeProblem && ` ${sizeProblem}`}</span>
            {type.isCase && (
              <Field label="How many items it holds" validationMessage={holdsProblem || undefined}>
                <Input type="number" min={1} value={holds} onChange={(_, d) => setHolds(d.value)} />
              </Field>
            )}
            {bigEnough.length > 0 && (
              <div><Button onClick={() => setChosen(bigEnough.map((c) => c.id))}>{`Tick the ${bigEnough.length} big enough`}</Button></div>
            )}
            <Field label="Find a case type"><Input value={search} onChange={(_, d) => setSearch(d.value)} /></Field>
            <div role="group" aria-label="Case types" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(250px, 100%), 1fr))', flexShrink: 0 }}>
              {shown.filter((c) => c.id !== type.id).map((c) => (
                <Checkbox key={c.id} label={`${c.name} – ${c.description}${fitsSize(thing, c) === true ? ' (big enough)' : fitsSize(thing, c) === false ? ' (too small)' : ''}`} checked={chosen.includes(c.id)}
                  onChange={(_, d) => setChosen((list) => (d.checked ? [...list, c.id] : list.filter((x) => x !== c.id)))} />
              ))}
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!!sizeProblem || !!holdsProblem || save.isPending || saveSize.isPending} onClick={() => void submit()}>Save</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function CaseContentsPage() {
  const { data, isLoading, isError, error, dataUpdatedAt, isFetching } = useItemTypes();
  const [editing, setEditing] = useState<ItemType | null>(null);
  const [accessoriesOf, setAccessoriesOf] = useState<ItemType | null>(null);
  const types = data ?? [];
  const cases = types.filter((t) => t.isCase && t.isActive && t.name !== BOX).sort((a, b) => a.name.localeCompare(b.name));
  const shipsIn = (t: ItemType) => (t.validCaseTypeIds.length === 0 ? 'Any case' : cases.filter((c) => t.validCaseTypeIds.includes(c.id)).map((c) => c.name).join(', '));
  const columns: ColumnDef<ItemType>[] = [
    { id: 'name', accessorFn: (t) => t.name, header: 'Item type' },
    { id: 'description', accessorFn: (t) => t.description, header: 'Description' },
    { id: 'size', accessorFn: sizeText, header: 'Size' },
    { id: 'holds', accessorFn: (t) => t.capacity ?? '', header: 'Holds' },
    { id: 'shipsIn', accessorFn: shipsIn, header: 'Ships in' },
    { id: 'fits', accessorFn: (t) => cases.filter((c) => c.id !== t.id && fitsSize(t, c)).map((c) => c.name).join(', '), header: 'Big enough' },
    { id: 'accessories', accessorFn: (t) => t.defaultAccessories ?? '', header: 'Default accessories' },
    {
      id: 'actions', size: 104, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => (
        <div style={{ display: 'flex', gap: 4 }}>
          <Button appearance="subtle" aria-label={`Edit the size and cases for ${row.original.name}`} icon={<EditRegular />} onClick={() => setEditing(row.original)} />
          <Tooltip content={`Default accessories for ${row.original.name}`} relationship="label"><Button appearance="subtle" icon={<PlugConnectedRegular />} onClick={() => setAccessoriesOf(row.original)} /></Tooltip>
        </div>
      ),
    },
  ];
  return (
    <div>
      <PageHeader title="Case Contents" icon={<BoxMultipleRegular />} />
      <p>These are the packing rules for each kind of item: which case types it may go in, and sizes to suggest what fits. The plug button sets the accessories a new item of that kind starts with. To put a particular item in a particular case, or take it out, open the case from Inventory. A cardboard box (CASE-BOX) takes anything.</p>
      {isLoading && <Spinner label="Loading item types..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(error)}</MessageBarBody></MessageBar>}
      {data && (
        <DataTable columns={columns} data={types.filter((t) => t.isActive)} getRowId={(t) => String(t.id)} initialSorting={[{ id: 'name', desc: false }]}
          gridId="case-contents" fitToColumnSizes exportFileName="case-contents.csv" updatedAt={dataUpdatedAt} isRefreshing={isFetching} />
      )}
      {editing && <ShipsInDialog key={editing.id} type={editing} cases={cases} onClose={() => setEditing(null)} />}
      {accessoriesOf && <DefaultAccessoriesDialog key={accessoriesOf.id} type={accessoriesOf} onClose={() => setAccessoriesOf(null)} />}
    </div>
  );
}
