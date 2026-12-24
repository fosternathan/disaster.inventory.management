import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import type { VendorReturn } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useLocations, useVendors } from '../equipment/equipment.api';
import { useCreateReturn, useReturnOptions, useSetReturnTracking, useUndoReturn } from './vendorReturns.api';

const wide = { width: 'min(720px, 96vw)', maxWidth: 'min(720px, 96vw)' } as const;
const column = { display: 'flex', flexDirection: 'column', gap: 12 } as const;

/** Today in this device's time zone, as a date input wants it. */
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

const Failure = ({ error }: { error: unknown }) => <MessageBar intent="error"><MessageBarBody>{getErrorMessage(error)}</MessageBarBody></MessageBar>;

/** Choose the vendor, then what is going back to them and how. A case goes whole. */
export function NewReturnDialog({ drId, onClose }: { drId: number; onClose: () => void }) {
  const options = useReturnOptions(drId);
  const vendors = useVendors(drId).data ?? [];
  const create = useCreateReturn(drId);
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [method, setMethod] = useState('');
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState('');
  const [picked, setPicked] = useState<Record<number, string>>({});

  const methods = options.data?.methods ?? [];
  const items = (options.data?.items ?? []).filter((i) => vendorId !== null && (i.vendorId === vendorId || i.vendorId === null));
  const chosen = items.filter((i) => i.id in picked);
  const needsTracking = method === 'FedExOnline' && chosen.some((i) => !picked[i.id].trim());

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={wide}>
        <DialogBody>
          <ThemedDialogTitle>Return to vendor</ThemedDialogTitle>
          <DialogContent style={column}>
            {create.isError && <Failure error={create.error} />}
            {options.isError && <Failure error={options.error} />}
            <Field label="Vendor" required>
              <Dropdown value={vendors.find((v) => v.id === vendorId)?.companyName ?? ''} selectedOptions={vendorId ? [String(vendorId)] : []}
                onOptionSelect={(_, d) => { setVendorId(d.optionValue ? Number(d.optionValue) : null); setPicked({}); }}>
                {vendors.map((v) => <Option key={v.id} value={String(v.id)} text={v.companyName}>{v.companyName}</Option>)}
              </Dropdown>
            </Field>
            <Field label="How it is going back" required>
              <Dropdown value={methods.find((m) => m.code === method)?.name ?? ''} selectedOptions={method ? [method] : []}
                onOptionSelect={(_, d) => setMethod(d.optionValue ?? '')}>
                {methods.map((m) => <Option key={m.code} value={m.code} text={m.name}>{m.name}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Ship date" required hint="Within 10 days of today."><Input type="date" value={date} onChange={(_, d) => setDate(d.value)} /></Field>
            <Field label="Reason"><Input value={reason} maxLength={500} onChange={(_, d) => setReason(d.value)} /></Field>
            {options.isLoading && <Spinner label="Loading..." />}
            {vendorId !== null && !options.isLoading && items.length === 0 && <span>Nothing from this vendor is on the shelf.</span>}
            {items.map((i) => (
              <div key={i.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Checkbox
                  disabled={!!i.blocker}
                  label={`${i.itemNumber} – ${i.description}${i.isCase ? ` (${i.contentCount} items)` : ''}${i.blocker ? `. ${i.blocker}` : ''}`}
                  checked={i.id in picked}
                  onChange={(_, d) => setPicked((p) => { const n = { ...p }; if (d.checked) n[i.id] = ''; else delete n[i.id]; return n; })}
                />
                {i.id in picked && (
                  <Field label={`Tracking number for ${i.itemNumber}`}>
                    <Input value={picked[i.id]} maxLength={60} onChange={(_, d) => setPicked((p) => ({ ...p, [i.id]: d.value }))} />
                  </Field>
                )}
              </div>
            ))}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!vendorId || !method || !date || chosen.length === 0 || needsTracking || create.isPending}
              onClick={() => create.mutate(
                { vendorId: vendorId!, methodCode: method, shipDate: date, reason: reason.trim(), lines: chosen.map((i) => ({ itemId: i.id, trackingNumber: picked[i.id].trim() })) },
                { onSuccess: onClose },
              )}>
              Return
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function TrackingDialog({ drId, record, onClose }: { drId: number; record: VendorReturn; onClose: () => void }) {
  const save = useSetReturnTracking(drId);
  const [tracking, setTracking] = useState(record.trackingNumber);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>Tracking number for {record.itemNumber}</ThemedDialogTitle>
          <DialogContent style={column}>
            {save.isError && <Failure error={save.error} />}
            <Field label="Tracking number"><Input value={tracking} maxLength={60} onChange={(_, d) => setTracking(d.value)} /></Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={save.isPending} onClick={() => save.mutate({ id: record.id, trackingNumber: tracking.trim() }, { onSuccess: onClose })}>Save</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function UndoDialog({ drId, record, onClose }: { drId: number; record: VendorReturn; onClose: () => void }) {
  const undo = useUndoReturn(drId);
  const locations = (useLocations(drId).data ?? []).filter((l) => !l.dateClosed && !l.isLogisticsCenter);
  const [locationId, setLocationId] = useState<number | null>(null);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>Undo the return of {record.itemNumber}</ThemedDialogTitle>
          <DialogContent style={column}>
            {undo.isError && <Failure error={undo.error} />}
            <span>It goes back in stock, with its contents if it is a case.</span>
            <Field label="Put it back at" required>
              <Dropdown value={locations.find((l) => l.id === locationId)?.name ?? ''} selectedOptions={locationId ? [String(locationId)] : []}
                onOptionSelect={(_, d) => setLocationId(d.optionValue ? Number(d.optionValue) : null)}>
                {locations.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name}</Option>)}
              </Dropdown>
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={locationId === null || undo.isPending} onClick={() => undo.mutate({ id: record.id, locationId: locationId! }, { onSuccess: onClose })}>Undo return</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
