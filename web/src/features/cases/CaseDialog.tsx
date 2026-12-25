import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Option } from '@fluentui/react-components';
import { AddRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { CaseDetail } from '../../api/types';
import { CaseContentsCheck } from './CaseContentsCheck';
import { useCandidates, useSetContents } from './cases.api';

const sealText = (c: CaseDetail) => (c.isSealed ? 'Sealed' : 'Open');

/** Picks something loose on the same shelf (or recorded as missing) to put in the case. */
function AddItem({ drId, box, busy, onAdd }: { drId: number; box: CaseDetail; busy: boolean; onAdd: (id: number, label: string) => void }) {
  const candidates = useCandidates(drId, box.id);
  const [chosen, setChosen] = useState<number | null>(null);
  const list = (candidates.data ?? []).filter((c) => !box.items.some((i) => i.id === c.id));
  const picked = list.find((c) => c.id === chosen);
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
      <Field label="Add an item" style={{ flex: '1 1 220px' }} hint={candidates.data && list.length === 0 ? 'Nothing loose at this location fits this case.' : undefined}>
        <Dropdown style={{ minWidth: 0 }} value={picked ? `${picked.itemNumber} – ${picked.description}` : ''} selectedOptions={chosen ? [String(chosen)] : []}
          onOptionSelect={(_, d) => setChosen(Number(d.optionValue) || null)}>
          {list.map((c) => <Option key={c.id} value={String(c.id)} text={`${c.itemNumber} – ${c.description}`}>{`${c.itemNumber} – ${c.description}`}</Option>)}
        </Dropdown>
      </Field>
      <Button icon={<AddRegular />} disabled={!picked || busy} onClick={() => { onAdd(picked!.id, picked!.itemNumber); setChosen(null); }}>Add to case</Button>
    </div>
  );
}

/** What is in one case: adding and removing items, and opening it to say what is really there. */
export function CaseDialog({ drId, box, canEdit, onClose }: { drId: number; box: CaseDetail; canEdit: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState(box);
  const [opening, setOpening] = useState(false);
  const [summary, setSummary] = useState('');
  const save = useSetContents(drId);
  const editable = canEdit && current.status === 'InStock';
  // Changing what is in a case breaks its seal.
  const change = (itemIds: number[], done: string) =>
    save.mutate({ caseId: current.id, itemIds, sealed: false }, { onSuccess: (saved) => { setCurrent(saved); setSummary(done); } });
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 640, width: '95vw' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Case ${current.itemNumber}`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>{current.description}. {current.locationName || current.status}. Seal: {sealText(current)}.{current.parentCaseNumber && ` Inside ${current.parentCaseNumber}.`}</div>
            {opening ? (
              <CaseContentsCheck drId={drId} box={current} mode="open" showMaintenance onDone={(saved, { out, missing }) => {
                setCurrent(saved);
                setOpening(false);
                setSummary(`Case opened. ${out} ${out === 1 ? 'item is' : 'items are'} now loose in inventory${saved.locationName && ` at ${saved.locationName}`}.${missing ? ` ${missing} marked missing.` : ''}`);
              }} />
            ) : (
              <>
                {summary && <MessageBar intent="success" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{summary}</MessageBarBody></MessageBar>}
                {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
                {current.items.length === 0 && <span>Nothing is in this case.</span>}
                <ul aria-label={`Items in ${current.itemNumber}`} style={{ margin: 0, paddingLeft: 20 }}>
                  {current.items.map((i) => (
                    <li key={i.id}>
                      {i.itemNumber} – {i.description}{i.isCase && ' (a case)'}{i.serialNumber && `, serial ${i.serialNumber}`}
                      {editable && (
                        <Button size="small" appearance="subtle" aria-label={`Remove ${i.itemNumber} from the case`} disabled={save.isPending}
                          onClick={() => change(current.items.filter((x) => x.id !== i.id).map((x) => x.id), `${i.itemNumber} is now loose in inventory.`)}>Remove</Button>
                      )}
                      {i.maintenanceNote && <div><strong>Maintenance:</strong> {i.maintenanceNote}</div>}
                    </li>
                  ))}
                </ul>
                {editable && <AddItem drId={drId} box={current} busy={save.isPending} onAdd={(id, label) => change([...current.items.map((i) => i.id), id], `${label} is now in ${current.itemNumber}.`)} />}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            {!opening && canEdit && current.status === 'InStock' && current.items.length > 0 && <Button appearance="primary" onClick={() => setOpening(true)}>Open this case</Button>}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
