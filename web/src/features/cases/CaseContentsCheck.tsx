import { useRef, useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { ScanField } from '../../components/ScanField';
import { getErrorMessage } from '../../api/errors';
import type { CaseContent, CaseDetail } from '../../api/types';
import { isOffline } from '../../offline/offlineStore';
import { useCandidates, useSetContents } from './cases.api';
import { useCaseOptions } from './caseOptions.api';
import { matchScan } from './matchScan';
import { splitContents } from './splitContents';
import { sizeText } from '../equipment/caseSize';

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
  const { useSeals } = useCaseOptions();
  const [intact, setIntact] = useState(false);
  const [sealNumber, setSealNumber] = useState('');
  const [items, setItems] = useState<CaseContent[]>(recorded);
  const [found, setFound] = useState<Set<number>>(() => new Set());
  const [confirmMissing, setConfirmMissing] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>(() => Object.fromEntries(recorded.map((i) => [i.id, i.maintenanceNote])));
  const [message, setMessage] = useState<string | null>(null);
  const [underfilled, setUnderfilled] = useState(false);
  // Numbers scanned before the items that could be added had loaded.
  const [checking, setChecking] = useState<string[]>([]);
  // Goes up when the list is put back as recorded, so a number still being checked is not added to it.
  const round = useRef(0);

  const scan = async (number: string) => {
    setMessage(null);
    const held = matchScan(items, number);
    if (held) {
      if (found.has(held.id)) setMessage(`${held.itemNumber} has already been scanned.`);
      setFound((f) => new Set(f).add(held.id));
      setConfirmMissing(false);
      return;
    }
    if (candidates.data) { addExtra(candidates.data, number, setMessage); return; }
    // Not known yet, which is no reason to refuse it: wait for the list, or ask for it again if it failed.
    if (checking.includes(number)) return;
    const started = round.current;
    setChecking((list) => [...list, number]);
    const loaded = isOffline() ? undefined : (await candidates.refetch({ cancelRefetch: false })).data;
    if (started !== round.current) return;
    setChecking((list) => list.filter((n) => n !== number));
    // Several can be waiting, so each adds its answer to the others'.
    const say = (text: string) => setMessage((m) => (m ? `${m} ${text}` : text));
    if (loaded) addExtra(loaded, number, say);
    else say(`${number} could not be checked, because the list of items did not load. Check the connection and scan it again.`);
  };

  /** Takes in something scanned that is not recorded in the case, if it is one of the items that can go in it. */
  const addExtra = (list: CaseContent[], number: string, say: (text: string) => void) => {
    const extra = matchScan(list, number);
    if (!extra) { say(`${number} is not in this case and cannot be added to it.`); return; }
    setItems((current) => (current.some((i) => i.id === extra.id) ? current : [...current, extra]));
    setNotes((n) => ({ ...n, [extra.id]: extra.maintenanceNote }));
    setFound((f) => new Set(f).add(extra.id));
    say(`${extra.itemNumber} was ${packing ? 'added to the case' : 'not recorded in this case; it comes out with the rest'}.${extra.sizeFits === false ? ' By its size it looks too big for this case, so check it.' : ''}`);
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
      // Checking what is inside means the old seal was broken, so what closes the case now is a new one.
      ...(packing && useSeals && !intact ? { sealNumber: sealNumber.trim() } : {}),
      maintenance: showMaintenance ? Object.fromEntries(inCase.map((i) => [i.id, notes[i.id] ?? ''])) : undefined,
    },
    { onSuccess: (saved) => onDone(saved, { out: inCase.length, missing: packing ? 0 : lost }) },
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      {packing && sizeText(box) && <span>{`Dimensions: ${sizeText(box)}`}</span>}
      {packing && useSeals && !box.isBox && (
        <Checkbox label={`The seal on this case${box.isSealed && box.sealNumber ? ` (${box.sealNumber})` : ''} has not been broken`} checked={intact}
          onChange={(_, d) => { setIntact(!!d.checked); setItems(recorded); setMessage(null); round.current++; setChecking([]); }} />
      )}
      {!intact && <ScanField label={packing ? 'Scan each item in the case' : 'Scan each item as you take it out'} onScan={(n) => void scan(n)} />}
      {checking.length > 0 && <span role="status">Checking {checking.join(', ')}…</span>}
      {message && <MessageBar intent="info" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{message}</MessageBarBody></MessageBar>}
      {packing && !intact && suggested.length > 0 && (
        <span>Small enough to go in: {suggested.slice(0, 8).map((c) => c.itemNumber).join(', ')}{suggested.length > 8 ? ` and ${suggested.length - 8} more` : ''}.</span>
      )}
      {candidates.isLoading && <Spinner size="tiny" label="Loading..." />}
      {items.length === 0 && <span>Nothing is in this case.</span>}
      {splitContents(items).filter((g) => g.list.length > 0).map((g) => (
      <div key={g.name}>
      <strong>{`${g.name} (${g.list.length})`}</strong>
      <ul aria-label={`${g.name} in ${box.itemNumber}`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {g.list.map((i) => (
          <li key={i.id} style={{ borderTop: '1px solid var(--colorNeutralStroke2)', padding: '6px 0', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ flex: 1, minWidth: 180 }}>{i.itemNumber} – {i.description}</span>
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
      </div>
      ))}
      {!packing && lost > 0 && (
        <Checkbox label={`${lost} not scanned: not in the case, mark ${lost === 1 ? 'it' : 'them'} missing`} checked={confirmMissing}
          onChange={(_, d) => setConfirmMissing(!!d.checked)} />
      )}
      {packing && useSeals && !intact && (
        <Field label="Number of the new seal" hint="Leave it empty if there is no seal, or it has no number.">
          <Input maxLength={40} value={sealNumber} onChange={(_, d) => setSealNumber(d.value)} />
        </Field>
      )}
      <div>
        <Button
          appearance="primary"
          disabled={waiting > 0 || checking.length > 0 || (packing && inCase.length === 0) || (!packing && lost > 0 && !confirmMissing) || save.isPending}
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
