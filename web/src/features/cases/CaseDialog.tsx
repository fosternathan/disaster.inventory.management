import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { CaseContent, CaseDetail } from '../../api/types';
import { AddToCase } from './AddToCase';
import { CaseContentsCheck } from './CaseContentsCheck';
import { CaseDimensions } from './CaseDimensions';
import { splitContents } from './splitContents';
import { useSetContents } from './cases.api';

const sealText = (c: CaseDetail) => (c.isSealed ? 'Sealed' : 'Open');

/** What is in one case: its dimensions, adding and removing items, sealing it to ship, and opening it to say what is really there. */
export function CaseDialog({ drId, box, canEdit, canSeal = canEdit, onClose }: { drId: number; box: CaseDetail; canEdit: boolean; canSeal?: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState(box);
  const [opening, setOpening] = useState(false);
  const [summary, setSummary] = useState('');
  const [dragged, setDragged] = useState<CaseContent[] | null>(null);
  const [over, setOver] = useState(false);
  const save = useSetContents(drId);
  const inStock = current.status === 'InStock';
  const editable = canEdit && inStock;
  // Something recorded as missing from the case is not in it, so it is never sent as if it were.
  const held = current.items.filter((i) => i.status === 'InStock');
  // Changing what is in a case breaks its seal.
  const change = (itemIds: number[], done: string, sealed = false, after?: () => void) =>
    save.mutate({ caseId: current.id, itemIds, sealed }, { onSuccess: (saved) => { setCurrent(saved); setSummary(done); after?.(); } });
  const add = (items: CaseContent[], after?: () => void) =>
    change([...held, ...items].map((i) => i.id), items.length === 1 ? `${items[0].itemNumber} is now in ${current.itemNumber}.` : `${items.length} are now in ${current.itemNumber}.`, false, after);
  const drop = () => {
    if (dragged && !save.isPending) add(dragged);
    setDragged(null);
    setOver(false);
  };
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: editable && !opening ? 'min(980px, 95vw)' : 640, width: '95vw' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Case ${current.itemNumber}`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>{current.description}. {current.locationName || current.status}. Seal: {sealText(current)}.{current.parentCaseNumber && ` Inside ${current.parentCaseNumber}.`}{current.capacity ? ` Holds ${current.capacity}, has ${held.length}.` : ''}</div>
            {opening ? (
              <CaseContentsCheck drId={drId} box={current} mode="open" showMaintenance onDone={(saved, { out, missing }) => {
                setCurrent(saved);
                setOpening(false);
                setSummary(`Case opened. ${out} ${out === 1 ? 'item is' : 'items are'} now loose in inventory${saved.locationName && ` at ${saved.locationName}`}.${missing ? ` ${missing} marked missing.` : ''}`);
              }} />
            ) : (
              <>
                <CaseDimensions drId={drId} box={current} canEdit={canEdit && current.canResize !== false} onSaved={(saved) => { setCurrent(saved); setSummary('Dimensions saved.'); }} />
                {summary && <MessageBar intent="success" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{summary}</MessageBarBody></MessageBar>}
                {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 16 }}>
                  <section
                    aria-label={`In ${current.itemNumber}`}
                    onDragOver={(e) => { if (dragged) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true); } }}
                    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
                    onDrop={(e) => { e.preventDefault(); drop(); }}
                    style={{
                      display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, padding: 8, borderRadius: 4,
                      border: `2px dashed var(${dragged ? '--colorBrandStroke1' : '--colorNeutralStroke2'})`, background: over ? 'var(--colorBrandBackground2)' : undefined,
                    }}
                  >
                    {dragged && <span>{`Drop here to put ${dragged.length === 1 ? dragged[0].itemNumber : `${dragged.length}`} in ${current.itemNumber}.`}</span>}
                    {current.items.length === 0 && <span>Nothing is in this case.</span>}
                    {current.items.length > 0 && splitContents(current.items).map((g) => (
                      <div key={g.name}>
                        <strong>{`${g.name} (${g.list.length})`}</strong>
                        {g.list.length === 0 && <div>None.</div>}
                        <ul aria-label={`${g.name} in ${current.itemNumber}`} style={{ margin: 0, paddingLeft: 20 }}>
                          {g.list.map((i) => (
                            <li key={i.id}>
                              {i.itemNumber} – {i.description}{i.serialNumber && `, serial ${i.serialNumber}`}{i.status === 'Missing' && ' (missing)'}
                              {editable && i.status === 'InStock' && (
                                <Button size="small" appearance="subtle" aria-label={`Remove ${i.itemNumber} from the case`} disabled={save.isPending}
                                  onClick={() => change(held.filter((x) => x.id !== i.id).map((x) => x.id), `${i.itemNumber} is now loose in inventory.`)}>Remove</Button>
                              )}
                              {i.maintenanceNote && <div><strong>Maintenance:</strong> {i.maintenanceNote}</div>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </section>
                  {editable && <AddToCase drId={drId} box={current} busy={save.isPending} onDrag={(items) => { setDragged(items); if (!items) setOver(false); }} onAdd={add} />}
                </div>
              </>
            )}
          </DialogContent>
          <DialogActions fluid>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            {!opening && editable && held.length > 0 && <Button onClick={() => setOpening(true)}>Open this case</Button>}
            {!opening && editable && current.isSealed && (
              <Button disabled={save.isPending} onClick={() => change(held.map((i) => i.id), `${current.itemNumber} is no longer sealed.`)}>Break the seal</Button>
            )}
            {!opening && canSeal && inStock && !current.isSealed && held.length > 0 && (
              <Button appearance="primary" disabled={save.isPending} onClick={() => change(held.map((i) => i.id), `${current.itemNumber} is sealed and ready to ship.`, true)}>Seal this case</Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
