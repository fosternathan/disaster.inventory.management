import { useMemo, useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner, Tooltip,
} from '@fluentui/react-components';
import { AddRegular, ArchiveRegular, ArrowRedoRegular, BoxRegular, ChevronDownRegular, ChevronRightRegular, EditRegular, ArrowUndoRegular, HistoryRegular, LockClosedRegular, OpenRegular, PrintRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { ItemStatusPill } from '../../components/Pills';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { ConfirmationsNotice } from '../missing/ConfirmationsNotice';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import { ITEM_STATUS_LABELS } from '../../api/labels';
import type { InventoryItem, ItemStatus, UpsertInventoryItem } from '../../api/types';
import { InventoryItemDialog } from './InventoryItemDialog';
import { ItemHistoryDialog } from './ItemHistoryDialog';
import { LabelPrintDialog } from './LabelPrintDialog';
import { useAllDrsInventory, useInventory, useLocations, useMoveInventoryItem, useSaveInventoryItem, useSetInventoryItemActive } from './equipment.api';
import { useRequiredDr } from './NoCurrentDr';
import { CountActions } from './CountActions';
import { ConditionLegend, useConditionRow } from './condition';
import { conditionText } from './conditionOf';
import { useCaseOptions } from '../cases/caseOptions.api';
import { sizeText, type Sized } from './caseSize';
import { useDrAccess } from '../disaster-responses/disasterResponses.api';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { ScanField } from '../../components/ScanField';
import type { CaseDetail } from '../../api/types';
import { CaseDialog } from '../cases/CaseDialog';
import { fetchCase, lookupCase } from '../cases/cases.api';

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
  const { canEditEquipment: roleCanEdit, user } = useAuth();
  // A DR user may also be limited on this DR: without the Inventory permission they can view but not change.
  const currentDr = useCurrentDr();
  const all = currentDr?.allSelected ?? false;
  const access = useDrAccess(dr?.id);
  // In the All DRs view a row is changed in its own DR, and a new item asks which DR it is for. The API checks each there.
  const canChange = roleCanEdit && (all || access.data?.inventory !== false);
  // Marking a case sealed is part of shipping, so it goes by that permission.
  const canSeal = roleCanEdit && (all || access.data?.shipping !== false);
  const drId = dr?.id ?? 0;
  // Admin, Logistics Fulfillment and DR users may read an item's history.
  const canSeeHistory = !!currentDr?.canViewAll || user?.role === 'DrUser';
  const [historyOf, setHistoryOf] = useState<InventoryItem | null>(null);
  const [status, setStatus] = useState<ItemStatus | ''>('');
  const [search, setSearch] = useState('');
  const [showRetired, setShowRetired] = useState(false);
  const filter = useMemo(() => ({ status: status || undefined, q: search.trim() || undefined, includeInactive: showRetired || undefined }), [status, search, showRetired]);
  // All DRs (Admin and Logistics Fulfillment): every DR's items in one list.
  const one = useInventory(all ? undefined : dr?.id, filter);
  const everyDr = useAllDrsInventory(all, filter);
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = all ? everyDr : one;
  const [editing, setEditing] = useState<{ drId: number; id?: number; form?: UpsertInventoryItem; size?: Sized; newCase?: boolean } | null>(null);
  const [moving, setMoving] = useState<InventoryItem | null>(null);
  const locations = useLocations(moving?.disasterResponseId ?? dr?.id);
  const save = useSaveInventoryItem(editing?.drId ?? drId);
  const move = useMoveInventoryItem(moving?.disasterResponseId ?? drId);
  const setActive = useSetInventoryItemActive();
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

  // Items in a case sit under it. One whose case is filtered out of the list stays at the top, with "In case" saying where it is.
  const tree = useMemo(() => {
    const listed = new Set((data ?? []).map((i) => i.id));
    const inside = new Map<number, InventoryItem[]>();
    for (const i of data ?? []) if (i.parentCaseId && listed.has(i.parentCaseId)) inside.set(i.parentCaseId, [...(inside.get(i.parentCaseId) ?? []), i]);
    return { top: (data ?? []).filter((i) => !i.parentCaseId || !listed.has(i.parentCaseId)), inside };
  }, [data]);

  // Looking in a case and opening it. A case is read in its own DR; a scanned one in the current DR, or on the center's shelf.
  const [opened, setOpened] = useState<{ drId: number; box: CaseDetail } | null>(null);
  const [caseMessage, setCaseMessage] = useState<string | null>(null);
  const showCase = async (caseDrId: number, find: () => Promise<CaseDetail | null>, notFound: string) => {
    setCaseMessage(null);
    try {
      const box = await find();
      if (box) setOpened({ drId: caseDrId, box }); else setCaseMessage(notFound);
    } catch (e) {
      setCaseMessage(getErrorMessage(e));
    }
  };

  const rowClassName = useConditionRow();
  const { useSeals } = useCaseOptions();
  const drNumberOf = (id: number) => currentDr?.options.find((o) => o.id === id)?.drNumber ?? '';
  const columns: ColumnDef<InventoryItem>[] = [
    ...(all ? [{ id: 'dr', accessorFn: (i: InventoryItem) => (i.inWarehouse ? 'Warehouse' : drNumberOf(i.disasterResponseId)), header: 'DR' } satisfies ColumnDef<InventoryItem>] : []),
    {
      id: 'itemNumber', accessorFn: (i) => i.itemNumber, header: 'Item number',
      cell: ({ row }) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, paddingLeft: row.depth * 24 }}>
          {row.getCanExpand() && (
            <Button appearance="subtle" size="small" aria-expanded={row.getIsExpanded()} icon={row.getIsExpanded() ? <ChevronDownRegular /> : <ChevronRightRegular />}
              aria-label={`${row.getIsExpanded() ? 'Hide' : 'Show'} the items in ${row.original.itemNumber}`} onClick={row.getToggleExpandedHandler()} />
          )}
          {row.original.itemNumber}
        </span>
      ),
    },
    { id: 'type', accessorFn: (i) => i.itemTypeName, header: 'Type' },
    { id: 'description', accessorFn: (i) => i.description, header: 'Description' },
    { id: 'serial', accessorFn: (i) => i.serialNumber, header: 'Serial' },
    { id: 'asset', accessorFn: (i) => i.assetNumber, header: 'Asset' },
    { id: 'status', accessorFn: (i) => ITEM_STATUS_LABELS[i.status], header: 'Status', cell: ({ row }) => <span style={{ display: 'inline-flex', gap: 6 }}><ItemStatusPill status={row.original.status} />{!row.original.isActive && <span>(retired)</span>}</span> },
    { id: 'condition', accessorFn: (i) => conditionText(i, useSeals), header: 'Condition' },
    { id: 'location', accessorFn: (i) => i.locationName ?? '', header: 'Location' },
    { id: 'case', accessorFn: (i) => i.parentCaseNumber ?? (i.isCase ? `holds ${i.childCount}` : ''), header: 'In case' },
    { id: 'size', accessorFn: sizeText, header: 'Dimensions' },
    { id: 'vendor', accessorFn: (i) => i.vendorName ?? '', header: 'Vendor' },
    { id: 'accessories', accessorFn: (i) => i.accessories ?? '', header: 'Accessories' },
    ...(canChange || canSeeHistory || data?.some((i) => i.isCase)
      ? [{
          id: 'actions', size: 212, header: '', enableSorting: false, enableColumnFilter: false,
          cell: ({ row }) => {
            const i = row.original;
            return (
              <div style={{ display: 'flex', gap: 4 }}>
                {i.isCase && (
                  <Tooltip content={`Open case ${i.itemNumber}`} relationship="label">
                    <Button appearance="subtle" icon={<OpenRegular />} onClick={() => void showCase(i.disasterResponseId, () => fetchCase(i.disasterResponseId, i.id), `${i.itemNumber} could not be opened.`)} />
                  </Tooltip>
                )}
                {canSeeHistory && (
                  <Tooltip content={`History of ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<HistoryRegular />} onClick={() => setHistoryOf(i)} /></Tooltip>
                )}
                {canChange && i.canModify !== false && i.canRetire !== false && (
                  <Tooltip content={`Edit ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<EditRegular />} onClick={() => { save.reset(); setEditing({ drId: i.disasterResponseId, id: i.id, form: toForm(i), size: i }); }} /></Tooltip>
                )}
                {canChange && i.status === 'InStock' && !i.parentCaseId && (
                  <Tooltip content={`Move ${i.itemNumber}`} relationship="label"><Button appearance="subtle" icon={<ArrowRedoRegular />} onClick={() => { move.reset(); setMoveTo(null); setMoving(i); }} /></Tooltip>
                )}
                {!canChange ? null : i.canModify !== false && i.canRetire !== false ? (
                  <Tooltip content={i.isActive ? `Retire ${i.itemNumber}` : `Bring back ${i.itemNumber}`} relationship="label">
                    <Button appearance="subtle" icon={i.isActive ? <ArchiveRegular /> : <ArrowUndoRegular />} disabled={setActive.isPending} onClick={() => setActive.mutate({ drId: i.disasterResponseId, id: i.id, active: !i.isActive })} />
                  </Tooltip>
                ) : (
                  <Tooltip content={i.canModify === false
                    ? 'This item is in a warehouse: only Logistics Fulfillment staff, Full Access or an Admin can edit or retire it.'
                    : 'National equipment: only Logistics Fulfillment staff, Full Access or an Admin can edit or retire it.'} relationship="label">
                    <span aria-label={i.canModify === false ? `${i.itemNumber} is in a warehouse` : `${i.itemNumber} is national equipment`} style={{ display: 'inline-flex', alignItems: 'center', padding: '0 8px' }}><LockClosedRegular /></span>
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
        actions={dr && (
          <>
            <CountActions drId={dr.id} canStart={!all} />
            {canChange && <Button appearance="primary" icon={<AddRegular />} onClick={() => { save.reset(); setEditing({ drId: dr.id }); }}>New item</Button>}
            {canChange && <Button icon={<AddRegular />} onClick={() => { save.reset(); setEditing({ drId: dr.id, newCase: true }); }}>New case</Button>}
          </>
        )}
      />
      {notice}
      <ConfirmationsNotice />
      {all && <MessageBar intent="info"><MessageBarBody>Showing every Disaster Response.</MessageBarBody></MessageBar>}
      {setActive.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(setActive.error)}</MessageBarBody></MessageBar>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', margin: '0 0 16px' }}>
        <Field label="Search" style={{ minWidth: 220 }}><Input value={search} placeholder="Item, serial, asset or description" onChange={(_, d) => setSearch(d.value)} /></Field>
        <Field label="Status" style={{ minWidth: 180 }}>
          <Dropdown value={status ? ITEM_STATUS_LABELS[status] : 'All'} selectedOptions={[status]} onOptionSelect={(_, d) => setStatus((d.optionValue ?? '') as ItemStatus | '')}>
            <Option value="">All</Option>
            {STATUSES.map((s) => <Option key={s} value={s}>{ITEM_STATUS_LABELS[s]}</Option>)}
          </Dropdown>
        </Field>
        {dr && (
          <div style={{ minWidth: 220 }}>
            <ScanField label="Scan a case to open" onScan={(n) => void showCase(dr.id, () => lookupCase(dr.id, n), `No case has the number ${n}.`)} />
          </div>
        )}
        <Button appearance={showRetired ? 'primary' : 'secondary'} onClick={() => setShowRetired((v) => !v)}>{showRetired ? 'Hide retired' : 'Show retired'}</Button>
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Button icon={<PrintRegular />} disabled={labels.length === 0} onClick={() => setPrinting(true)}>Print labels</Button>
        <span>{labels.length === 0 ? 'Tick items to print their barcode labels.' : `${labels.length} ticked`}</span>
        {labels.length > 0 && <Button appearance="subtle" onClick={() => setTicked({ scope, items: new Map() })}>Clear</Button>}
      </div>
      {caseMessage && <MessageBar intent="warning" layout="multiline"><MessageBarBody>{caseMessage}</MessageBarBody></MessageBar>}
      {isLoading && <Spinner label="Loading inventory..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load the inventory. Is the API running?</MessageBarBody></MessageBar>}
      {data && <ConditionLegend />}
      {data && <DataTable rowClassName={rowClassName} updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={tree.top} getSubRows={(i) => tree.inside.get(i.id)} columns={columns} getRowId={(i) => String(i.id)} initialSorting={[{ id: 'itemNumber', desc: false }]} gridId="inventory" fitToColumnSizes exportFileName="inventory.csv"
        selection={{ isSelected: (id) => picked.has(id), set: tick, label: (i) => i.itemNumber }} />}
      {opened && (
        <CaseDialog key={opened.box.id} drId={opened.drId} box={opened.box} canEdit={canChange && (opened.drId !== drId || access.data?.inventory !== false)} canSeal={canSeal} onClose={() => setOpened(null)} />
      )}
      {historyOf && <ItemHistoryDialog item={historyOf} onClose={() => setHistoryOf(null)} />}
      {printing && <LabelPrintDialog items={labels} onClose={() => setPrinting(false)} />}

      {editing && (
        <InventoryItemDialog
          key={editing.id ?? 'new'}
          drId={editing.drId}
          drChoices={all && editing.id === undefined ? currentDr?.options : undefined}
          onDrChange={(id) => { save.reset(); setEditing({ drId: id, newCase: editing.newCase }); }}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          itemId={editing.id}
          initialValue={editing.form}
          initialSize={editing.size}
          newCase={editing.newCase}
          isSubmitting={save.isPending}
          errorMessage={save.isError ? getErrorMessage(save.error) : null}
          onSubmit={(dto) => save.mutate({ id: editing.id, dto }, {
            onSuccess: (saved) => {
              setEditing(null);
              // A case just defined is empty, so go straight to putting things in it.
              if (editing.newCase) void showCase(saved.disasterResponseId, () => fetchCase(saved.disasterResponseId, saved.id), `${saved.itemNumber} could not be opened.`);
            },
          })}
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
