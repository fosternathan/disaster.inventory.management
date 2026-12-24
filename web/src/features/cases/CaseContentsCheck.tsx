import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { ScanField } from '../../components/ScanField';
import { getErrorMessage } from '../../api/errors';
import type { CaseContent, CaseDetail } from '../../api/types';
import { useCandidates, useSetContents } from './cases.api';
import { matchScan } from './matchScan';

/**
 * Says what is in one case. Packing: every item is scanned (or removed, or a new one scanned in), unless the seal was never
 * broken, when the list is only confirmed (a cardboard box has no seal to rely on); the case is then sealed. Opening: every item is scanned as it comes out of the case,
 * which is left empty; anything not scanned becomes missing, once that is confirmed.
 */
export function CaseContentsCheck({ drId, box, mode, showMaintenance, onDone }: {
  drId: number; box: CaseDetail; mode: 'pack' | 'open'; showMaintenance: boolean; onDone: (saved: CaseDetail, counts: { out: number; missing: number }) => void;
}) {
  const packing = mode === 'pack';
  const recorded = box.items.filter((i) => i.status === 'InStock');
  const candidates = useCandidates(drId, box.id);
  const save = useSetContents(drId);
  const [intact, setIntact] = useState(false);
  const [items, setItems] = useState<CaseContent[]>(recorded);
  const [found, setFound] = useState<Set<number>>(() => new Set());
  const [confirmMissing, setConfirmMissing] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>(() => Object.fromEntries(recorded.map((i) => [i.id, i.maintenanceNote])));
  const [message, setMessage] = useState<string | null>(null);
  const [underfilled, setUnderfilled] = useState(false);

  const scan = (number: string) => {
    setMessage(null);
    const held = matchScan(items, number);
    if (held) {
      if (found.has(held.id)) setMessage(`${held.itemNumber} has already been scanned.`);
      setFound((f) => new Set(f).add(held.id));
      setConfirmMissing(false);
      return;
    }
    const extra = matchScan(candidates.data ?? [], number);
    if (!extra) { setMessage(`${number} is not in this case and cannot be added to it.`); return; }
    setItems((list) => [...list, extra]);
    setNotes((n) => ({ ...n, [extra.id]: extra.maintenanceNote }));
    setFound((f) => new Set(f).add(extra.id));
    setMessage(`${extra.itemNumber} was ${packing ? 'added to the case' : 'not recorded in this case; it comes out with the rest'}.${extra.sizeFits === false ? ' By its size it looks too big for this case, so check it.' : ''}`);
  };

  const waiting = packing && !intact ? items.filter((i) => !found.has(i.id)).length : 0;
  const inCase = packing ? items : items.filter((i) => found.has(i.id));
  const lost = items.length - inCase.length;
  const suggested = (candidates.data ?? []).filter((c) => c.sizeFits && !items.some((i) => i.id === c.id));

  // Loose stock on the same shelf of the same kinds as what is being packed.
  const kinds = new Set(items.map((i) => i.typeName).filter(Boolean));
  const left = (candidates.data ?? []).filter((c) => c.loose && kinds.has(c.typeName) && !inCase.some((i) => i.id === c.id)).length;
  const spare = box.spareCases ?? 0;
  const send = () => save.mutate(
    {
      caseId: box.id, itemIds: inCase.map((i) => i.id), sealed: packing, unfoundAreMissing: !packing,
      ...(packing ? {} : { unpack: true }),
      maintenance: showMaintenance ? Object.fromEntries(inCase.map((i) => [i.id, notes[i.id] ?? ''])) : undefined,
    },
    { onSuccess: (saved) => onDone(saved, { out: inCase.length, missing: packing ? 0 : lost }) },
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      {packing && !box.isBox && (
        <Checkbox label="The seal on this case has not been broken" checked={intact}
          onChange={(_, d) => { setIntact(!!d.checked); setItems(recorded); setMessage(null); }} />
      )}
      {!intact && <ScanField label={packing ? 'Scan each item in the case' : 'Scan each item as you take it out'} onScan={scan} />}
      {message && <MessageBar intent="info" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{message}</MessageBarBody></MessageBar>}
      {packing && !intact && suggested.length > 0 && (
        <span>Small enough to go in: {suggested.slice(0, 8).map((c) => c.itemNumber).join(', ')}{suggested.length > 8 ? ` and ${suggested.length - 8} more` : ''}.</span>
      )}
      {candidates.isLoading && <Spinner size="tiny" label="Loading..." />}
      {items.length === 0 && <span>Nothing is in this case.</span>}
      <ul aria-label={`Items in ${box.itemNumber}`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {items.map((i) => (
          <li key={i.id} style={{ borderTop: '1px solid var(--colorNeutralStroke2)', padding: '6px 0', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ flex: 1, minWidth: 180 }}>{i.itemNumber} – {i.description}{i.isCase && ' (a case)'}</span>
            {!intact && <span>{found.has(i.id) ? '✓ Scanned' : 'Not scanned'}</span>}
            {packing && !intact && <Button size="small" aria-label={`Remove ${i.itemNumber}`} onClick={() => setItems((list) => list.filter((x) => x.id !== i.id))}>Remove</Button>}
            {showMaintenance && (
              <Field label={`Maintenance issue for ${i.itemNumber}`} style={{ flexBasis: '100%' }}>
                <Input maxLength={500} value={notes[i.id] ?? ''} onChange={(_, d) => setNotes((n) => ({ ...n, [i.id]: d.value }))} />
              </Field>
            )}
          </li>
        ))}
      </ul>
      {!packing && lost > 0 && (
        <Checkbox label={`${lost} not scanned: not in the case, mark ${lost === 1 ? 'it' : 'them'} missing`} checked={confirmMissing}
          onChange={(_, d) => setConfirmMissing(!!d.checked)} />
      )}
      <div>
        <Button
          appearance="primary"
          disabled={waiting > 0 || (packing && inCase.length === 0) || (!packing && lost > 0 && !confirmMissing) || save.isPending}
          onClick={() => (packing && box.capacity && inCase.length < box.capacity ? setUnderfilled(true) : send())}
        >
          {packing ? `Confirm contents of ${box.itemNumber}` : `Open case ${box.itemNumber}`}
        </Button>
        {waiting > 0 && <span style={{ marginLeft: 8 }}>{waiting} still to scan or remove</span>}
        {packing && inCase.length === 0 && <span style={{ marginLeft: 8 }}>Put at least one item in it.</span>}
      </div>
      {underfilled && (
        <Dialog open onOpenChange={(_, d) => !d.open && setUnderfilled(false)}>
          <DialogSurface>
            <DialogBody>
              <ThemedDialogTitle>Fewer than it holds</ThemedDialogTitle>
              <DialogContent>
                <p>{`${box.itemNumber} holds ${box.capacity} and has ${inCase.length}.`}</p>
                {left > 0 && (
                  <p>{`${left} more that could go in it ${left === 1 ? 'is' : 'are'} still here, with ${spare === 0 ? 'no other empty case of this kind' : `${spare} other empty ${spare === 1 ? 'case' : 'cases'} of this kind`} to send ${left === 1 ? 'it' : 'them'} in.`}</p>
                )}
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setUnderfilled(false)}>Go back</Button>
                <Button appearance="primary" onClick={() => { setUnderfilled(false); send(); }}>Pack it anyway</Button>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </div>
  );
}
