import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { CaseDetail } from '../../api/types';
import { CaseContentsCheck } from './CaseContentsCheck';

const sealText = (c: CaseDetail) => (c.isSealed ? 'Sealed' : 'Open');

/** What is in one case, and opening it to say what is really there. */
export function CaseDialog({ drId, box, canEdit, onClose }: { drId: number; box: CaseDetail; canEdit: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState(box);
  const [opening, setOpening] = useState(false);
  const [summary, setSummary] = useState('');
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
                {current.items.length === 0 && <span>Nothing is in this case.</span>}
                <ul aria-label={`Items in ${current.itemNumber}`} style={{ margin: 0, paddingLeft: 20 }}>
                  {current.items.map((i) => (
                    <li key={i.id}>
                      {i.itemNumber} – {i.description}{i.isCase && ' (a case)'}{i.serialNumber && `, serial ${i.serialNumber}`}
                      {i.maintenanceNote && <div><strong>Maintenance:</strong> {i.maintenanceNote}</div>}
                    </li>
                  ))}
                </ul>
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
