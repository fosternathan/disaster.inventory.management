import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { PrintRegular } from '@fluentui/react-icons';
import { ScanField } from '../../components/ScanField';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { CaseDetail, ShipmentDetail } from '../../api/types';
import { useLocations } from '../equipment/equipment.api';
import { CaseContentsCheck } from '../cases/CaseContentsCheck';
import { lookupCase, newBox, useCases } from '../cases/cases.api';
import { CarrierDropdown, LocationDropdown, openLocations, today } from './shippingFields';
import { useOtherDrDestinations, downloadPackingList, useCreateShipment, useShip, useWarehouseCases } from './shipping.api';
import type { Location } from '../../api/types';

type Step = 'where' | 'cases' | 'contents' | 'ship' | 'done';
const titles: Record<Step, string> = {
  where: 'Send cases: where', cases: 'Send cases: scan the cases', contents: 'Send cases: check the contents',
  ship: 'Send cases: ship', done: 'Shipment sent',
};

/**
 * Packs and sends: where from and to, scan each case, check what is in it (or confirm a seal that was never broken), ship, and
 * print the list for the box. With a draft, it finishes a shipment that was started and not shipped.
 */
export function SendWizard({ drId, draft, onClose }: { drId: number; draft?: ShipmentDetail; onClose: () => void }) {
  const locations = useLocations(drId, true).data ?? [];
  const { user } = useAuth();
  const sendsFromCenter = user?.role === 'Admin' || user?.role === 'FullAccess' || user?.role === 'Logistics';
  const create = useCreateShipment(drId);
  const ship = useShip(drId);
  // Kept once it exists, so a ship that fails can be tried again without creating a second shipment.
  const [created, setCreated] = useState<ShipmentDetail | undefined>(draft);
  const [step, setStep] = useState<Step>(draft ? 'cases' : 'where');
  const [fromId, setFromId] = useState<number | null>(draft?.shipment.fromLocationId ?? null);
  const [toId, setToId] = useState<number | null>(draft?.shipment.toLocationId ?? null);
  const [boxes, setBoxes] = useState<CaseDetail[]>([]);
  const [checked, setChecked] = useState<Record<number, CaseDetail>>({});
  const [tracking, setTracking] = useState<Record<number, { number: string; carrier: string }>>({});
  const [shipDate, setShipDate] = useState(today);
  const [message, setMessage] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);

  const from = locations.find((l) => l.id === fromId);
  const fromCenter = from?.isLogisticsCenter === true;
  // What is on the shelf, so the person knows which boxes to go and scan.
  const warehouse = useWarehouseCases(drId, fromCenter);
  const drCases = useCases(drId);
  // Straight to another DR: only from this DR's own shelves, and only for the center's staff.
  const elsewhere = useOtherDrDestinations(drId, sendsFromCenter && !!from && !fromCenter).data ?? [];
  const otherDrs = elsewhere.map((d) => ({ id: d.id, code: `DR ${d.drNumber}`, name: d.name } as Location));
  const shelf = (fromCenter
    ? (warehouse.data ?? []).filter((c) => c.locationId === fromId)
    : (drCases.data ?? []).filter((c) => c.status === 'InStock' && c.locationId === fromId)).map((c) => c.itemNumber);
  const wanted = draft?.cases.map((c) => c.caseItemNumber) ?? [];
  const missingFromDraft = wanted.filter((n) => !boxes.some((b) => b.itemNumber === n));
  const next = boxes.find((b) => !checked[b.id]);

  const scanCase = async (number: string) => {
    setMessage(null);
    try {
      const found = await lookupCase(drId, number);
      if (!found) { setMessage(`No case has the number ${number}.`); return; }
      if (found.status !== 'InStock' || found.locationId !== fromId) { setMessage(`Case ${found.itemNumber} is not in stock at ${from?.name ?? 'that location'}.`); return; }
      if (found.parentCaseNumber) { setMessage(`Case ${found.itemNumber} is inside ${found.parentCaseNumber}. Send that one, or take it out first.`); return; }
      if (draft && !wanted.includes(found.itemNumber)) { setMessage(`Case ${found.itemNumber} is not on this shipment.`); return; }
      setBoxes((list) => (list.some((b) => b.id === found.id) ? list : [...list, found]));
    } catch (e) {
      setMessage(getErrorMessage(e));
    }
  };

  const [boxing, setBoxing] = useState(false);
  const packBox = async () => {
    setMessage(null);
    setBoxing(true);
    try {
      const box = await newBox(drId, fromId!);
      setBoxes((list) => [...list, box]);
      setMessage(`${box.itemNumber} is ready. Write that number on the box.`);
    } catch (e) {
      setMessage(getErrorMessage(e));
    } finally {
      setBoxing(false);
    }
  };

  const shipNow = async () => {
    try {
      let detail = created;
      if (!detail) {
        detail = await create.mutateAsync({
          fromLocationId: fromId!, toLocationId: toId!,
          cases: boxes.map((b) => {
            const number = tracking[b.id]?.number.trim() ?? '';
            return { caseItemId: b.id, trackingNumber: number, carrierCode: number ? tracking[b.id].carrier : '' };
          }),
        });
        setCreated(detail);
      }
      await ship.mutateAsync({
        shipmentId: detail.shipment.id, shipDate,
        cases: detail.cases.map((c) => ({
          caseId: c.id, itemIds: (checked[c.caseItemId]?.items ?? []).filter((i) => i.status === 'InStock').map((i) => i.id), leftOutIds: [],
        })),
      });
      setStep('done');
    } catch {
      // The mutations hold their messages.
    }
  };

  const print = () => {
    setPrintError(null);
    downloadPackingList(drId, created!.shipment.id).catch((e) => setPrintError(getErrorMessage(e)));
  };
  const failure = create.isError ? create.error : ship.isError ? ship.error : null;

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 640, width: '95vw' }}>
        <DialogBody>
          <ThemedDialogTitle>{titles[step]}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {failure && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(failure)}</MessageBarBody></MessageBar>}
            {step === 'where' && (
              <>
                <LocationDropdown label="From" value={fromId} locations={openLocations(locations).filter((l) => sendsFromCenter || !l.isLogisticsCenter)} onChange={(id) => { setFromId(id); setToId(null); setBoxes([]); setChecked({}); }} />
                <LocationDropdown label="To" value={toId} locations={[...openLocations(locations).filter((l) => l.id !== fromId && !(fromCenter && l.isLogisticsCenter)), ...(fromCenter ? [] : otherDrs)]} onChange={setToId} />
              </>
            )}
            {step === 'cases' && (
              <>
                <ScanField label="Scan a case" onScan={(n) => void scanCase(n)} />
                {!draft && <div><Button disabled={boxing} onClick={() => void packBox()}>Pack a new box</Button></div>}
                {message && <MessageBar intent="info" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{message}</MessageBarBody></MessageBar>}
                {!draft && <span>{shelf.length > 0 ? `In stock here: ${shelf.join(', ')}` : 'No cases are in stock at this location.'}</span>}
                {missingFromDraft.length > 0 && <span>Still to scan: {missingFromDraft.join(', ')}</span>}
                <ul aria-label="Cases to send" style={{ margin: 0, paddingLeft: 20 }}>
                  {boxes.map((b) => (
                    <li key={b.id}>
                      {b.itemNumber} – {b.description} ({b.items.length} items){' '}
                      {!draft && <Button size="small" aria-label={`Take ${b.itemNumber} off`} onClick={() => setBoxes((list) => list.filter((x) => x.id !== b.id))}>Remove</Button>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {step === 'contents' && next && (
              <>
                <strong>Case {boxes.indexOf(next) + 1} of {boxes.length}: {next.itemNumber}</strong>
                <CaseContentsCheck key={next.id} drId={drId} box={next} mode="pack" showMaintenance={!fromCenter}
                  onDone={(saved) => {
                    setChecked((c) => ({ ...c, [next.id]: saved }));
                    if (boxes.every((b) => b.id === next.id || checked[b.id])) setStep('ship');
                  }} />
              </>
            )}
            {step === 'ship' && (
              <>
                <span>Tracking numbers are optional here. You can add them to the shipment at any time.</span>
                {!created && boxes.map((b) => (
                  <div key={b.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
                    <Field label={`Tracking number for ${b.itemNumber}`} style={{ flex: 1, minWidth: 180 }}>
                      <Input value={tracking[b.id]?.number ?? ''} onChange={(_, d) => setTracking((t) => ({ ...t, [b.id]: { number: d.value, carrier: t[b.id]?.carrier ?? 'FedEx' } }))} />
                    </Field>
                    <CarrierDropdown value={tracking[b.id]?.carrier ?? 'FedEx'} onChange={(carrier) => setTracking((t) => ({ ...t, [b.id]: { number: t[b.id]?.number ?? '', carrier } }))} />
                  </div>
                ))}
                <Field label="Ship date" required style={{ maxWidth: 220 }}><Input type="date" max={today()} value={shipDate} onChange={(_, d) => setShipDate(d.value)} /></Field>
              </>
            )}
            {step === 'done' && (
              <>
                <MessageBar intent="success" layout="multiline" style={{ flexShrink: 0 }}>
                  <MessageBarBody>{boxes.length} case(s) are on the way. Print the list and put it in the box.</MessageBarBody>
                </MessageBar>
                {printError && <MessageBar intent="error"><MessageBarBody>{printError}</MessageBarBody></MessageBar>}
                <div><Button appearance="primary" icon={<PrintRegular />} onClick={print}>{fromCenter ? 'Print inventory list' : 'Print packing list'}</Button></div>
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>{step === 'done' ? 'Close' : 'Cancel'}</Button>
            {step === 'where' && <Button appearance="primary" disabled={!fromId || !toId} onClick={() => setStep('cases')}>Next</Button>}
            {step === 'cases' && (
              <Button appearance="primary" disabled={boxes.length === 0 || missingFromDraft.length > 0} onClick={() => setStep(next ? 'contents' : 'ship')}>Next</Button>
            )}
            {step === 'ship' && <Button appearance="primary" disabled={!shipDate || create.isPending || ship.isPending} onClick={() => void shipNow()}>Ship</Button>}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
