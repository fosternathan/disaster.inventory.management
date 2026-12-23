import { useMemo, useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner, Tooltip,
} from '@fluentui/react-components';
import { AddRegular, ArchiveRegular, ArrowRedoRegular, BoxRegular, EditRegular, ArrowUndoRegular, LockClosedRegular, PrintRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { ItemStatusPill } from '../../components/Pills';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import { ITEM_STATUS_LABELS } from '../../api/labels';
import type { InventoryItem, ItemStatus, UpsertInventoryItem } from '../../api/types';
import { InventoryItemDialog } from './InventoryItemDialog';
import { LabelPrintDialog } from './LabelPrintDialog';
import { useAllDrsInventory, useInventory, useLocations, useMoveInventoryItem, useSaveInventoryItem, useSetInventoryItemActive } from './equipment.api';
import { useRequiredDr } from './NoCurrentDr';
import { useDrAccess } from '../disaster-responses/disasterResponses.api';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';

const STATUSES = Object.keys(ITEM_STATUS_LABELS) as ItemStatus[];

function toForm(i: InventoryItem): UpsertInventoryItem {
  return {
    itemNumber: i.itemNumber, itemTypeId: i.itemTypeId, assetNumber: i.assetNumber, serialNumber: i.serialNumber, description: i.description,
    manufacturer: i.manufacturer, modelNumber: i.modelNumber, parentCaseId: i.parentCaseId, locationId: i.locationId, vendorId: i.vendorId,
    purchasePrice: i.purchasePrice, receivedVia: i.receivedVia, accessories: i.accessories ?? '', rowVersion: i.rowVersion,
  };
}

export function InventoryPage() {
  const { dr, notice } = useRequiredDr();
  const { canEditEquipment: roleCanEdit } = useAuth();
  // A DR user may also be limited on this DR: without the Inventory permission they can view but not change.
  const currentDr = useCurrentDr();
  const all = currentDr?.allSelected ?? false;
  const access = useDrAccess(dr?.id);
  const canEditEquipment = roleCanEdit && access.data?.inventory !== false && !all;
  const drId = dr?.id ?? 0;
  const [status, setStatus] = useState<ItemStatus | ''>('');
  const [search, setSearch] = useState('');
  const [showRetired, setShowRetired] = useState(false);
  const filter = useMemo(() => ({ status: status || undefined, q: search.trim() || undefined, includeInactive: showRetired || undefined }), [status, search, showRetired]);
  // All DRs (Admin and Logistics Fulfillment): every DR's items in one read-only list; choose a DR in the header to change them.
  const one = useInventory(all ? undefined : dr?.id, filter);
  const everyDr = useAllDrsInventory(all, filter);
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = all ? everyDr : one;
  const locations = useLocations(dr?.id);
  const save = useSaveInventoryItem(drId);
  const move = useMoveInventoryItem(drId);
  const setActive = useSetInventoryItemActive(drId);
  const [editing, setEditing] = useState<{ id?: number; form?: UpsertInventoryItem } | null>(null);
  const [moving, setMoving] = useState<InventoryItem | null>(null);
  const [moveTo, setMoveTo] = useState<number | null>(null);

  // Ticked items are kept while the search changes, so labels can be gathered from several searches. Changing DR starts over.
  const scope = all ? 'all' : String(drId);
  const [ticked, setTicked] = useState<{ scope: string; items: Map<string, InventoryItem> }>({ scope, items: new Map() });
  const picked = ticked.scope === scope ? ticked.items : new Map<string, InventoryItem>();
  const tick = (rows: InventoryItem[], on: boolean) => {
    const next = new Map(picked);
    for (const row of rows) if (on) next.set(String(row.id), row); else next.delete(String(row.id));
    setTicked({ scope, items: next });
  };
  const [printing, setPrinting] = useState(false);
  // The latest copy of each ticked item when it is in the list, in item number order.
  const labels = [...picked.values()].map((p) => data?.find((i) => i.id === p.id) ?? p).sort((a, b) => a.itemNumber.localeCompare(b.itemNumber, undefined, { numeric: true }));

  const drNumberOf = (id: number) => currentDr?.options.find((o) => o.id === id)?.drNumber ?? '';
  const columns: ColumnDef<InventoryItem>[] = [
    ...(all ? [{ id: 'dr', accessorFn: (i: InventoryItem) => drNumberOf(i.disasterResponseId), header: 'DR' } satisfies ColumnDef<InventoryItem>] : []),
    { id: 'itemNumber', accessorFn: (i) => i.itemNumber, header: 'Item number' },
    { id: 'type', accessorFn: (i) => i.itemTypeName, header: 'Type' },
    { id: 'description', accessorFn: (i) => i.description, header: 'Description' },
    { id: 'serial', accessorFn: (i) => i.serialNumber, header: 'Serial' },
    { id: 'asset', accessorFn: (i) => i.assetNumber, header: 'Asset' },
    { id: 'status', accessorFn: (i) => ITEM_STATUS_LABELS[i.status], header: 'Status', cell: ({ row }) => <span style={{ display: 'inline-flex', gap: 6 }}><ItemStatusPill status={row.original.status} />{!row.original.isActive && <span>(retired)</span>}</span> },
    { id: 'location', accessorFn: (i) => i.locationName ?? '', header: 'Location' },
    { id: 'case', accessorFn: (i) => i.parentCaseNumber ?? (i.isCase ? `holds ${i.childCount}` : ''), header: 'In case' },
    { id: 'vendor', accessorFn: (i) => i.vendorName ?? '', header: 'Vendor' },
    { id: 'accessories', accessorFn: (i) => i.accessories ?? '', header: 'Accessories' },
    ...(canEditEquipment
      ? [{
          id: 'actions', size: 136, header: '', enableSorting: false, enableColumnFilter: false,
          cell: ({ row }) => {
            const i = row.original;
            return (
              <div style={{ display: 'flex', gap: 4 }}>
                {i.canModify !== false && (
                  <Tooltip content={`Edit ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<EditRegular />} onClick={() => { save.reset(); setEditing({ id: i.id, form: toForm(i) }); }} /></Tooltip>
                )}
                {i.status === 'InStock' && !i.parentCaseId && (
                  <Tooltip content={`Move ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<ArrowRedoRegular />} onClick={() => { move.reset(); setMoveTo(null); setMoving(i); }} /></Tooltip>
                )}
                {i.canModify !== false ? (
                  <Tooltip content={i.isActive ? `Retire ${i.itemNumber}` : `Bring back ${i.itemNumber}`} relationship="label">
                    <Button appearance="subtle" icon={i.isActive ? <ArchiveRegular /> : <ArrowUndoRegular />} disabled={setActive.isPending} onClick={() => setActive.mutate({ id: i.id, active: !i.isActive })} />
                  </Tooltip>
                ) : (
                  <Tooltip content="This item is in a warehouse: only Logistics Fulfillment staff, Full Access or an Admin can edit or retire it." relationship="label">
                    <span aria-label={`${i.itemNumber} is in a warehouse`} style={{ display: 'inline-flex', alignItems: 'center', padding: '0 8px' }}><LockClosedRegular /></span>
                  </Tooltip>
                )}
              </div>
            );
          },
        } satisfies ColumnDef<InventoryItem>]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Inventory"
        icon={<BoxRegular />}
        actions={canEditEquipment && dr && <Button appearance="primary" icon={<AddRegular />} onClick={() => { save.reset(); setEditing({}); }}>New item</Button>}
      />
      {notice}
      {all && <MessageBar intent="info"><MessageBarBody>Showing every Disaster Response. Choose a DR in the header to add or change items.</MessageBarBody></MessageBar>}
      {setActive.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(setActive.error)}</MessageBarBody></MessageBar>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', margin: '0 0 16px' }}>
        <Field label="Search" style={{ minWidth: 220 }}><Input value={search} placeholder="Item, serial, asset or description" onChange={(_, d) => setSearch(d.value)} /></Field>
        <Field label="Status" style={{ minWidth: 180 }}>
          <Dropdown value={status ? ITEM_STATUS_LABELS[status] : 'All'} selectedOptions={[status]} onOptionSelect={(_, d) => setStatus((d.optionValue ?? '') as ItemStatus | '')}>
            <Option value="">All</Option>
            {STATUSES.map((s) => <Option key={s} value={s}>{ITEM_STATUS_LABELS[s]}</Option>)}
          </Dropdown>
        </Field>
        <Button appearance={showRetired ? 'primary' : 'secondary'} onClick={() => setShowRetired((v) => !v)}>{showRetired ? 'Hide retired' : 'Show retired'}</Button>
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Button icon={<PrintRegular />} disabled={labels.length === 0} onClick={() => setPrinting(true)}>Print labels</Button>
        <span>{labels.length === 0 ? 'Tick items to print their barcode labels.' : `${labels.length} ticked`}</span>
        {labels.length > 0 && <Button appearance="subtle" onClick={() => setTicked({ scope, items: new Map() })}>Clear</Button>}
      </div>
      {isLoading && <Spinner label="Loading inventory..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load the inventory. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(i) => String(i.id)} initialSorting={[{ id: 'itemNumber', desc: false }]} gridId="inventory" fitToColumnSizes exportFileName="inventory.csv"
        selection={{ isSelected: (id) => picked.has(id), set: tick, label: (i) => i.itemNumber }} />}
      {printing && <LabelPrintDialog items={labels} onClose={() => setPrinting(false)} />}

      {editing && dr && (
        <InventoryItemDialog
          key={editing.id ?? 'new'}
          drId={dr.id}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          itemId={editing.id}
          initialValue={editing.form}
          isSubmitting={save.isPending}
          errorMessage={save.isError ? getErrorMessage(save.error) : null}
          onSubmit={(dto) => save.mutate({ id: editing.id, dto }, { onSuccess: () => setEditing(null) })}
        />
      )}

      <Dialog open={!!moving} onOpenChange={(_, d) => !d.open && setMoving(null)}>
        <DialogSurface style={{ maxWidth: 'min(480px, 95vw)' }}>
          <DialogBody>
            <ThemedDialogTitle>Move {moving?.itemNumber}</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {move.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(move.error)}</MessageBarBody></MessageBar>}
              {moving?.isCase && moving.childCount > 0 && <span>The {moving.childCount} item(s) in this case move with it.</span>}
              <Field label="New location" required>
                <Dropdown
                  value={(locations.data ?? []).find((l) => l.id === moveTo)?.name ?? ''}
                  selectedOptions={moveTo ? [String(moveTo)] : []}
                  onOptionSelect={(_, d) => setMoveTo(d.optionValue ? Number(d.optionValue) : null)}
                >
                  {(locations.data ?? []).filter((l) => !l.isLogisticsCenter && !l.dateClosed && l.id !== moving?.locationId).map((l) => (
                    <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name}</Option>
                  ))}
                </Dropdown>
              </Field>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setMoving(null)}>Cancel</Button>
              <Button appearance="primary" disabled={!moveTo || move.isPending} onClick={() => moving && moveTo && move.mutate({ id: moving.id, locationId: moveTo }, { onSuccess: () => setMoving(null) })}>Move</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
