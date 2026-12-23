import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner, Textarea,
} from '@fluentui/react-components';
import { AddRegular, CameraRegular, OpenRegular, VehicleTruckProfileRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { BarcodeScanner } from '../../components/BarcodeScanner';
import { cameraAvailable } from '../../offline/camera';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { ShipmentStatusPill } from '../../components/Pills';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { Location, Shipment, ShipmentCase, ShipShipment } from '../../api/types';
import { enqueueReceive, getQueueSnapshot, getSnapshot, isNetworkError, isOffline, isReceive, subscribeQueue } from '../../offline/offlineStore';
import { useInventory, useItemTypes, useLocations } from '../equipment/equipment.api';
import { useRequiredDr } from '../equipment/NoCurrentDr';
import { useDrAccess } from '../disaster-responses/disasterResponses.api';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { useLookupCategory } from '../lookups/lookups.api';
import {
  fetchShipmentDetail, findByTracking, useCancelShipment, useCreateShipment, useReceiveCase, useSetShipDate, useSetTracking, useWarehouseCases, useShip, useShipment, useShipments, useAllDrsShipments,
} from './shipping.api';

const CARRIER_FALLBACK = { FedEx: 'FedEx', Ups: 'UPS', Usps: 'USPS', Other: 'Other' };
const wide = { width: 'min(900px, 96vw)', maxWidth: 'min(900px, 96vw)' } as const;
/** Today as a date input writes it, in this device's time zone. */
const today = () => new Date().toLocaleDateString('en-CA');
const openLocations = (locations: Location[]) => locations.filter((l) => !l.dateClosed);

function CarrierDropdown({ value, onChange, label = 'Carrier' }: { value: string; onChange: (code: string) => void; label?: string }) {
  const carriers = useLookupCategory('ShippingCarrier', CARRIER_FALLBACK);
  return (
    <Field label={label}>
      <Dropdown value={carriers.labelFor(value)} selectedOptions={value ? [value] : []} onOptionSelect={(_, d) => onChange(d.optionValue ?? '')}>
        {carriers.optionsFor(value).map((c) => <Option key={c.code} value={c.code} text={c.name}>{c.name}</Option>)}
      </Dropdown>
    </Field>
  );
}

function LocationDropdown({ label, value, locations, onChange }: { label: string; value: number | null; locations: Location[]; onChange: (id: number | null) => void }) {
  return (
    <Field label={label} required>
      <Dropdown
        value={locations.find((l) => l.id === value)?.name ?? ''}
        selectedOptions={value ? [String(value)] : []}
        onOptionSelect={(_, d) => onChange(d.optionValue ? Number(d.optionValue) : null)}
      >
        {locations.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name}</Option>)}
      </Dropdown>
    </Field>
  );
}

/** Pack cases that are in stock at one of the DR's locations and send them, each with its own tracking number. */
function SendDialog({ drId, onClose, onCreated }: { drId: number; onClose: () => void; onCreated: (id: number) => void }) {
  const locations = useLocations(drId).data ?? [];
  const create = useCreateShipment(drId);
  const [fromId, setFromId] = useState<number | null>(null);
  const [toId, setToId] = useState<number | null>(null);
  const [picked, setPicked] = useState<Record<number, { tracking: string; carrier: string }>>({});
  const inStock = useInventory(drId, { status: 'InStock', locationId: fromId ?? undefined });
  // The center's staff send from its stock; what is on that shelf may have last belonged to any DR.
  const { user } = useAuth();
  const sendsFromCenter = user?.role === 'Admin' || user?.role === 'FullAccess' || user?.role === 'Logistics';
  const fromCenter = locations.some((l) => l.id === fromId && l.isLogisticsCenter);
  const warehouse = useWarehouseCases(drId, fromCenter);
  const cases = fromCenter
    ? (warehouse.data ?? []).filter((c) => c.locationId === fromId).map((c) => ({ id: c.id, itemNumber: c.itemNumber, description: c.description, childCount: c.itemCount, drNumber: c.drNumber }))
    : (inStock.data ?? []).filter((i) => i.isCase && i.parentCaseId === null && fromId !== null).map((i) => ({ ...i, drNumber: '' }));
  const loading = fromCenter ? warehouse.isLoading : inStock.isLoading;
  const chosen = Object.keys(picked).map(Number);

  const toggle = (id: number, on: boolean) => setPicked((p) => {
    const next = { ...p };
    if (on) next[id] = { tracking: '', carrier: 'FedEx' }; else delete next[id];
    return next;
  });

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={wide}>
        <DialogBody>
          <ThemedDialogTitle>Send cases</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {create.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(create.error)}</MessageBarBody></MessageBar>}
            <LocationDropdown label="From" value={fromId} locations={openLocations(locations).filter((l) => sendsFromCenter || !l.isLogisticsCenter)} onChange={(id) => { setFromId(id); setToId(null); setPicked({}); }} />
            <LocationDropdown label="To" value={toId} locations={openLocations(locations).filter((l) => l.id !== fromId && !(fromCenter && l.isLogisticsCenter))} onChange={setToId} />
            {fromId !== null && cases.length === 0 && !loading && <span>No cases are in stock at this location.</span>}
            {warehouse.isError && fromCenter && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(warehouse.error)}</MessageBarBody></MessageBar>}
            {cases.map((c) => (
              <div key={c.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Checkbox label={`${c.itemNumber} – ${c.description} (${c.childCount} items)${c.drNumber ? ` · last on DR ${c.drNumber}` : ''}`} checked={c.id in picked} onChange={(_, d) => toggle(c.id, !!d.checked)} />
                {c.id in picked && (
                  <>
                    <Field label="Tracking number"><Input value={picked[c.id].tracking} onChange={(_, d) => setPicked((p) => ({ ...p, [c.id]: { ...p[c.id], tracking: d.value } }))} /></Field>
                    <CarrierDropdown value={picked[c.id].carrier} onChange={(code) => setPicked((p) => ({ ...p, [c.id]: { ...p[c.id], carrier: code } }))} />
                  </>
                )}
              </div>
            ))}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button
              appearance="primary"
              disabled={!fromId || !toId || chosen.length === 0 || create.isPending}
              onClick={() => create.mutate(
                { fromLocationId: fromId!, toLocationId: toId!, cases: chosen.map((id) => ({ caseItemId: id, trackingNumber: picked[id].tracking, carrierCode: picked[id].carrier })) },
                { onSuccess: (d) => onCreated(d.shipment.id) },
              )}
            >
              Create shipment
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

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
  const typeOptions = (isCase: boolean) => types.filter((t) => t.isActive && t.isCase === isCase)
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
              disabled={!lfc || !toId || !caseNumber.trim() || !caseTypeId || (items.length > 0 && !itemTypeId) || create.isPending}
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

/** Tick what came out of the box. Anything left unticked is marked missing. */
function ReceivePanel({ drId, shipmentId, shipmentCase }: { drId: number; shipmentId: number; shipmentCase: ShipmentCase }) {
  const receive = useReceiveCase(drId, shipmentId);
  const [arrived, setArrived] = useState<Set<number>>(() => new Set(shipmentCase.items.map((i) => i.itemId)));
  const [note, setNote] = useState('');
  const missing = shipmentCase.items.length - arrived.size;
  // With no signal the receipt is kept on this device and sent when the connection returns (the API ignores a repeat);
  // the case then shows as "Saved, waiting to send" and the offline banner lists it.
  const submit = () => {
    const body = { caseId: shipmentCase.id, receivedItemIds: [...arrived], note };
    const keep = () => { enqueueReceive({ drId, shipmentId, caseId: shipmentCase.id, caseNumber: shipmentCase.caseItemNumber, receivedItemIds: body.receivedItemIds, note }); };
    if (isOffline()) { keep(); return; }
    receive.mutate(body, { onError: (e) => { if (isNetworkError(e)) keep(); } });
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0 8px 16px' }}>
      {receive.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(receive.error)}</MessageBarBody></MessageBar>}
      {shipmentCase.items.map((i) => (
        <Checkbox
          key={i.id}
          label={`${i.itemNumber} – ${i.description}`}
          checked={arrived.has(i.itemId)}
          onChange={(_, d) => setArrived((a) => { const n = new Set(a); if (d.checked) n.add(i.itemId); else n.delete(i.itemId); return n; })}
        />
      ))}
      {missing > 0 && <MessageBar intent="warning"><MessageBarBody>{missing} item{missing === 1 ? '' : 's'} will be marked missing.</MessageBarBody></MessageBar>}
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

/** Before it leaves: the day it ships and a check of what is in each case. Anything unticked stays behind on the shelf. */
function ShipPanel({ cases, pending, onShip }: { cases: ShipmentCase[]; pending: boolean; onShip: (dto: ShipShipment) => void }) {
  const [shipDate, setShipDate] = useState(today);
  const [out, setOut] = useState<Set<number>>(() => new Set());
  const [checkedCases, setCheckedCases] = useState<Set<number>>(() => new Set());
  const flip = (set: (f: (c: Set<number>) => Set<number>) => void, id: number, on: boolean) =>
    set((current) => { const next = new Set(current); if (on) next.add(id); else next.delete(id); return next; });
  const unchecked = cases.some((c) => c.items.length > 0 && !checkedCases.has(c.id));
  const staying = cases.flatMap((c) => c.items).filter((i) => out.has(i.itemId));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0, borderTop: '1px solid var(--colorNeutralStroke2)', paddingTop: 8 }}>
      <strong>Check the contents, then ship</strong>
      {cases.filter((c) => c.items.length > 0).map((c) => (
        <div key={c.id} role="group" aria-label={`Contents of ${c.caseItemNumber}`} style={{ display: 'flex', flexDirection: 'column' }}>
          <span>{c.caseItemNumber}</span>
          {c.items.map((i) => (
            <Checkbox key={i.itemId} label={`${i.itemNumber} – ${i.description}`} checked={!out.has(i.itemId)} onChange={(_, d) => flip(setOut, i.itemId, !d.checked)} />
          ))}
          <Checkbox label={<strong>I have checked what is in {c.caseItemNumber}</strong>} checked={checkedCases.has(c.id)} onChange={(_, d) => flip(setCheckedCases, c.id, !!d.checked)} />
        </div>
      ))}
      {staying.length > 0 && (
        <MessageBar intent="warning" layout="multiline" style={{ flexShrink: 0 }}>
          <MessageBarBody>{staying.map((i) => i.itemNumber).join(', ')} will be taken out of the case and stay in stock here.</MessageBarBody>
        </MessageBar>
      )}
      <Field label="Ship date" required style={{ maxWidth: 220 }}><Input type="date" max={today()} value={shipDate} onChange={(_, d) => setShipDate(d.value)} /></Field>
      <div>
        <Button
          appearance="primary"
          disabled={pending || unchecked || !shipDate}
          onClick={() => onShip({
            shipDate,
            cases: cases.map((c) => ({ caseId: c.id, itemIds: c.items.filter((i) => !out.has(i.itemId)).map((i) => i.itemId), leftOutIds: c.items.filter((i) => out.has(i.itemId)).map((i) => i.itemId) })),
          })}
        >
          Ship
        </Button>
      </div>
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

function ShipmentDialog({ drId, id, focusCaseId, onClose }: { drId: number; id: number; focusCaseId: number | null; onClose: () => void }) {
  const { canEditEquipment: roleCanEdit } = useAuth();
  // A DR user's shipping and receiving permissions on this DR are separate (the Lead sets them).
  const access = useDrAccess(drId);
  const canEditEquipment = roleCanEdit && access.data?.shipping !== false;
  const { data: live } = useShipment(drId, id);
  const data = live ?? getSnapshot(drId, id) ?? undefined;
  const queue = useSyncExternalStore(subscribeQueue, getQueueSnapshot);
  const ship = useShip(drId, id);
  const cancel = useCancelShipment(drId);
  const [openCase, setOpenCase] = useState<number | null>(focusCaseId);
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
            {shipment?.shippedAtUtc && <ShippedOn key={shipment.shippedAtUtc} drId={drId} id={id} shippedAtUtc={shipment.shippedAtUtc} canEdit={canEditEquipment} />}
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
            {ship.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(ship.error)}</MessageBarBody></MessageBar>}
            {cancel.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(cancel.error)}</MessageBarBody></MessageBar>}
            {data?.cases.map((c) => (
              <CaseRow key={c.id} drId={drId} shipmentId={id} c={c} canEdit={mayReceive} canCorrect={(draft ? mayPack : canEditEquipment) && (!c.isReceived || !c.trackingNumber)}
                open={openCase === c.id} waiting={queue.some((q) => q.status === 'pending' && isReceive(q) && q.caseId === c.id)} onToggle={() => setOpenCase(openCase === c.id ? null : c.id)} />
            ))}
            {draft && mayPack && data && <ShipPanel cases={data.cases} pending={ship.isPending} onShip={(dto) => ship.mutate(dto)} />}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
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
  const [dialog, setDialog] = useState<'send' | 'expect' | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [focusCase, setFocusCase] = useState<number | null>(null);
  const [scan, setScan] = useState('');
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const queryClient = useQueryClient();

  // Keep a copy of every shipment on its way on this device so its boxes can be scanned and received with no signal.
  useEffect(() => {
    if (!data || isOffline()) return;
    for (const s of data.filter((x) => x.status === 'InTransit' || x.status === 'PartlyReceived').slice(0, 50)) {
      void queryClient.prefetchQuery({ queryKey: ['shipments', drId, 'detail', s.id], queryFn: () => fetchShipmentDetail(drId, s.id), staleTime: 60_000 });
    }
  }, [data, drId, queryClient]);

  const open = (id: number, caseId: number | null = null, inDr?: number) => {
    if (all && inDr !== undefined) currentDr?.select(inDr);
    setFocusCase(caseId);
    setOpenId(id);
  };

  // Scan the label on the box: the tracking number opens its shipment with the case ready to receive.
  const find = async (scanned?: string) => {
    const number = (scanned ?? scan).trim();
    if (!number || !dr) return;
    setScanMessage(null);
    try {
      const ref = await findByTracking(dr.id, number);
      if (!ref) { setScanMessage(`No case on a shipment has tracking number ${number}.`); return; }
      setScan('');
      open(ref.shipmentId, ref.isReceived ? null : ref.shipmentCaseId);
    } catch (e) {
      setScanMessage(getErrorMessage(e));
    }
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
      id: 'actions', size: 64, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => <Button appearance="subtle" aria-label={`Open shipment to ${row.original.toName}`} icon={<OpenRegular />} onClick={() => open(row.original.id, null, row.original.disasterResponseId)} />,
    },
  ];

  return (
    <div>
      {camera && <BarcodeScanner onClose={() => setCamera(false)} onScan={(value) => { setCamera(false); setScan(value); void find(value); }} />}
      <PageHeader
        title="Shipping and Receiving"
        icon={<VehicleTruckProfileRegular />}
        actions={canEditEquipment && dr && !all && (
          <>
            <Button icon={<AddRegular />} onClick={() => setDialog('expect')}>Expect shipment</Button>
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setDialog('send')}>Send cases</Button>
          </>
        )}
      />
      {notice}
      {all && <MessageBar intent="info"><MessageBarBody>Showing every Disaster Response. Open a shipment to work on it in its DR, or choose a DR in the header to send or expect one.</MessageBarBody></MessageBar>}
      {dr && !all && (
        <div style={{ margin: '8px 0', maxWidth: 420, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <Field label="Scan a tracking number to receive" style={{ flex: 1, minWidth: 220 }}>
            <Input
              value={scan}
              onChange={(_, d) => setScan(d.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }}
              contentAfter={<Button appearance="transparent" size="small" disabled={!scan.trim()} onClick={() => void find()}>Find</Button>}
            />
          </Field>
          {cameraAvailable() && <Button icon={<CameraRegular />} onClick={() => setCamera(true)}>Scan with camera</Button>}
          {scanMessage && <MessageBar intent="warning" style={{ flexBasis: '100%' }}><MessageBarBody>{scanMessage}</MessageBarBody></MessageBar>}
        </div>
      )}
      {isLoading && <Spinner label="Loading shipments..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load shipments. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(s) => String(s.id)} initialSorting={[{ id: 'shipped', desc: true }]} gridId="shipments" fitToColumnSizes exportFileName="shipments.csv" />}

      {dialog === 'send' && <SendDialog drId={drId} onClose={() => setDialog(null)} onCreated={(id) => { setDialog(null); open(id); }} />}
      {dialog === 'expect' && <ExpectDialog drId={drId} onClose={() => setDialog(null)} onCreated={(id) => { setDialog(null); open(id); }} />}
      {openId !== null && dr && <ShipmentDialog drId={dr.id} id={openId} focusCaseId={focusCase} onClose={() => setOpenId(null)} />}
    </div>
  );
}
