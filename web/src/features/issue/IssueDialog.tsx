import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option } from '@fluentui/react-components';
import { AddRegular, CameraRegular, DismissRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { InventoryItem, IssueRecord } from '../../api/types';
import { BarcodeScanner } from '../../components/BarcodeScanner';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { cameraAvailable } from '../../offline/camera';
import { enqueueAction, isNetworkError, isOffline } from '../../offline/offlineStore';
import { useAddStaff, useEmailDocument, useIssueItems } from './issue.api';
import { DocumentActions } from './IssueDocument';
import { gapChoices } from './gap';
import { splitAccessories } from '../equipment/accessories';
import { dialogSize } from './issueHelpers';
import { lookUpForIssue } from './lookup';
import type { IssueScreenData } from './useIssueData';

const NOBODY = { firstName: '', lastName: '', memberNumber: '', email: '' };

/** Scan or pick equipment, say who and where it goes, and issue it. A case brings everything in it. */
export function IssueDialog({ drId, data, onClose }: { drId: number; data: IssueScreenData; onClose: () => void }) {
  const issue = useIssueItems(drId);
  const addStaff = useAddStaff(drId);
  const [ids, setIds] = useState<number[]>([]);
  const [scan, setScan] = useState('');
  const [feedback, setFeedback] = useState<{ intent: 'success' | 'warning' | 'info'; text: string } | null>(null);
  const [camera, setCamera] = useState(false);
  const [staffId, setStaffId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState(NOBODY);
  const [wantsEmail, setWantsEmail] = useState(false);
  const [done, setDone] = useState<IssueRecord[] | null>(null);
  const send = useEmailDocument(drId);
  const [locationId, setLocationId] = useState<number | null>(null);
  const [group, setGroup] = useState('');
  const [activity, setActivity] = useState('');
  const [position, setPosition] = useState('');
  const [accessories, setAccessories] = useState('');
  // An item's accessories start ticked; these are the ones taken off.
  const [left, setLeft] = useState<Record<number, string[]>>({});
  const [comments, setComments] = useState('');
  // One id for this request: sending it again (a retry, or the offline queue) cannot issue twice.
  const [requestId] = useState(() => crypto.randomUUID());

  const available = data.items.filter((i) => !data.waitingItems.has(i.id) && i.canModify !== false);
  const picked = ids.map((id) => available.find((i) => i.id === id)).filter((i): i is InventoryItem => !!i);
  // Everything inside a case, however deep.
  const inside = (caseId: number): InventoryItem[] => available.filter((i) => i.parentCaseId === caseId).flatMap((i) => [i, ...inside(i.id)]);
  const withContents = [...new Map([...picked, ...picked.flatMap((i) => inside(i.id))].map((i) => [i.id, i])).values()];
  const needsName = withContents.find((i) => data.types.find((t) => t.id === i.itemTypeId)?.nameRequiredForIssue);
  const chosenPerson = data.people.find((p) => p.id === staffId);
  const { activities, positions, activityRequired } = gapChoices(data.gap, group, activity, position);
  const ready = picked.length > 0 && locationId !== null && group !== '' && (!activityRequired || activity !== '') && (!needsName || staffId !== null);
  // Something on the list can be issued by someone else while the dialog is open: say so rather than let it just disappear.
  const gone = ids.filter((id) => !available.some((i) => i.id === id)).map((id) => data.allItems.find((i) => i.id === id)?.itemNumber ?? String(id));

  const given = (item: InventoryItem) => splitAccessories(item.accessories).filter((a) => !left[item.id]?.includes(a));
  const ticks = (item: InventoryItem, caption: string) => splitAccessories(item.accessories).length > 0 && (
    <div role="group" aria-label={`Accessories for ${item.itemNumber}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', flexShrink: 0, paddingLeft: 16 }}>
      {caption && <span style={{ marginRight: 8 }}>{caption}</span>}
      {splitAccessories(item.accessories).map((name) => (
        <Checkbox
          key={name}
          label={name}
          checked={!left[item.id]?.includes(name)}
          onChange={(_, d) => setLeft((l) => ({ ...l, [item.id]: d.checked ? (l[item.id] ?? []).filter((a) => a !== name) : [...(l[item.id] ?? []), name] }))}
        />
      ))}
    </div>
  );
  const email = chosenPerson?.email ?? '';
  // With no signal the saved copy holds no addresses, only whether there is one.
  const hasEmail = !!email || !!chosenPerson?.hasEmail;
  const emailIt = wantsEmail && hasEmail;

  const add = async (number: string) => {
    if (!number.trim()) return;
    setScan('');
    setFeedback({ intent: 'info', text: `Checking ${number.trim()}…` });
    const latest = await data.lookUp();
    const found = lookUpForIssue(number, { ...latest, waitingItems: data.waitingItems, offline: isOffline() });
    if (!found.item) { setFeedback({ intent: 'warning', text: found.problem }); return; }
    const { item } = found;
    setFeedback({ intent: 'success', text: `${item.itemNumber} ${item.description}: in stock and not assigned to anyone.${isOffline() ? ' Checked against the copy on this device.' : ''}` });
    setIds((current) => (current.includes(item.id) ? current : [...current, item.id]));
  };

  /** Choosing a person fills in the group, activity and position they last had. */
  const choosePerson = (id: number | null) => {
    setStaffId(id);
    const chosen = data.people.find((p) => p.id === id);
    const last = data.records.find((r) => r.staffId === id && r.groupCode);
    if (!chosen || !(last?.groupCode || chosen.groupCode)) return;
    setGroup(last?.groupCode ?? chosen.groupCode ?? '');
    setActivity(last?.activityCode ?? '');
    setPosition(last?.positionCode ?? chosen.positionCode ?? '');
  };

  const submit = () => {
    const dto = {
      itemIds: picked.map((i) => i.id), locationId: locationId!, groupCode: group, activityCode: activity || undefined,
      positionCode: position || undefined, staffId: staffId ?? undefined,
      accessories: accessories.trim(), comments: comments.trim(), requestId,
      itemAccessories: Object.fromEntries(withContents.filter((i) => given(i).length > 0).map((i) => [i.id, given(i)])),
    };
    const keep = () => { enqueueAction({ kind: 'issue', drId, label: picked.map((i) => i.itemNumber).join(', '), ...dto, emailDocument: emailIt }); onClose(); };
    if (isOffline()) { keep(); return; }
    issue.mutate(dto, {
      onSuccess: (records) => { if (!records?.length) return onClose(); setDone(records); if (emailIt) send.mutate(records[0].id); },
      onError: (e) => { if (isNetworkError(e)) keep(); },
    });
  };

  if (done) {
    return (
      <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
        <DialogSurface style={dialogSize}>
          <DialogBody>
            <ThemedDialogTitle>Equipment issued</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span>{done.length === 1 ? '1 item' : `${done.length} items`} issued{done[0].staffName ? ` to ${done[0].staffName}` : ''}: {done.map((r) => r.itemNumber).join(', ')}.</span>
              <DocumentActions drId={drId} recordId={done[0].id} hasPerson={done[0].staffId !== null} email={done[0].staffEmail ?? ''} send={send} />
            </DialogContent>
            <DialogActions><Button appearance="primary" onClick={onClose}>Done</Button></DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={dialogSize}>
        {camera && <BarcodeScanner onClose={() => setCamera(false)} onScan={(value) => { setCamera(false); void add(value); }} />}
        <DialogBody>
          <ThemedDialogTitle>Issue equipment</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {issue.isError && !isNetworkError(issue.error) && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(issue.error)}</MessageBarBody></MessageBar>}
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Field label="Scan or type an item, serial or asset number" style={{ flex: 1, minWidth: 220 }}>
                <Input
                  value={scan}
                  onChange={(_, d) => setScan(d.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(scan); } }}
                  contentAfter={<Button appearance="transparent" size="small" disabled={!scan.trim()} onClick={() => void add(scan)}>Add</Button>}
                />
              </Field>
              {cameraAvailable() && <Button icon={<CameraRegular />} onClick={() => setCamera(true)}>Scan with camera</Button>}
            </div>
            {feedback && <MessageBar intent={feedback.intent} layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{feedback.text}</MessageBarBody></MessageBar>}
            {gone.length > 0 && <MessageBar intent="warning" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{gone.join(', ')} is no longer available and will not be issued.</MessageBarBody></MessageBar>}
            {picked.map((i) => (
              <div key={i.id} style={{ display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ flex: 1 }}>
                    <strong>{i.itemNumber}</strong> {i.description}{i.isCase ? ` (with ${inside(i.id).length} items)` : ''}
                  </span>
                  <Button appearance="subtle" icon={<DismissRegular />} aria-label={`Remove ${i.itemNumber}`} onClick={() => setIds((c) => c.filter((id) => id !== i.id))} />
                </div>
                {ticks(i, '')}
                {inside(i.id).filter((c) => !ids.includes(c.id)).map((c) => <div key={c.id}>{ticks(c, c.itemNumber)}</div>)}
              </div>
            ))}
            {needsName && staffId === null && (
              <MessageBar intent="info" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{needsName.itemNumber} must be issued to a named person.</MessageBarBody></MessageBar>
            )}
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Field label="Person" style={{ flex: 1, minWidth: 220 }} required={!!needsName}>
                <Dropdown
                  value={chosenPerson ? `${chosenPerson.lastName}, ${chosenPerson.firstName}` : ''}
                  selectedOptions={staffId ? [String(staffId)] : []}
                  onOptionSelect={(_, d) => choosePerson(d.optionValue ? Number(d.optionValue) : null)}
                >
                  {!needsName && <Option value="" text="">No named person</Option>}
                  {data.people.map((p) => {
                    const label = `${p.lastName}, ${p.firstName}${p.memberNumber ? ` (${p.memberNumber})` : ''}`;
                    return <Option key={p.id} value={String(p.id)} text={label}>{label}</Option>;
                  })}
                </Dropdown>
              </Field>
              <Button icon={<AddRegular />} disabled={isOffline()} onClick={() => setAdding((a) => !a)}>New person</Button>
            </div>
            {adding && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Field label="First name" required><Input value={person.firstName} onChange={(_, d) => setPerson((p) => ({ ...p, firstName: d.value }))} /></Field>
                <Field label="Last name" required><Input value={person.lastName} onChange={(_, d) => setPerson((p) => ({ ...p, lastName: d.value }))} /></Field>
                <Field label="Member number"><Input value={person.memberNumber} onChange={(_, d) => setPerson((p) => ({ ...p, memberNumber: d.value }))} /></Field>
                <Field label="Email"><Input type="email" value={person.email} onChange={(_, d) => setPerson((p) => ({ ...p, email: d.value }))} /></Field>
                <Button
                  disabled={!person.firstName.trim() || !person.lastName.trim() || addStaff.isPending}
                  onClick={() => addStaff.mutate({ ...person, groupCode: group, positionCode: position }, { onSuccess: (p) => { setStaffId(p.id); setAdding(false); setPerson(NOBODY); } })}
                >
                  Add person
                </Button>
                {addStaff.isError && <MessageBar intent="error" style={{ flexBasis: '100%' }}><MessageBarBody>{getErrorMessage(addStaff.error)}</MessageBarBody></MessageBar>}
              </div>
            )}
            <Checkbox
              checked={emailIt}
              disabled={!hasEmail}
              onChange={(_, d) => setWantsEmail(!!d.checked)}
              style={{ overflowWrap: 'anywhere' }}
              label={!chosenPerson ? 'Email the issue document (choose a person first)'
                : !hasEmail ? 'Email the issue document (no email address on file)'
                  : `Email the issue document to ${email || 'the address on file, once sent'}`}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, flexShrink: 0 }}>
              <Field label="Group" required>
                <Dropdown
                  style={{ minWidth: 0 }}
                  value={data.gap.groups.find((v) => v.code === group)?.name ?? ''}
                  selectedOptions={group ? [group] : []}
                  onOptionSelect={(_, d) => { setGroup(d.optionValue ?? ''); setActivity(''); setPosition(''); }}
                >
                  {data.gap.groups.map((v) => <Option key={v.code} value={v.code} text={v.name}>{v.name}</Option>)}
                </Dropdown>
              </Field>
              <Field label="Activity" required={activityRequired}>
                <Dropdown
                  disabled={!group}
                  style={{ minWidth: 0 }}
                  value={data.gap.activities.find((v) => v.code === activity)?.name ?? ''}
                  selectedOptions={activity ? [activity] : []}
                  onOptionSelect={(_, d) => { setActivity(d.optionValue ?? ''); setPosition(''); }}
                >
                  <Option value="" text="">No activity</Option>
                  {activities.map((v) => <Option key={v.code} value={v.code} text={v.name}>{v.name}</Option>)}
                </Dropdown>
              </Field>
              <Field label="Position">
                <Dropdown
                  disabled={!group}
                  style={{ minWidth: 0 }}
                  value={data.gap.positions.find((v) => v.code === position)?.name ?? ''}
                  selectedOptions={position ? [position] : []}
                  onOptionSelect={(_, d) => setPosition(d.optionValue ?? '')}
                >
                  <Option value="" text="">No position</Option>
                  {positions.map((v) => <Option key={v.code} value={v.code} text={v.name}>{v.name}</Option>)}
                </Dropdown>
              </Field>
            </div>
            <Field label="Location" required>
              <Dropdown
                value={data.locations.find((l) => l.id === locationId)?.name ?? ''}
                selectedOptions={locationId ? [String(locationId)] : []}
                onOptionSelect={(_, d) => setLocationId(d.optionValue ? Number(d.optionValue) : null)}
              >
                {data.locations.map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Other accessories"><Input value={accessories} maxLength={500} onChange={(_, d) => setAccessories(d.value)} /></Field>
            <Field label="Comments"><Input value={comments} maxLength={500} onChange={(_, d) => setComments(d.value)} /></Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!ready || issue.isPending} onClick={submit}>Issue</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
