import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner, Textarea,
} from '@fluentui/react-components';
import { AddRegular, ArrowDownloadRegular, DocumentArrowUpRegular, DocumentArrowDownRegular, OpenRegular, PrintRegular, VehicleTruckProfileRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { ShipmentStatusPill } from '../../components/Pills';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { Shipment, ShipmentCase } from '../../api/types';
import { enqueueReceive, getQueueSnapshot, getSnapshot, isNetworkError, isOffline, isReceive, subscribeQueue } from '../../offline/offlineStore';
import { useItemTypes, useLocations } from '../equipment/equipment.api';
import { useRequiredDr } from '../equipment/NoCurrentDr';
import { useDrAccess } from '../disaster-responses/disasterResponses.api';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import {
  downloadPackingList, downloadShipperFile, fetchShipmentDetail, useCancelShipment, useCreateShipment, useReceiveCase, useSetShipDate, useSetTracking, useShipment, useShipments, useAllDrsShipments,
} from './shipping.api';
import { ImportDialog } from './ImportDialog';
import { ReceiveWizard } from './ReceiveWizard';
import { SendWizard } from './SendWizard';
import { CarrierDropdown, LocationDropdown, openLocations, today, wide } from './shippingFields';

/** Enter a case the Logistics Fulfillment Center has shipped to the DR (its packing list), so it can be received when it arrives. */
function ExpectDialog({ drId, onClose, onCreated }: { drId: number; onClose: () => void; onCreated: (id: number) => void }) {
  const locations = useLocations(drId).data ?? [];
  const types = useItemTypes().data ?? [];
  const create = useCreateShipment(drId);
  const lfc = locations.find((l) => l.isLogisticsCenter);
  const [toId, setToId] = useState<number | null>(null);
  const [caseNumber, setCaseNumber] = useState('');
  const [caseTypeId, setCaseTypeId] = useState<number | null>(null);
  const [tracking, setTracking] = useState('');
  const [carrier, setCarrier] = useState('FedEx');
  const [itemTypeId, setItemTypeId] = useState<number | null>(null);
  const [itemLines, setItemLines] = useState('');
  const [shipDate, setShipDate] = useState(today);

  // One item per line: "number" or "number, serial".
  const items = itemLines.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [itemNumber, serialNumber] = l.split(',').map((x) => x.trim());
    return { itemNumber, itemTypeId: itemTypeId ?? 0, serialNumber: serialNumber || undefined };
  });
  // What is in a case can be another case; its own contents are not listed here.
  const typeOptions = (casesOnly: boolean) => types.filter((t) => t.isActive && (t.isCase || !casesOnly))
    .map((t) => <Option key={t.id} value={String(t.id)} text={t.name}>{t.name} – {t.description}</Option>);

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={wide}>
        <DialogBody>
          <ThemedDialogTitle>Expect a shipment from the Logistics Fulfillment Center</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {create.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(create.error)}</MessageBarBody></MessageBar>}
            <span>A shipment the center sends from its stock in this app appears here by itself. Use this only for equipment that is not in that stock.</span>
            <LocationDropdown label="Arriving at" value={toId} locations={openLocations(locations).filter((l) => !l.isLogisticsCenter)} onChange={setToId} />
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Field label="Case number" required><Input value={caseNumber} onChange={(_, d) => setCaseNumber(d.value)} /></Field>
              <Field label="Case type" required>
                <Dropdown value={types.find((t) => t.id === caseTypeId)?.name ?? ''} selectedOptions={caseTypeId ? [String(caseTypeId)] : []} onOptionSelect={(_, d) => setCaseTypeId(d.optionValue ? Number(d.optionValue) : null)}>
                  {typeOptions(true)}
                </Dropdown>
              </Field>
              <Field label="Tracking number"><Input value={tracking} onChange={(_, d) => setTracking(d.value)} /></Field>
              <CarrierDropdown value={carrier} onChange={setCarrier} />
              <Field label="Ship date"><Input type="date" max={today()} value={shipDate} onChange={(_, d) => setShipDate(d.value)} /></Field>
            </div>
            <Field label="Item type of what is inside">
              <Dropdown value={types.find((t) => t.id === itemTypeId)?.name ?? ''} selectedOptions={itemTypeId ? [String(itemTypeId)] : []} onOptionSelect={(_, d) => setItemTypeId(d.optionValue ? Number(d.optionValue) : null)}>
                {typeOptions(false)}
              </Dropdown>
            </Field>
            <Field label="Items in the case" hint="One per line: the item number, then a comma and the serial number if you have it.">
              <Textarea rows={5} value={itemLines} onChange={(_, d) => setItemLines(d.value)} />
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button
              appearance="primary"
              disabled={!lfc || !toId || !caseNumber.trim() || !caseTypeId || items.length === 0 || !itemTypeId || create.isPending}
              onClick={() => create.mutate(
                {
                  fromLocationId: lfc!.id, toLocationId: toId!, shipDate: shipDate || undefined,
                  expectedCases: [{ itemNumber: caseNumber.trim(), itemTypeId: caseTypeId!, trackingNumber: tracking.trim(), carrierCode: carrier, items }],
                },
                { onSuccess: (d) => onCreated(d.shipment.id) },
              )}
            >
              Add shipment
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Receives one case without opening it: everything recorded in it is received. */
function ReceivePanel({ drId, shipmentId, shipmentCase }: { drId: number; shipmentId: number; shipmentCase: ShipmentCase }) {
  const receive = useReceiveCase(drId, shipmentId);
  const [note, setNote] = useState('');
  // With no signal the receipt is kept on this device and sent when the connection returns (the API ignores a repeat);
  // the case then shows as "Saved, waiting to send" and the offline banner lists it.
  const submit = () => {
    const body = { caseId: shipmentCase.id, receivedItemIds: shipmentCase.items.map((i) => i.itemId), note };
    const keep = () => { enqueueReceive({ drId, shipmentId, caseNumber: shipmentCase.caseItemNumber, ...body }); };
    if (isOffline()) { keep(); return; }
    receive.mutate(body, { onError: (e) => { if (isNetworkError(e)) keep(); } });
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0 8px 16px' }}>
      {receive.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(receive.error)}</MessageBarBody></MessageBar>}
      <Field label="Receiving note"><Input value={note} onChange={(_, d) => setNote(d.value)} /></Field>
      <div>
        <Button appearance="primary" disabled={receive.isPending} onClick={submit}>
          Receive case {shipmentCase.caseItemNumber}
        </Button>
      </div>
    </div>
  );
}

function CaseRow({ drId, shipmentId, c, canEdit, canCorrect, open, onToggle, waiting }: {
  drId: number; shipmentId: number; c: ShipmentCase; canEdit: boolean; canCorrect: boolean; open: boolean; onToggle: () => void; waiting: boolean;
}) {
  const setTracking = useSetTracking(drId, shipmentId);
  const [tracking, setTrackingValue] = useState(c.trackingNumber);
  const [carrier, setCarrier] = useState(c.carrierCode);
  const changed = tracking.trim() !== c.trackingNumber || carrier !== c.carrierCode;
  return (
    <div style={{ borderTop: '1px solid var(--colorNeutralStroke2)', padding: '8px 0' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', minHeight: 32 }}>
        <strong>{c.caseItemNumber}</strong>
        <span style={{ flex: 1, minWidth: 140 }}>{c.description} ({c.items.length} {c.items.length === 1 ? 'item' : 'items'})</span>
        <span>{waiting ? 'Saved, waiting to send' : c.isReceived ? 'Received' : c.isShipped ? 'On the way' : 'Not shipped'}</span>
        {canEdit && c.isShipped && !c.isReceived && !waiting && <Button appearance="primary" onClick={onToggle}>{open ? 'Hide' : 'Receive'}</Button>}
      </div>
      {canCorrect ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'end', marginTop: 4 }}>
          <Field label="Tracking number"><Input value={tracking} onChange={(_, d) => setTrackingValue(d.value)} /></Field>
          <CarrierDropdown value={carrier} onChange={setCarrier} />
          <Button style={{ justifySelf: 'start' }} disabled={!changed || !tracking.trim() || !carrier || setTracking.isPending}
            onClick={() => setTracking.mutate({ caseId: c.id, trackingNumber: tracking.trim(), carrierCode: carrier })}>Save tracking</Button>
        </div>
      ) : (
        <div>{c.carrierCode} {c.trackingNumber}</div>
      )}
      {setTracking.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(setTracking.error)}</MessageBarBody></MessageBar>}
      {c.receivingNote && <div>Receiving note: {c.receivingNote}</div>}
      {c.isReceived && c.items.some((i) => !i.isReceived) && (
        <div>Did not arrive: {c.items.filter((i) => !i.isReceived).map((i) => i.itemNumber).join(', ')}</div>
      )}
      {open && canEdit && !c.isReceived && !waiting && <ReceivePanel drId={drId} shipmentId={shipmentId} shipmentCase={c} />}
    </div>
  );
}

/** The day it actually left, which can be corrected. */
function ShippedOn({ drId, id, shippedAtUtc, canEdit }: { drId: number; id: number; shippedAtUtc: string; canEdit: boolean }) {
  const save = useSetShipDate(drId, id);
  const saved = shippedAtUtc.slice(0, 10);
  const [date, setDate] = useState(saved);
  if (!canEdit) return <div>Shipped {new Date(shippedAtUtc).toLocaleDateString()}</div>;
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      <Field label="Ship date"><Input type="date" max={today()} value={date} onChange={(_, d) => setDate(d.value)} /></Field>
      <Button disabled={!date || date === saved || save.isPending} onClick={() => save.mutate(date)}>Save date</Button>
      {save.isError && <MessageBar intent="error" style={{ flexBasis: '100%' }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
    </div>
  );
}

function ShipmentDialog({ drId, id, onClose }: { drId: number; id: number; onClose: () => void }) {
  const { canEditEquipment: roleCanEdit } = useAuth();
  // A DR user's shipping and receiving permissions on this DR are separate (the Lead sets them).
  const access = useDrAccess(drId);
  const canEditEquipment = roleCanEdit && access.data?.shipping !== false;
  const { data: live } = useShipment(drId, id);
  const data = live ?? getSnapshot(drId, id) ?? undefined;
  const queue = useSyncExternalStore(subscribeQueue, getQueueSnapshot);
  const [packing, setPacking] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const cancel = useCancelShipment(drId);
  const [openCase, setOpenCase] = useState<number | null>(null);
  const shipment = data?.shipment;
  const draft = shipment?.status === 'Draft';
  // A shipment the center is packing is only its staff's to change; the DR just sees it coming.
  const mayPack = canEditEquipment && shipment?.canSend !== false;
  // Receiving is by role and by destination: a DR user cannot receive at the Logistics Fulfillment Center, and Logistics staff only receive there.
  const mayReceive = roleCanEdit && access.data?.receiving !== false && shipment?.canReceive !== false;
  const blockedFromReceiving = roleCanEdit && shipment?.canReceive === false && shipment.status !== 'Draft' && shipment.status !== 'Received';
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={wide}>
        <DialogBody>
          <ThemedDialogTitle>{shipment ? `${shipment.fromName} to ${shipment.toName}` : 'Shipment'}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {!data && <Spinner label="Loading shipment..." />}
            {shipment && <div><ShipmentStatusPill status={shipment.status} /> {shipment.receivedCaseCount} of {shipment.caseCount} cases received</div>}
            {shipment?.shippedAtUtc && <ShippedOn key={shipment.shippedAtUtc} drId={drId} id={id} shippedAtUtc={shipment.shippedAtUtc} canEdit={mayPack} />}
            {draft && shipment?.canSend === false && (
              <MessageBar intent="info" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>
                The Logistics Fulfillment Center is packing this shipment. You can receive it once it ships.
              </MessageBarBody></MessageBar>
            )}
            {blockedFromReceiving && (
              <MessageBar intent="info"><MessageBarBody>
                Your role cannot receive this shipment. Shipments going to the Logistics Fulfillment Center are received by Logistics Fulfillment staff; shipments going to a Disaster Response location are received there.
              </MessageBarBody></MessageBar>
            )}
            {printError && <MessageBar intent="error"><MessageBarBody>{printError}</MessageBarBody></MessageBar>}
            {cancel.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(cancel.error)}</MessageBarBody></MessageBar>}
            {data?.cases.map((c) => (
              <CaseRow key={c.id} drId={drId} shipmentId={id} c={c} canEdit={mayReceive} canCorrect={draft ? mayPack : canEditEquipment}
                open={openCase === c.id} waiting={queue.some((q) => q.status === 'pending' && isReceive(q) && q.caseId === c.id)} onToggle={() => setOpenCase(openCase === c.id ? null : c.id)} />
            ))}
            {packing && data && <SendWizard drId={drId} draft={data} onClose={() => setPacking(false)} />}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            {data && (
              <Button icon={<PrintRegular />} onClick={() => { setPrintError(null); downloadPackingList(drId, id).catch((e) => setPrintError(getErrorMessage(e))); }}>Print list</Button>
            )}
            {data && (
              <Button icon={<DocumentArrowDownRegular />} onClick={() => { setPrintError(null); downloadShipperFile(drId, id).catch((e) => setPrintError(getErrorMessage(e))); }}>Shipper file</Button>
            )}
            {draft && mayPack && data && <Button appearance="primary" onClick={() => setPacking(true)}>Check and ship</Button>}
            {draft && mayPack && <Button disabled={cancel.isPending} onClick={() => cancel.mutate(id, { onSuccess: onClose })}>Cancel shipment</Button>}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function ShippingPage() {
  const { dr, notice } = useRequiredDr();
  const { canEditEquipment: roleCanEdit } = useAuth();
  const access = useDrAccess(dr?.id);
  const canEditEquipment = roleCanEdit && access.data?.shipping !== false;
  const drId = dr?.id ?? 0;
  // All DRs (Admin and Logistics Fulfillment): every DR's shipments in one list. Opening one switches to its DR to work on it.
  const currentDr = useCurrentDr();
  const all = currentDr?.allSelected ?? false;
  const one = useShipments(all ? undefined : dr?.id);
  const everyDr = useAllDrsShipments(all);
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = all ? everyDr : one;
  const drNumberOf = (id: number | undefined) => currentDr?.options.find((o) => o.id === id)?.drNumber ?? '';
  const [dialog, setDialog] = useState<'send' | 'expect' | 'receive' | 'import' | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [receiveId, setReceiveId] = useState<number | null>(null);
  // Cases still on the way, going somewhere this person receives. In All DRs the row's own DR is checked by the API.
  const canReceiveRow = (s: Shipment) => roleCanEdit && (all || access.data?.receiving !== false) && s.canReceive !== false
    && (s.status === 'InTransit' || s.status === 'PartlyReceived');
  const receiveRow = (s: Shipment) => {
    if (all && s.disasterResponseId !== undefined) currentDr?.select(s.disasterResponseId);
    setReceiveId(s.id);
  };
  const queryClient = useQueryClient();

  // Keep a copy of every shipment on its way on this device so its boxes can be scanned and received with no signal.
  useEffect(() => {
    if (!data || isOffline()) return;
    for (const s of data.filter((x) => x.status === 'InTransit' || x.status === 'PartlyReceived').slice(0, 50)) {
      void queryClient.prefetchQuery({ queryKey: ['shipments', drId, 'detail', s.id], queryFn: () => fetchShipmentDetail(drId, s.id), staleTime: 60_000 });
    }
  }, [data, drId, queryClient]);

  const open = (id: number, inDr?: number) => {
    if (all && inDr !== undefined) currentDr?.select(inDr);
    setOpenId(id);
  };

  const columns: ColumnDef<Shipment>[] = [
    ...(all ? [{ id: 'dr', accessorFn: (s: Shipment) => drNumberOf(s.disasterResponseId), header: 'DR' } satisfies ColumnDef<Shipment>] : []),
    { id: 'direction', accessorFn: (s) => (s.isInbound ? 'Inbound' : 'Outbound'), header: 'Direction' },
    { id: 'from', accessorFn: (s) => s.fromName, header: 'From' },
    { id: 'to', accessorFn: (s) => s.toName, header: 'To' },
    { id: 'status', accessorFn: (s) => s.status, header: 'Status', cell: ({ row }) => <ShipmentStatusPill status={row.original.status} /> },
    { id: 'cases', accessorFn: (s) => `${s.receivedCaseCount} of ${s.caseCount}`, header: 'Cases received', enableColumnFilter: false },
    { id: 'items', accessorFn: (s) => s.itemCount, header: 'Items', enableColumnFilter: false },
    { id: 'tracking', accessorFn: (s) => s.trackingNumbers, header: 'Tracking numbers' },
    { id: 'shipped', accessorFn: (s) => s.shippedAtUtc ?? '', header: 'Shipped', cell: ({ row }) => (row.original.shippedAtUtc ? new Date(row.original.shippedAtUtc).toLocaleDateString() : ''), enableColumnFilter: false },
    {
      id: 'actions', size: 150, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => (
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <Button appearance="subtle" aria-label={`Open shipment to ${row.original.toName}`} icon={<OpenRegular />} onClick={() => open(row.original.id, row.original.disasterResponseId)} />
          {canReceiveRow(row.original) && (
            <Button size="small" icon={<ArrowDownloadRegular />} aria-label={`Receive shipment from ${row.original.fromName}`} onClick={() => receiveRow(row.original)}>Receive</Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Shipping and Receiving"
        icon={<VehicleTruckProfileRegular />}
        actions={dr && !all && (
          <>
            {roleCanEdit && access.data?.receiving !== false && <Button icon={<ArrowDownloadRegular />} onClick={() => setDialog('receive')}>Receive cases</Button>}
            {canEditEquipment && <>
            <Button icon={<AddRegular />} onClick={() => setDialog('expect')}>Expect shipment</Button>
            <Button icon={<DocumentArrowUpRegular />} onClick={() => setDialog('import')}>Import shipper file</Button>
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setDialog('send')}>Send cases</Button>
            </>}
          </>
        )}
      />
      {notice}
      {all && <MessageBar intent="info"><MessageBarBody>Showing every Disaster Response. Open a shipment to work on it in its DR, or choose a DR in the header to send or expect one.</MessageBarBody></MessageBar>}
      {isLoading && <Spinner label="Loading shipments..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load shipments. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(s) => String(s.id)} initialSorting={[{ id: 'shipped', desc: true }]} gridId="shipments" fitToColumnSizes exportFileName="shipments.csv" />}

      {dialog === 'send' && <SendWizard drId={drId} onClose={() => setDialog(null)} />}
      {dialog === 'import' && <ImportDialog drId={drId} onClose={() => setDialog(null)} onCreated={(id) => { setDialog(null); open(id); }} />}
      {dialog === 'receive' && <ReceiveWizard drId={drId} onClose={() => setDialog(null)} />}
      {receiveId !== null && dr && <ReceiveWizard drId={dr.id} shipmentId={receiveId} onClose={() => setReceiveId(null)} />}
      {dialog === 'expect' && <ExpectDialog drId={drId} onClose={() => setDialog(null)} onCreated={(id) => { setDialog(null); open(id); }} />}
      {openId !== null && dr && <ShipmentDialog drId={dr.id} id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
