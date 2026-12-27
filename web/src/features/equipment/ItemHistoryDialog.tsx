import { useState } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Spinner, Tab, TabList, Textarea,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { InventoryItem } from '../../api/types';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { useItemHistory, useItemIssues, useItemNoteChange, useItemNotes, useItemPlaces } from './equipment.api';

type Part = 'history' | 'places' | 'issues' | 'notes';

const muted = { color: 'var(--colorNeutralForeground3)' } as const;
const when = (utc: string) => new Date(utc).toLocaleString();

function Entries({ rows, empty, loading, failed }: { rows: React.ReactNode[] | undefined; empty: string; loading: boolean; failed: boolean }) {
  if (loading) return <Spinner label="Loading..." />;
  if (failed) return <MessageBar intent="error"><MessageBarBody>Couldn't load this.</MessageBarBody></MessageBar>;
  if (!rows?.length) return <span>{empty}</span>;
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {rows.map((row, i) => <li key={i} style={{ padding: '8px 0', borderTop: i ? '1px solid var(--colorNeutralStroke2)' : undefined, overflowWrap: 'anywhere' }}>{row}</li>)}
    </ul>
  );
}

/** Everything recorded about one item, across every Disaster Response it has been on. */
export function ItemHistoryDialog({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const drId = item.disasterResponseId;
  const { canEditEquipment } = useAuth();
  const [part, setPart] = useState<Part>('history');
  const history = useItemHistory(drId, item.id);
  const places = useItemPlaces(drId, item.id, part === 'places');
  const issues = useItemIssues(drId, item.id, part === 'issues');
  const notes = useItemNotes(drId, item.id, part === 'notes');
  const change = useItemNoteChange(drId, item.id);
  const [text, setText] = useState('');
  const [maintenance, setMaintenance] = useState(false);
  const openIssue = notes.data ? notes.data.find((n) => n.isMaintenance && !n.resolvedAtUtc)?.text : item.maintenanceNote;

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(720px, 95vw)', maxWidth: 'min(720px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>History of {item.itemNumber}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 320 }}>
            <div>
              <strong>{item.description}</strong>
              <div style={muted}>{[item.serialNumber && `Serial ${item.serialNumber}`, item.assetNumber && `Asset ${item.assetNumber}`].filter(Boolean).join(' · ')}</div>
            </div>
            {openIssue && <div><strong>Current maintenance issue:</strong> {openIssue}</div>}
            <TabList selectedValue={part} onTabSelect={(_, d) => setPart(d.value as Part)} style={{ flexWrap: 'wrap', flexShrink: 0 }}>
              <Tab value="history">Timeline</Tab>
              <Tab value="places">Where it has been</Tab>
              <Tab value="issues">Issued to</Tab>
              <Tab value="notes">Notes</Tab>
            </TabList>
            {part === 'history' && (
              <Entries loading={history.isLoading} failed={history.isError} empty="Nothing is recorded yet."
                rows={history.data?.map((e, i) => (
                  <div key={i}>
                    <strong>{e.what}</strong>
                    {e.drNumber && <span> on DR {e.drNumber}</span>}
                    {e.details && <div>{e.details}</div>}
                    <div style={muted}>{when(e.atUtc)}{e.by && ` by ${e.by}`}</div>
                  </div>
                ))} />
            )}
            {part === 'places' && (
              <Entries loading={places.isLoading} failed={places.isError} empty="It has not been at a location."
                rows={places.data?.map((p, i) => (
                  <div key={i}>
                    <strong>{p.code} – {p.name}</strong>{p.drNumber && ` (DR ${p.drNumber})`}
                    <div style={muted}>From {when(p.atUtc)}</div>
                  </div>
                ))} />
            )}
            {part === 'issues' && (
              <Entries loading={issues.isLoading} failed={issues.isError} empty="It has never been issued."
                rows={issues.data?.map((r, i) => (
                  <div key={i}>
                    <strong>{r.person || 'A function (no named person)'}</strong>
                    {r.memberNumber && ` · member ${r.memberNumber}`}{r.function && ` · ${r.function}`}
                    <div>At {r.issuedAt} on DR {r.drNumber}</div>
                    <div style={muted}>Issued {when(r.issuedAtUtc)} by {r.issuedBy}</div>
                    <div style={muted}>{r.returnedAtUtc ? `Returned ${when(r.returnedAtUtc)} by ${r.returnedBy}` : 'Not returned yet'}</div>
                  </div>
                ))} />
            )}
            {part === 'notes' && (
              <>
                {change.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(change.error)}</MessageBarBody></MessageBar>}
                {canEditEquipment && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <Field label="New note"><Textarea value={text} maxLength={1000} onChange={(_, d) => setText(d.value)} /></Field>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <Checkbox label="It needs maintenance" checked={maintenance} onChange={(_, d) => setMaintenance(!!d.checked)} />
                      <Button appearance="primary" disabled={!text.trim() || change.isPending}
                        onClick={() => change.mutate({ text: text.trim(), isMaintenance: maintenance }, { onSuccess: () => { setText(''); setMaintenance(false); } })}>Add note</Button>
                    </div>
                  </div>
                )}
                <Entries loading={notes.isLoading} failed={notes.isError} empty="No notes yet."
                  rows={notes.data?.map((n) => (
                    <div key={n.id}>
                      {n.isMaintenance && <strong>{n.resolvedAtUtc ? 'Maintenance (fixed): ' : 'Maintenance: '}</strong>}{n.text}
                      <div style={muted}>{when(n.createdAtUtc)} by {n.createdBy} on DR {n.drNumber}{n.resolvedAtUtc && `; fixed by ${n.resolvedBy}`}</div>
                      {canEditEquipment && n.isMaintenance && !n.resolvedAtUtc && <Button size="small" disabled={change.isPending} onClick={() => change.mutate({ fixed: n.id })}>Mark fixed</Button>}
                    </div>
                  ))} />
              </>
            )}
          </DialogContent>
          <DialogActions><Button appearance="primary" onClick={onClose}>Done</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
