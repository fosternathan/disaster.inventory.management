import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { ScanField } from '../../components/ScanField';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { ShipmentCase, ShipmentDetail } from '../../api/types';
import { enqueueReceive, getSnapshot, isNetworkError, isOffline } from '../../offline/offlineStore';
import { fetchShipmentDetail, findByTracking, receiveCase } from './shipping.api';

interface Scanned { shipmentId: number; from: string; box: ShipmentCase }
interface Outcome { number: string; text: string }

/**
 * Receives cases: scan each box (its tracking number, or the number on the case), then confirm them all. The boxes are not
 * opened, so everything recorded in them is received; opening a case is where anything not there is found out. Started from a
 * shipment's row, its cases on the way are already listed; take off any that did not come.
 */
export function ReceiveWizard({ drId, shipmentId: fromRow, onClose }: { drId: number; shipmentId?: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [scanned, setScanned] = useState<Scanned[]>([]);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const [busy, setBusy] = useState(false);

  const detailOf = async (id: number): Promise<ShipmentDetail | null> => {
    if (isOffline()) return getSnapshot(drId, id);
    try {
      return await fetchShipmentDetail(drId, id);
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      return getSnapshot(drId, id);
    }
  };

  const add = (detail: ShipmentDetail, boxes: ShipmentCase[]) => setScanned((list) => [
    ...list,
    ...boxes.filter((c) => !list.some((s) => s.box.id === c.id)).map((box) => ({ shipmentId: detail.shipment.id, from: detail.shipment.fromName, box })),
  ]);

  useEffect(() => {
    if (fromRow === undefined) return;
    detailOf(fromRow)
      .then((detail) => {
        if (!detail) { setMessage('That shipment is not saved on this device. Connect, or scan its boxes.'); return; }
        add(detail, detail.cases.filter((c) => c.isShipped && !c.isReceived));
      })
      .catch((e) => setMessage(getErrorMessage(e)));
    // Loads once, for the row the wizard was opened from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromRow]);

  const scan = async (number: string) => {
    setMessage(null);
    try {
      const ref = await findByTracking(drId, number);
      const detail = ref && await detailOf(ref.shipmentId);
      if (!ref || !detail) { setMessage(`No case on the way has the number ${number}.`); return; }
      // One tracking number can cover several cases of a shipment: take them all.
      const hit = detail.cases.find((c) => c.id === ref.shipmentCaseId);
      const boxes = detail.cases.filter((c) => c.id === ref.shipmentCaseId
        || (hit?.trackingNumber && c.trackingNumber === hit.trackingNumber && hit.trackingNumber.toLowerCase() === number.trim().toLowerCase()));
      const open = boxes.filter((c) => c.isShipped && !c.isReceived);
      if (open.length === 0) { setMessage(ref.isReceived ? `${number} has already been received.` : `${number} has not shipped yet.`); return; }
      if (!detail.shipment.canReceive) { setMessage(`Your role cannot receive what is going to ${detail.shipment.toName}.`); return; }
      add(detail, open);
    } catch (e) {
      setMessage(getErrorMessage(e));
    }
  };

  const receiveAll = async () => {
    setBusy(true);
    const results: Outcome[] = [];
    for (const { shipmentId, box } of scanned) {
      const body = { caseId: box.id, receivedItemIds: box.items.map((i) => i.itemId), note };
      // With no signal the receipt is kept on this device and sent when the connection returns (the API ignores a repeat).
      const keep = () => {
        enqueueReceive({ drId, shipmentId, caseNumber: box.caseItemNumber, ...body });
        results.push({ number: box.caseItemNumber, text: 'Saved, waiting to send' });
      };
      if (isOffline()) { keep(); continue; }
      try {
        await receiveCase(drId, shipmentId, body);
        results.push({ number: box.caseItemNumber, text: 'Received' });
      } catch (e) {
        if (isNetworkError(e)) keep(); else results.push({ number: box.caseItemNumber, text: getErrorMessage(e) });
      }
    }
    setOutcomes(results);
    setBusy(false);
    if (!isOffline()) void Promise.all(['shipments', 'cases', 'inventory', 'locations', 'counts'].map((key) => queryClient.invalidateQueries({ queryKey: [key, drId] })));
  };

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 640, width: '95vw' }}>
        <DialogBody>
          <ThemedDialogTitle>{outcomes ? 'Cases received' : 'Receive cases'}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!outcomes && (
              <>
                <ScanField label="Scan a tracking number or case" onScan={(n) => void scan(n)} />
                {message && <MessageBar intent="warning" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{message}</MessageBarBody></MessageBar>}
                <ul aria-label="Cases scanned" style={{ margin: 0, paddingLeft: 20 }}>
                  {scanned.map(({ box, from }) => (
                    <li key={box.id}>
                      {box.caseItemNumber} – {box.description} from {from}{' '}
                      <Button size="small" aria-label={`Take ${box.caseItemNumber} off`} onClick={() => setScanned((list) => list.filter((s) => s.box.id !== box.id))}>Remove</Button>
                    </li>
                  ))}
                </ul>
                <Field label="Receiving note"><Input maxLength={500} value={note} onChange={(_, d) => setNote(d.value)} /></Field>
              </>
            )}
            {outcomes && (
              <ul aria-label="Receiving results" style={{ margin: 0, paddingLeft: 20 }}>
                {outcomes.map((o) => <li key={o.number}>{o.number}: {o.text}</li>)}
              </ul>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>{outcomes ? 'Close' : 'Cancel'}</Button>
            {!outcomes && (
              <Button appearance="primary" disabled={scanned.length === 0 || busy} onClick={() => void receiveAll()}>
                Receive {scanned.length} {scanned.length === 1 ? 'case' : 'cases'}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
