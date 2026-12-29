import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Field, Input, MessageBar, MessageBarBody, Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { useAuth } from '../../auth/AuthContext';
import { useUsers } from '../users/users.api';
import { useRoles } from '../users/roles.api';
import { getErrorMessage } from '../../api/errors';
import { useDisasterResponseUsers, useSetDisasterResponseUsers, type DrMember } from './disasterResponses.api';

const useStyles = makeStyles({
  panel: { display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '8px' },
  addRow: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'end' },
  grow: { flexGrow: 1, minWidth: 0 },
  list: { display: 'flex', flexDirection: 'column', gap: '4px' },
  item: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '12px',
    padding: '2px 8px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  flags: { display: 'flex', flexWrap: 'wrap', alignItems: 'center' },
});

const EMAIL = /^[^\s@]+@[^\s@]+$/;

const PERMISSIONS: { key: 'canInventory' | 'canShip' | 'canReceive' | 'canIssue'; label: string }[] = [
  { key: 'canInventory', label: 'Inventory' },
  { key: 'canShip', label: 'Shipping' },
  { key: 'canReceive', label: 'Receiving' },
  { key: 'canIssue', label: 'Issuing' },
];

/**
 * The people on this Disaster Response, by sign-in email, with what each may do here (inventory, shipping, receiving, issuing) and who
 * the DR Lead is. A Lead has every permission and can manage this list; so can an Admin. A user can be on several DRs (add them to
 * each one). Saved on its own, independent of any dialog's Save button.
 */
export function DisasterResponseUsersPanel({ disasterResponseId }: { disasterResponseId: number }) {
  const styles = useStyles();
  const { data, isLoading, isError } = useDisasterResponseUsers(disasterResponseId);
  const save = useSetDisasterResponseUsers();
  const [members, setMembers] = useState<DrMember[]>([]);
  const [draft, setDraft] = useState('');
  const [name, setName] = useState('');
  // Only an Admin may see every user, or create one.
  const { isAdmin } = useAuth();
  const users = useUsers(isAdmin).data ?? [];
  const drOnlyRoles = new Set<string>(['DrUser', ...(useRoles(isAdmin).data ?? []).filter((r) => r.drOnly).map((r) => r.name)]);
  const [dirty, setDirty] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);

  // Land in add mode: the dialog moves focus when it opens, so focus the email box just after that.
  useEffect(() => {
    const timer = setTimeout(() => emailInput.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (data && !dirty) setMembers(data);
  }, [data, dirty]);

  const normalized = draft.trim().toLowerCase();
  const draftValid = EMAIL.test(normalized);
  const existing = users.find((u) => u.email.toLowerCase() === normalized);
  const isNew = isAdmin && draftValid && !existing;
  const change = (email: string, patch: Partial<DrMember>) => {
    setMembers((all) => all.map((m) => (m.email === email ? { ...m, ...patch } : m)));
    setDirty(true);
  };
  const add = () => {
    if (!draftValid) return;
    if (!members.some((m) => m.email === normalized)) {
      setMembers([...members, { email: normalized, name: existing?.displayName ?? name.trim(), isLead: false, canInventory: true, canShip: true, canReceive: true, canIssue: true }].sort((a, b) => a.email.localeCompare(b.email)));
    }
    setDraft('');
    setName('');
    setDirty(true);
  };

  if (isLoading) return <Spinner label="Loading users" />;
  if (isError) return <MessageBar intent="error"><MessageBarBody>Could not load the users for this Disaster Response.</MessageBarBody></MessageBar>;

  return (
    <div className={styles.panel}>
      <Text>
        These DR users can work the equipment screens for this Disaster Response, and only for the Disaster Responses they are on. Tick what each
        person may do here. The DR Lead can do everything and can add and remove people and change their permissions. They also need the DR User role,
        or another role that is DR only, on the Users page. The ticks limit the DR User role; other roles do here what the role allows. Everyone added here is also put on this Disaster Response's staff. An Admin adding an email that has no account yet enters the person's name, which creates it.
      </Text>
      <div className={styles.addRow}>
        <Field label="User email" className={styles.grow} validationMessage={draft && !draftValid ? 'Enter a valid email address' : undefined}>
          <Input
            ref={emailInput}
            value={draft}
            type="email"
            list="dr-user-emails"
            placeholder="name@example.org"
            onChange={(_, d) => setDraft(d.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
        </Field>
        {isNew && (
          <Field label="Name (new user)" className={styles.grow}>
            <Input value={name} maxLength={200} onChange={(_, d) => setName(d.value)} />
          </Field>
        )}
        <Button icon={<AddRegular />} disabled={!draftValid || (isNew && !name.trim())} onClick={add}>Add</Button>
        <datalist id="dr-user-emails">
          {users.filter((u) => drOnlyRoles.has(u.role)).map((u) => <option key={u.id} value={u.email}>{u.displayName}</option>)}
        </datalist>
      </div>
      {members.length === 0 ? (
        <MessageBar intent="info"><MessageBarBody>No DR users are assigned to this Disaster Response.</MessageBarBody></MessageBar>
      ) : (
        <div className={styles.list} role="list" aria-label="Assigned DR users">
          {members.map((m) => (
            <div key={m.email} className={styles.item} role="listitem">
              <Text>{m.name ? `${m.name} (${m.email})` : m.email}</Text>
              <div className={styles.flags}>
                <Checkbox label="DR Lead" checked={m.isLead} onChange={(_, d) => change(m.email, { isLead: Boolean(d.checked) })} aria-label={`${m.email} is DR Lead`} />
                {PERMISSIONS.map((p) => (
                  <Checkbox
                    key={p.key}
                    label={p.label}
                    checked={m.isLead || m[p.key]}
                    disabled={m.isLead}
                    onChange={(_, d) => change(m.email, { [p.key]: Boolean(d.checked) })}
                    aria-label={`${m.email} ${p.label}`}
                  />
                ))}
                <Button
                  appearance="subtle"
                  icon={<DeleteRegular />}
                  aria-label={`Remove ${m.email}`}
                  onClick={() => {
                    setMembers(members.filter((x) => x.email !== m.email));
                    setDirty(true);
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      <div>
        <Button
          appearance="primary"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate({ id: disasterResponseId, members }, { onSuccess: (saved) => { setMembers(saved); setDirty(false); } })}
        >
          Save users
        </Button>
      </div>
    </div>
  );
}
