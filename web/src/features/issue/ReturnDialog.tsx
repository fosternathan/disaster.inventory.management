import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option } from '@fluentui/react-components';
import { CameraRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { IssueRecord } from '../../api/types';
import { BarcodeScanner } from '../../components/BarcodeScanner';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { cameraAvailable } from '../../offline/camera';
import { enqueueAction, isNetworkError, isOffline } from '../../offline/offlineStore';
import { useReturnItems } from './issue.api';
import { dialogSize, matchesNumber } from './issueHelpers';
import type { IssueScreenData } from './useIssueData';

/**
 * Takes equipment back. Find it by the person (name or member number), or by scanning the items; everything found is listed and
 * ticked. Legacy: the `Property Return` form, which returns what is out to one person.
 */
export function ReturnDialog({ drId, data, initial, onClose }: { drId: number; data: IssueScreenData; initial?: IssueRecord; onClose: () => void }) {
  const giveBack = useReturnItems(drId);
  const [ticked, setTicked] = useState<Set<number>>(() => new Set(initial ? [initial.id] : []));
  const [listed, setListed] = useState<number[]>(() => (initial ? [initial.id] : []));
  const [find, setFind] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  // Looked for before what is out had loaded.
  const [checking, setChecking] = useState<string[]>([]);
  const [camera, setCamera] = useState(false);
  const [locationId, setLocationId] = useState<number | null>(initial?.locationId ?? null);
  const [comments, setComments] = useState('');

  const stillOut = (records: IssueRecord[]) => records.filter((r) => !r.returnedAtUtc && !data.waitingReturns.has(r.id));
  const out = stillOut(data.records);
  const shown = listed.map((id) => out.find((r) => r.id === id)).filter((r): r is IssueRecord => !!r);
  const chosen = shown.filter((r) => ticked.has(r.id));

  const matches = (records: IssueRecord[], text: string) => {
    const wanted = text.toLowerCase();
    // An item number is the most exact; otherwise it is a member number or part of a name.
    const hits = stillOut(records).filter((r) => matchesNumber(r, wanted));
    return hits.length > 0 ? hits : stillOut(records).filter((r) => r.memberNumber.toLowerCase() === wanted || r.staffName.toLowerCase().includes(wanted));
  };

  const search = async (text: string) => {
    const wanted = text.trim();
    if (!wanted) return;
    setFind('');
    setMessage(null);
    const hits = matches(data.records, wanted);
    if (hits.length > 0) { list(hits); return; }
    // With no signal the saved copy is all there is to go by.
    if (data.recordsLoaded || (isOffline() && data.recordsKnown)) { setMessage(`Nothing is out for ${wanted}.`); return; }
    // Not loaded yet, so it may well be out: wait for the list, or ask for it again if it failed.
    if (checking.includes(wanted)) return;
    setChecking((c) => [...c, wanted]);
    const latest = await data.lookUp();
    setChecking((c) => c.filter((n) => n !== wanted));
    const found = matches(latest.records, wanted);
    if (found.length > 0) { list(found); return; }
    // Several can be waiting, so each adds its answer to the others'.
    const answer = latest.recordsLoaded ? `Nothing is out for ${wanted}.` : `${wanted} could not be checked, because the list of what is out did not load. Check the connection and try again.`;
    setMessage((m) => (m ? `${m} ${answer}` : answer));
  };

  /** Adds records to the list, ticked. */
  const list = (hits: IssueRecord[]) => {
    setListed((c) => [...c, ...hits.map((r) => r.id).filter((id) => !c.includes(id))]);
    setTicked((c) => new Set([...c, ...hits.map((r) => r.id)]));
    setLocationId((c) => c ?? hits[0].locationId);
  };

  const submit = () => {
    const dto = { issueIds: chosen.map((r) => r.id), locationId: locationId!, comments: comments.trim() };
    const keep = () => { enqueueAction({ kind: 'return', drId, label: chosen.map((r) => r.itemNumber).join(', '), ...dto }); onClose(); };
    if (isOffline()) { keep(); return; }
    giveBack.mutate(dto, { onSuccess: onClose, onError: (e) => { if (isNetworkError(e)) keep(); } });
  };

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={dialogSize}>
        {camera && <BarcodeScanner onClose={() => setCamera(false)} onScan={(value) => { setCamera(false); void search(value); }} />}
        <DialogBody>
          <ThemedDialogTitle>Return equipment</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {giveBack.isError && !isNetworkError(giveBack.error) && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(giveBack.error)}</MessageBarBody></MessageBar>}
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Field label="Scan an item, or type a name or member number" style={{ flex: 1, minWidth: 220 }}>
                <Input
                  value={find}
                  onChange={(_, d) => setFind(d.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void search(find); } }}
                  contentAfter={<Button appearance="transparent" size="small" disabled={!find.trim()} onClick={() => void search(find)}>Find</Button>}
                />
              </Field>
              {cameraAvailable() && <Button icon={<CameraRegular />} onClick={() => setCamera(true)}>Scan with camera</Button>}
            </div>
            {checking.length > 0 && <span role="status">Checking {checking.join(', ')}…</span>}
            {message && <MessageBar intent="warning"><MessageBarBody>{message}</MessageBarBody></MessageBar>}
            {shown.map((r) => (
              <Checkbox
                key={r.id}
                label={`${r.itemNumber} – ${r.description}${r.staffName ? ` (${r.staffName})` : ''}${r.accessories ? `. Accessories: ${r.accessories}` : ''}`}
                checked={ticked.has(r.id)}
                onChange={(_, d) => setTicked((c) => { const n = new Set(c); if (d.checked) n.add(r.id); else n.delete(r.id); return n; })}
              />
            ))}
            <Field label="Returned to" required>
              <Dropdown
                value={data.locations.find((l) => l.id === locationId)?.name ?? ''}
                selectedOptions={locationId ? [String(locationId)] : []}
                onOptionSelect={(_, d) => setLocationId(d.optionValue ? Number(d.optionValue) : null)}
              >
                {data.locations.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Comments" hint="Note anything that needs maintenance."><Input value={comments} maxLength={500} onChange={(_, d) => setComments(d.value)} /></Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={chosen.length === 0 || checking.length > 0 || locationId === null || giveBack.isPending} onClick={submit}>
              Return {chosen.length === 1 ? '1 item' : `${chosen.length} items`}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
