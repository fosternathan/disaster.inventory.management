import { useState } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Radio, RadioGroup, Text,
} from '@fluentui/react-components';
import { ArrowUndoRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { DisasterResponse, UpsertVendor, Vendor } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useLocations, useReturnFromVendor, useSaveVendor, type SentItem } from './equipment.api';

const column = { display: 'flex', flexDirection: 'column', gap: 12 } as const;
const EMPTY: UpsertVendor = { code: '', companyName: '', addressLine1: '', city: '', state: '', zipCode: '', contactName: '', phone: '', email: '', isActive: true };

function DrField({ label, options, value, onChange }: { label: string; options: DisasterResponse[]; value: number; onChange: (id: number) => void }) {
  const text = (d: DisasterResponse) => `${d.drNumber} ${d.name}`;
  const chosen = options.find((d) => d.id === value);
  return (
    <Field label={label} required>
      <Dropdown value={chosen ? text(chosen) : ''} selectedOptions={[String(value)]} onOptionSelect={(_, d) => d.optionValue && onChange(Number(d.optionValue))}>
        {options.map((d) => <Option key={d.id} value={String(d.id)} text={text(d)}>{text(d)}</Option>)}
      </Dropdown>
    </Field>
  );
}

/**
 * Adds or changes a vendor. `center` is Logistics Fulfillment, Full Access or an Admin, who decide whether it is internal and whether
 * equipment can be sent to it. `drs` is given in the All DRs view, where an external vendor must say which DR it is for.
 */
export function VendorDialog({ vendor, dr, drs, center, onClose }: { vendor: Vendor | null; dr: DisasterResponse; drs?: DisasterResponse[]; center: boolean; onClose: () => void }) {
  const [drId, setDrId] = useState(vendor?.disasterResponseId ?? dr.id);
  const save = useSaveVendor(drId);
  const [form, setForm] = useState<UpsertVendor>(() => (vendor ? {
    code: vendor.code, companyName: vendor.companyName, addressLine1: vendor.addressLine1, city: vendor.city, state: vendor.state, zipCode: vendor.zipCode,
    contactName: vendor.contactName, phone: vendor.phone, email: vendor.email, isActive: vendor.isActive,
    ...(center ? { isInternal: vendor.isInternal, canShipTo: vendor.canShipTo } : {}),
  } : { ...EMPTY, ...(center ? { isInternal: false, canShipTo: false } : {}) }));
  const set = <K extends keyof UpsertVendor>(key: K, value: UpsertVendor[K]) => setForm((f) => ({ ...f, [key]: value }));
  const canSave = form.code.trim().length > 0 && form.companyName.trim().length > 0 && !save.isPending;
  // An external vendor already has its DR. Picking one is for a new vendor, or an internal one being made external.
  const picksDr = !!drs && !form.isInternal && (vendor === null || vendor.isInternal);
  const drNumber = vendor?.drNumber ?? drs?.find((d) => d.id === drId)?.drNumber ?? dr.drNumber;
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(560px, 95vw)', maxWidth: 'min(560px, 95vw)' }}>
        <form onSubmit={(e) => { e.preventDefault(); if (canSave) save.mutate({ id: vendor?.id, dto: { ...form, code: form.code.trim(), companyName: form.companyName.trim() } }, { onSuccess: onClose }); }}>
          <DialogBody>
            <ThemedDialogTitle>{vendor ? 'Edit vendor' : 'New vendor'}</ThemedDialogTitle>
            <DialogContent style={column}>
              {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
              {center ? (
                <Field label="Kind of vendor" required>
                  <RadioGroup value={form.isInternal ? 'internal' : 'external'} onChange={(_, d) => set('isInternal', d.value === 'internal')}>
                    <Radio value="internal" label="Internal: every DR can use it" />
                    <Radio value="external" label={picksDr ? 'External: one DR only' : `External: DR ${drNumber} only`} />
                  </RadioGroup>
                </Field>
              ) : <Text>{`This vendor is external: only DR ${drNumber} sees it.`}</Text>}
              {picksDr && <DrField label="Disaster Response" options={drs} value={drId} onChange={setDrId} />}
              <Field label="Code" required><Input value={form.code} maxLength={20} onChange={(_, d) => set('code', d.value)} /></Field>
              <Field label="Company name" required><Input value={form.companyName} maxLength={200} onChange={(_, d) => set('companyName', d.value)} /></Field>
              <Field label="Address"><Input value={form.addressLine1 ?? ''} maxLength={255} onChange={(_, d) => set('addressLine1', d.value)} /></Field>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                <Field label="City"><Input value={form.city ?? ''} maxLength={100} onChange={(_, d) => set('city', d.value)} /></Field>
                <Field label="State"><Input value={form.state ?? ''} maxLength={2} onChange={(_, d) => set('state', d.value)} /></Field>
                <Field label="ZIP code"><Input value={form.zipCode ?? ''} maxLength={10} onChange={(_, d) => set('zipCode', d.value)} /></Field>
                <Field label="Contact name"><Input value={form.contactName ?? ''} maxLength={100} onChange={(_, d) => set('contactName', d.value)} /></Field>
                <Field label="Phone"><Input value={form.phone ?? ''} maxLength={30} onChange={(_, d) => set('phone', d.value)} /></Field>
                <Field label="Email"><Input value={form.email ?? ''} maxLength={320} onChange={(_, d) => set('email', d.value)} /></Field>
              </div>
              {center && <Checkbox label="Equipment can be sent here (offered in Shipping and Receiving)" checked={!!form.canShipTo} onChange={(_, d) => set('canShipTo', !!d.checked)} />}
              <Checkbox label="Active (offered when adding equipment)" checked={form.isActive} onChange={(_, d) => set('isActive', !!d.checked)} />
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={onClose}>Cancel</Button>
              <Button appearance="primary" type="submit" disabled={!canSave}>Save</Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}

/** What was shipped to a vendor, and bringing an item back into stock. `drs` is given in the All DRs view, to choose where it goes. */
export function SentItemsDialog({ vendor, items, dr, drs, canReturn, onClose }: {
  vendor: Vendor; items: SentItem[]; dr: DisasterResponse; drs?: DisasterResponse[]; canReturn: boolean; onClose: () => void;
}) {
  const [item, setItem] = useState<SentItem | null>(null);
  const [drId, setDrId] = useState(dr.id);
  const [locationId, setLocationId] = useState<number | null>(null);
  const save = useReturnFromVendor();
  const locations = (useLocations(drId).data ?? []).filter((l) => !l.dateClosed && (l.isLogisticsCenter || l.disasterResponseId === drId));
  const back = () => { save.reset(); setItem(null); setLocationId(null); };
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(560px, 95vw)', maxWidth: 'min(560px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{item ? `Add ${item.itemNumber} back` : `Sent to ${vendor.companyName}`}</ThemedDialogTitle>
          <DialogContent style={column}>
            {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            {!item && items.length === 0 && <Text>Nothing is there now.</Text>}
            {!item && items.map((i) => (
              <div key={i.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Text>{`${i.itemNumber} ${i.description} (from DR ${i.drNumber})`}</Text>
                {canReturn && <Button size="small" icon={<ArrowUndoRegular />} aria-label={`Add ${i.itemNumber} back`} onClick={() => setItem(i)}>Add back</Button>}
              </div>
            ))}
            {item && drs && <DrField label="Disaster Response" options={drs} value={drId} onChange={(id) => { setDrId(id); setLocationId(null); }} />}
            {item && (
              <Field label={drs ? 'Location' : `Location on DR ${dr.drNumber}, or the warehouse`} required>
                <Dropdown value={locations.find((l) => l.id === locationId)?.name ?? ''} selectedOptions={locationId ? [String(locationId)] : []} onOptionSelect={(_, d) => setLocationId(Number(d.optionValue) || null)}>
                  {locations.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.name}</Option>)}
                </Dropdown>
              </Field>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={item ? back : onClose}>{item ? 'Cancel' : 'Close'}</Button>
            {item && (
              <Button appearance="primary" disabled={!locationId || save.isPending}
                onClick={() => save.mutate({ vendorId: vendor.id, itemIds: [item.id], disasterResponseId: drId, locationId: locationId! }, { onSuccess: back })}>Add it back</Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
