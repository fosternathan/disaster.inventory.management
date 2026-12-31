import { useState } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Spinner, Tab, TabList, Textarea,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { InventoryItem } from '../../api/types';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { SealHistory } from '../cases/SealHistory';
import { useCaseOptions } from '../cases/caseOptions.api';
import { useItemDrs, useItemHistory, useItemIssues, useItemMaintenance, useItemNoteChange, useItemNotes, useItemPlaces } from './equipment.api';

type Part = 'history' | 'places' | 'drs' | 'maintenance' | 'issues' | 'notes' | 'seals';

const muted = { color: 'var(--colorNeutralForeground3)' } as const;
// The API sends UTC times without a zone, which the browser would otherwise take for local time.
const when = (utc: string) => new Date(/(Z|[+-]\d\d:\d\d)$/.test(utc) ? utc : `${utc}Z`).toLocaleString();
const by = (who: string) => (who ? ` by ${who}` : '');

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

/** Marks a problem fixed, after asking what was done. Saying so is optional. */
function MarkFixed({ busy, onFixed }: { busy: boolean; onFixed: (done: string) => void }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState('');
  if (!open) return <Button size="small" disabled={busy} onClick={() => setOpen(true)}>Mark fixed</Button>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
      <Field label="What was done"><Textarea autoFocus value={done} maxLength={500} onChange={(_, d) => setDone(d.value)} /></Field>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button size="small" appearance="primary" disabled={busy} onClick={() => onFixed(done.trim())}>Save as fixed</Button>
        <Button size="small" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
}

/** Everything recorded about one item, across every Disaster Response it has been on. */
export function ItemHistoryDialog({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const drId = item.disasterResponseId;
  const { canEditEquipment } = useAuth();
  const { useSeals } = useCaseOptions();
  const [part, setPart] = useState<Part>('history');
  const history = useItemHistory(drId, item.id);
  const places = useItemPlaces(drId, item.id, part === 'places');
  const drs = useItemDrs(drId, item.id, part === 'drs');
  const maintained = useItemMaintenance(drId, item.id, part === 'maintenance');
  const issues = useItemIssues(drId, item.id, part === 'issues');
  const notes = useItemNotes(drId, item.id, part === 'notes');
  const change = useItemNoteChange(drId, item.id);
  const [text, setText] = useState('');
  const [maintenance, setMaintenance] = useState(false);
  const [problem, setProblem] = useState('');
  // The newest problem still open is the one the item shows.
  const current = maintained.data?.find((m) => !m.ended);
  const known = maintained.data ? current?.problem : item.maintenanceNote;
  const failure = change.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(change.error)}</MessageBarBody></MessageBar>;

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
            {known && <div><strong>Current maintenance issue:</strong> {known}</div>}
            <TabList selectedValue={part} onTabSelect={(_, d) => setPart(d.value as Part)} style={{ flexWrap: 'wrap', flexShrink: 0 }}>
              <Tab value="history">Timeline</Tab>
              <Tab value="places">Locations</Tab>
              <Tab value="drs">Disaster Responses</Tab>
              <Tab value="maintenance">Maintenance</Tab>
              <Tab value="issues">Issues and returns</Tab>
              <Tab value="notes">Notes</Tab>
              {item.isCase && useSeals && canEditEquipment && <Tab value="seals">Seals</Tab>}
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
            {part === 'seals' && <SealHistory drId={drId} caseId={item.id} />}
            {part === 'places' && (
              <Entries loading={places.isLoading} failed={places.isError} empty="It has not been at a location."
                rows={places.data?.map((p, i) => (
                  <div key={i}>
                    <strong>{p.code} – {p.name}</strong>{p.drNumber && ` (DR ${p.drNumber})`}
                    <div style={muted}>From {when(p.atUtc)}{by(p.by)}</div>
                    <div style={muted}>{p.untilUtc ? `Until ${when(p.untilUtc)}${p.then && `, then ${p.then.toLowerCase()}`}` : 'Here now'}</div>
                  </div>
                ))} />
            )}
            {part === 'drs' && (
              <Entries loading={drs.isLoading} failed={drs.isError} empty="It has not been on a Disaster Response."
                rows={drs.data?.map((d, i) => (
                  <div key={i}>
                    <strong>DR {d.drNumber}</strong>
                    <div style={muted}>From {when(d.atUtc)}{by(d.by)}</div>
                    <div style={muted}>{d.untilUtc ? `Until ${when(d.untilUtc)}${by(d.untilBy)}. ${d.ended}` : 'On it now'}</div>
                  </div>
                ))} />
            )}
            {part === 'maintenance' && (
              <>
                {failure}
                {canEditEquipment && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
                    <Field label="New problem" style={{ width: '100%' }}><Textarea value={problem} maxLength={500} onChange={(_, d) => setProblem(d.value)} /></Field>
                    <Button appearance="primary" disabled={!problem.trim() || change.isPending}
                      onClick={() => change.mutate({ text: problem.trim(), isMaintenance: true }, { onSuccess: () => setProblem('') })}>Add problem</Button>
                  </div>
                )}
                <Entries loading={maintained.isLoading} failed={maintained.isError} empty="No problems have been recorded."
                  rows={maintained.data?.map((m) => (
                    <div key={`${m.noteId ?? 'typed'} ${m.atUtc}`}>
                      <strong>{m.problem}</strong>
                      <div style={muted}>Reported {when(m.atUtc)}{by(m.by)}{m.drNumber && ` on DR ${m.drNumber}`}</div>
                      <div style={muted}>{m.endedAtUtc ? `${m.ended} ${when(m.endedAtUtc)}${by(m.endedBy)}` : 'Not fixed yet'}</div>
                      {m.done && <div>What was done: {m.done}</div>}
                      {/* One without a note can be closed only while it is the item's current issue. */}
                      {canEditEquipment && !m.ended && (m.noteId !== null || m === current)
                        && <MarkFixed busy={change.isPending} onFixed={(done) => change.mutate({ fixed: m.noteId, done })} />}
                    </div>
                  ))} />
              </>
            )}
            {part === 'issues' && (
              <Entries loading={issues.isLoading} failed={issues.isError} empty="It has never been issued."
                rows={issues.data?.map((r, i) => (
                  <div key={i}>
                    <strong>{r.person || 'A function (no named person)'}</strong>
                    {r.memberNumber && ` · member ${r.memberNumber}`}{r.function && ` · ${r.function}`}
                    <div>At {r.issuedAt} on DR {r.drNumber}</div>
                    {r.accessories && <div>With: {r.accessories}</div>}
                    {r.comments && <div>{r.comments}</div>}
                    <div style={muted}>Issued {when(r.issuedAtUtc)} by {r.issuedBy}</div>
                    <div style={muted}>{r.returnedAtUtc ? `Returned ${when(r.returnedAtUtc)} by ${r.returnedBy}` : 'Not returned yet'}</div>
                  </div>
                ))} />
            )}
            {part === 'notes' && (
              <>
                {failure}
                {canEditEquipment && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <Field label="New note"><Textarea value={text} maxLength={maintenance ? 500 : 1000} onChange={(_, d) => setText(d.value)} /></Field>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <Checkbox label="It needs maintenance" checked={maintenance} onChange={(_, d) => setMaintenance(!!d.checked)} />
                      <Button appearance="primary" disabled={!text.trim() || (maintenance && text.trim().length > 500) || change.isPending}
                        onClick={() => change.mutate({ text: text.trim(), isMaintenance: maintenance }, { onSuccess: () => { setText(''); setMaintenance(false); } })}>Add note</Button>
                    </div>
                  </div>
                )}
                <Entries loading={notes.isLoading} failed={notes.isError} empty="No notes yet."
                  rows={notes.data?.map((n) => (
                    <div key={n.id}>
                      {n.isMaintenance && <strong>{n.resolvedAtUtc ? 'Maintenance (fixed): ' : 'Maintenance: '}</strong>}{n.text}
                      <div style={muted}>{when(n.createdAtUtc)} by {n.createdBy} on DR {n.drNumber}{n.resolvedAtUtc && `; fixed by ${n.resolvedBy}`}</div>
                      {n.resolution && <div>What was done: {n.resolution}</div>}
                      {canEditEquipment && n.isMaintenance && !n.resolvedAtUtc && <MarkFixed busy={change.isPending} onFixed={(done) => change.mutate({ fixed: n.id, done })} />}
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
