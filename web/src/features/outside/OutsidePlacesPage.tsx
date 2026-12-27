import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner, Subtitle2, Text } from '@fluentui/react-components';
import { AddRegular, ArrowUndoRegular, BuildingRegular, EditRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useLocations } from '../equipment/equipment.api';
import { useRequiredDr } from '../equipment/NoCurrentDr';
import { useAddPlace, usePlaces, useReturnToDr, useSetListed, useUpdatePlace, type CreatePlace, type OutsidePlace, type PlaceItem } from './outside.api';

const EMPTY: CreatePlace = { code: '', name: '', addressLine1: '', city: '', state: '', zipCode: '', contactName: '', phone: '', email: '' };
const FIELDS: [keyof CreatePlace, string, number][] = [['code', 'Code', 8], ['name', 'Name', 100], ['addressLine1', 'Street', 100], ['city', 'City', 100], ['state', 'State', 2], ['zipCode', 'ZIP code', 10], ['contactName', 'Contact name', 100], ['phone', 'Phone', 30], ['email', 'Email', 320]];
const column = { display: 'flex', flexDirection: 'column', gap: 8 } as const;

function PlaceDialog({ place, onClose }: { place: OutsidePlace | null; onClose: () => void }) {
  const add = useAddPlace();
  const update = useUpdatePlace();
  const save = place ? update : add;
  const [form, setForm] = useState<CreatePlace>(() => (place
    ? Object.fromEntries(Object.keys(EMPTY).map((key) => [key, place[key as keyof CreatePlace] ?? ''])) as unknown as CreatePlace
    : EMPTY));
  const submit = () => (place ? update.mutate({ id: place.id, dto: form }, { onSuccess: onClose }) : add.mutate(form, { onSuccess: onClose }));
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(720px, 95vw)', maxWidth: 'min(720px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{place ? `Edit ${place.name}` : 'New outside place'}</ThemedDialogTitle>
          <DialogContent className="form-grid">
            {save.isError && <MessageBar intent="error" layout="multiline" className="full"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            {FIELDS.map(([key, label, max]) => (
              <Field key={key} label={label} required={key === 'code' || key === 'name'}>
                <Input value={form[key]} maxLength={max} disabled={!!place && key === 'code'} onChange={(_, d) => setForm((f) => ({ ...f, [key]: d.value }))} />
              </Field>
            ))}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!form.code.trim() || !form.name.trim() || save.isPending} onClick={submit}>{place ? 'Save' : 'Add place'}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Brings one item back into the current DR, at the location chosen. */
function BringBackDialog({ drId, drNumber, place, item, onClose }: { drId: number; drNumber: string; place: OutsidePlace; item: PlaceItem; onClose: () => void }) {
  const save = useReturnToDr();
  const locations = (useLocations(drId).data ?? []).filter((l) => !l.dateClosed && (l.isLogisticsCenter || l.disasterResponseId === drId));
  const [locationId, setLocationId] = useState<number | null>(null);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(520px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Add ${item.itemNumber} back to DR ${drNumber}`}</ThemedDialogTitle>
          <DialogContent style={column}>
            {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            <Field label="Location" required>
              <Dropdown value={locations.find((l) => l.id === locationId)?.name ?? ''} selectedOptions={locationId ? [String(locationId)] : []} onOptionSelect={(_, d) => setLocationId(Number(d.optionValue) || null)}>
                {locations.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.name}</Option>)}
              </Dropdown>
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!locationId || save.isPending} onClick={() => save.mutate({ id: place.id, itemIds: [item.id], disasterResponseId: drId, locationId: locationId! }, { onSuccess: onClose })}>Add it back</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/**
 * Chapters, vendors and other places outside any DR. Equipment is shipped to them from Shipping and Receiving, for the ones listed
 * on the DR, and leaves its inventory until someone here adds it back.
 */
export function OutsidePlacesPage() {
  const { dr, notice } = useRequiredDr();
  const places = usePlaces();
  const setListed = useSetListed();
  const [editing, setEditing] = useState<{ place: OutsidePlace | null } | null>(null);
  const [back, setBack] = useState<{ place: OutsidePlace; item: PlaceItem } | null>(null);
  return (
    <div>
      <PageHeader title="Outside Places" icon={<BuildingRegular />} />
      {notice}
      <div style={column}>
        <Text>To send equipment to one, list it on the DR here, then ship a case or box to it from Shipping and Receiving.</Text>
        <div><Button appearance="primary" icon={<AddRegular />} onClick={() => setEditing({ place: null })}>New outside place</Button></div>
        {places.isLoading && <Spinner label="Loading outside places..." />}
        {places.isError && <MessageBar intent="error"><MessageBarBody>Couldn't load the outside places. Is the API running?</MessageBarBody></MessageBar>}
        {setListed.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(setListed.error)}</MessageBarBody></MessageBar>}
        {places.data?.length === 0 && <MessageBar intent="info"><MessageBarBody>No outside places yet.</MessageBarBody></MessageBar>}
        {places.data?.map((p) => (
          <section key={p.id} aria-label={p.name} style={column}>
            <Subtitle2>{p.name}</Subtitle2>
            <Text>{[p.code, p.addressLine1, p.city, p.state, p.zipCode].filter(Boolean).join(', ')}</Text>
            {(p.contactName || p.phone || p.email) && <Text>{[p.contactName, p.phone, p.email].filter(Boolean).join(' · ')}</Text>}
            <div><Button size="small" icon={<EditRegular />} aria-label={`Edit ${p.name}`} onClick={() => setEditing({ place: p })}>Edit</Button></div>
            {dr && <Checkbox label={`Listed on DR ${dr.drNumber}`} checked={p.disasterResponseIds.includes(dr.id)} disabled={setListed.isPending}
              onChange={(_, d) => setListed.mutate({ id: p.id, drId: dr.id, listed: Boolean(d.checked) })} />}
            {p.items.map((i) => (
              <div key={i.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Text>{`${i.itemNumber} ${i.description} (from DR ${i.drNumber})`}</Text>
                {dr && <Button size="small" icon={<ArrowUndoRegular />} aria-label={`Add ${i.itemNumber} back to the DR`} onClick={() => setBack({ place: p, item: i })}>Add back</Button>}
              </div>
            ))}
          </section>
        ))}
      </div>
      {editing && <PlaceDialog place={editing.place} onClose={() => setEditing(null)} />}
      {back && dr && <BringBackDialog drId={dr.id} drNumber={dr.drNumber} place={back.place} item={back.item} onClose={() => setBack(null)} />}
    </div>
  );
}
