import { getErrorMessage } from '../../api/errors';
import { useMemo, useState } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option,
} from '@fluentui/react-components';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { DisasterResponse, UpsertInventoryItem } from '../../api/types';
import { sizeInputs, sizeProblem, toSize, type Sized } from './caseSize';
import { SizeFields } from './SizeFields';
import { splitAccessories } from './accessories';
import { useAccessories, useAddAccessory } from './accessories.api';
import { useInventory, useItemTypes, useLocations, useVendors } from './equipment.api';

const EMPTY: UpsertInventoryItem = { itemNumber: '', itemTypeId: 0, assetNumber: '', serialNumber: '', description: '', manufacturer: '', modelNumber: '', parentCaseId: null, locationId: null, vendorId: null, purchasePrice: null, receivedVia: '', accessories: '' };

interface Props {
  drId: number;
  /** Given when a new item must say which Disaster Response it is for (the All DRs view). */
  drChoices?: DisasterResponse[];
  onDrChange?: (drId: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing; absent when adding. */
  itemId?: number;
  initialValue?: UpsertInventoryItem;
  /** Adding a case: only case types are offered. */
  newCase?: boolean;
  /** The dimensions the case being edited has now. */
  initialSize?: Sized;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpsertInventoryItem) => void;
}

/**
 * Add or edit an item. The case list offers only cases the chosen type may be packed in (the type's valid cases; any case when it has none),
 * and an item packed in a case takes the case's location, so the location picker is hidden then.
 */
export function InventoryItemDialog({ drId, drChoices, onDrChange, open, onOpenChange, itemId, initialValue, newCase, initialSize, isSubmitting, errorMessage, onSubmit }: Props) {
  const [form, setForm] = useState<UpsertInventoryItem>(initialValue ?? EMPTY);
  const [size, setSize] = useState(() => sizeInputs(initialSize));
  const types = useItemTypes();
  const locations = useLocations(drId);
  const vendors = useVendors(drId);
  const inventory = useInventory(drId, { includeWarehouse: true });
  // The ticks and the typed "other" text are kept apart so a comma being typed is not tidied away under the cursor.
  const listed = useAccessories();
  const addAccessory = useAddAccessory();
  // What the item already has is ticked whether or not it is on the shared list.
  const [ticked, setTicked] = useState(() => splitAccessories(form.accessories));
  const [other, setOther] = useState('');
  const choices = [...listed, ...ticked.filter((a) => !listed.includes(a))];
  const accessories = [...new Set([...choices.filter((a) => ticked.includes(a)), ...splitAccessories(other)])].join(', ');
  // Saves what is typed to the shared list, so it is a tick on every item from now on.
  const addToList = async () => {
    try {
      const added: string[] = [];
      for (const name of splitAccessories(other)) added.push(await addAccessory.mutateAsync(name));
      setTicked((t) => [...new Set([...t, ...added])]);
      setOther('');
    } catch {
      // The mutation holds the message.
    }
  };
  const set = <K extends keyof UpsertInventoryItem>(key: K, value: UpsertInventoryItem[K]) => setForm((f) => ({ ...f, [key]: value }));

  const type = types.data?.find((t) => t.id === form.itemTypeId);
  const sizeWrong = type?.isCase ? sizeProblem(size) : '';
  // A case starts with the dimensions of the type chosen; they can then be changed for this case.
  const chooseType = (id: number) => {
    set('itemTypeId', id);
    if (id !== form.itemTypeId) setSize(sizeInputs(types.data?.find((t) => t.id === id)));
  };
  // A case can be packed in a case, but not in itself or in one it already holds.
  const insideThis = (all: { id: number; parentCaseId: number | null }[], id: number) => {
    let at = all.find((i) => i.id === id);
    for (let step = 0; at && step <= all.length; step++) {
      if (at.id === itemId) return true;
      at = all.find((i) => i.id === at!.parentCaseId);
    }
    return false;
  };
  const cases = useMemo(
    () => (inventory.data ?? []).filter((i) => i.isCase && i.status === 'InStock' && i.isActive && !insideThis(inventory.data ?? [], i.id)
      && (!type || type.validCaseTypeIds.length === 0 || type.validCaseTypeIds.includes(i.itemTypeId) || i.itemTypeName === 'CASE-BOX')),
    [inventory.data, type, itemId],
  );
  const canSave = form.itemNumber.trim().length > 0 && form.itemTypeId > 0 && !isSubmitting && !sizeWrong
    && (form.parentCaseId !== null || itemId !== undefined || form.locationId !== null);
  const chosenDr = drChoices?.find((d) => d.id === drId);
  // Cases, locations and vendors belong to one DR, so picks from the previous one are dropped.
  const changeDr = (id: number) => {
    setForm((f) => ({ ...f, parentCaseId: null, locationId: null, vendorId: null }));
    onDrChange?.(id);
  };
  const price = form.purchasePrice === null || form.purchasePrice === undefined ? '' : String(form.purchasePrice);

  return (
    <Dialog open={open} onOpenChange={(_, d) => onOpenChange(d.open)}>
      <DialogSurface style={{ width: 'min(980px, 95vw)', maxWidth: 'min(980px, 95vw)' }}>
        <form onSubmit={(e) => { e.preventDefault(); if (canSave) onSubmit({ ...form, itemNumber: form.itemNumber.trim(), accessories, ...(type?.isCase ? { caseSize: toSize(size) } : {}) }); }}>
          <DialogBody>
            <ThemedDialogTitle>{itemId !== undefined ? 'Edit item' : newCase ? 'New case' : 'New item'}</ThemedDialogTitle>
            <DialogContent className="form-grid">
              {errorMessage && <MessageBar intent="error" className="full"><MessageBarBody>{errorMessage}</MessageBarBody></MessageBar>}
              {drChoices && (
                <Field label="Disaster Response" required className="full">
                  <Dropdown
                    value={chosenDr ? `${chosenDr.drNumber} ${chosenDr.name}` : ''}
                    selectedOptions={[String(drId)]}
                    onOptionSelect={(_, d) => d.optionValue && changeDr(Number(d.optionValue))}
                  >
                    {drChoices.map((d) => <Option key={d.id} value={String(d.id)} text={`${d.drNumber} ${d.name}`}>{d.drNumber} {d.name}</Option>)}
                  </Dropdown>
                </Field>
              )}
              <Field label="Item number" required hint="Unique in this Disaster Response."><Input value={form.itemNumber} maxLength={50} onChange={(_, d) => set('itemNumber', d.value)} /></Field>
              <Field label={newCase ? 'Case type' : 'Type'} required>
                <Dropdown
                  value={type?.name ?? ''}
                  selectedOptions={form.itemTypeId ? [String(form.itemTypeId)] : []}
                  onOptionSelect={(_, d) => chooseType(d.optionValue ? Number(d.optionValue) : 0)}
                >
                  {(types.data ?? []).filter((t) => (t.isActive && (!newCase || t.isCase)) || t.id === form.itemTypeId).map((t) => (
                    <Option key={t.id} value={String(t.id)} text={t.name}>{t.name} – {t.description}</Option>
                  ))}
                </Dropdown>
              </Field>
              {type?.isCase && (
                <div className="full" role="group" aria-label="Dimensions">
                  <SizeFields value={size} onChange={setSize} />
                  <span>{sizeWrong || 'The space inside this case. It starts as its type\'s; change it if this one is different. Left blank, it takes its type\'s.'}</span>
                </div>
              )}
              <Field label="Serial number"><Input value={form.serialNumber ?? ''} maxLength={200} onChange={(_, d) => set('serialNumber', d.value)} /></Field>
              <Field label="Asset number"><Input value={form.assetNumber ?? ''} maxLength={50} onChange={(_, d) => set('assetNumber', d.value)} /></Field>
              <Field label="Description" className="wide" hint={type ? `Left blank it becomes "${type.description}".` : undefined}><Input value={form.description ?? ''} maxLength={100} onChange={(_, d) => set('description', d.value)} /></Field>
              <Field label="Manufacturer"><Input value={form.manufacturer ?? ''} onChange={(_, d) => set('manufacturer', d.value)} /></Field>
              <Field label="Model"><Input value={form.modelNumber ?? ''} onChange={(_, d) => set('modelNumber', d.value)} /></Field>
              {type && (
                <Field label="Packed in case" hint="Choose a case, or leave empty to keep the item loose.">
                  <Dropdown
                    value={cases.find((c) => c.id === form.parentCaseId)?.itemNumber ?? ''}
                    selectedOptions={form.parentCaseId ? [String(form.parentCaseId)] : []}
                    onOptionSelect={(_, d) => set('parentCaseId', d.optionValue ? Number(d.optionValue) : null)}
                  >
                    <Option value="">(loose)</Option>
                    {cases.map((c) => <Option key={c.id} value={String(c.id)} text={c.itemNumber}>{c.itemNumber} – {c.itemTypeName} ({c.locationName})</Option>)}
                  </Dropdown>
                </Field>
              )}
              {form.parentCaseId === null && itemId === undefined && (
                <Field label="Location" required>
                  <Dropdown
                    value={(locations.data ?? []).find((l) => l.id === form.locationId)?.name ?? ''}
                    selectedOptions={form.locationId ? [String(form.locationId)] : []}
                    onOptionSelect={(_, d) => set('locationId', d.optionValue ? Number(d.optionValue) : null)}
                  >
                    {(locations.data ?? []).filter((l) => !l.isLogisticsCenter && !l.dateClosed).map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name}</Option>)}
                  </Dropdown>
                </Field>
              )}
              <Field label="Vendor">
                <Dropdown
                  value={(vendors.data ?? []).find((v) => v.id === form.vendorId)?.companyName ?? ''}
                  selectedOptions={form.vendorId ? [String(form.vendorId)] : []}
                  onOptionSelect={(_, d) => set('vendorId', d.optionValue ? Number(d.optionValue) : null)}
                >
                  <Option value="">(none)</Option>
                  {(vendors.data ?? []).filter((v) => v.isActive || v.id === form.vendorId).map((v) => <Option key={v.id} value={String(v.id)} text={v.companyName}>{v.companyName}</Option>)}
                </Dropdown>
              </Field>
              <Field label="Purchase price"><Input type="number" min={0} step="0.01" value={price} onChange={(_, d) => set('purchasePrice', d.value === '' ? null : Number(d.value))} /></Field>
              <Field label="Accessories" className="full" hint="What goes with this item. These are offered as ticks when it is issued.">
                <div role="group" aria-label="Accessories" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
                  {choices.map((name) => (
                    <Checkbox key={name} label={name} checked={ticked.includes(name)} onChange={(_, d) => setTicked((t) => (d.checked ? [...t, name] : t.filter((a) => a !== name)))} />
                  ))}
                </div>
              </Field>
              <Field label="Other accessories" className="wide" hint="Separate several with commas. Add to the list to offer them on every item."><Input value={other} maxLength={300} onChange={(_, d) => setOther(d.value)} /></Field>
              <div style={{ alignSelf: 'center' }}><Button type="button" disabled={!other.trim() || addAccessory.isPending} onClick={() => void addToList()}>Add to the list</Button></div>
              {addAccessory.isError && <MessageBar intent="error" layout="multiline" className="full"><MessageBarBody>{getErrorMessage(addAccessory.error)}</MessageBarBody></MessageBar>}
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button appearance="primary" type="submit" disabled={!canSave}>Save</Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
