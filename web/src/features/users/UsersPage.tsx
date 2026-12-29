import { useCallback, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Option,
  Spinner,
  Tooltip,
} from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { AddRegular, DeleteRegular, EditRegular, PersonAddRegular } from '@fluentui/react-icons';
import { Tab, TabList } from '@fluentui/react-components';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import { RolesManager } from './RolesManager';
import { useRoles } from './roles.api';
import { entraEnabled } from '../../auth/msal';
import { roleLabel, ROLE_LABELS, SIGN_IN_METHOD_LABELS, useCreateUser, useDeleteUser, useUpdateUser, useUsers, type AppUser, type CreateAppUser, type SignInMethod, type UpdateAppUser } from './users.api';
import { Dropdown } from '../../components/Dropdown';

const BUILT_IN_ROLES = Object.keys(ROLE_LABELS);
const SIGN_IN_METHODS = Object.keys(SIGN_IN_METHOD_LABELS) as SignInMethod[];

/** Local date and time, or a dash when the person has never signed in. */
function formatSignIn(value: string | null): string {
  return value ? new Date(value).toLocaleString() : '—';
}

interface UserFormDialogProps {
  /** null = adding a person. */
  editing: AppUser | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (create: CreateAppUser | null, update: UpdateAppUser | null) => void;
}

export function UserFormDialog({ editing, open, onOpenChange, isSubmitting, errorMessage, onSubmit }: UserFormDialogProps) {
  const [email, setEmail] = useState(editing?.email ?? '');
  const [displayName, setDisplayName] = useState(editing?.displayName ?? '');
  const [role, setRole] = useState(editing?.role ?? 'Viewer');
  const roles = [...BUILT_IN_ROLES, ...(useRoles().data ?? []).filter((r) => !r.isBuiltIn).map((r) => r.name)];
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);
  const [sendInvitation, setSendInvitation] = useState(true);
  const [signInMethod, setSignInMethod] = useState<SignInMethod>(editing?.signInMethod ?? 'Email');

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const canSubmit = !!displayName.trim() && (!!editing || emailValid) && !isSubmitting;

  const submit = () => {
    if (editing) {
      onSubmit(null, { displayName: displayName.trim(), role, isActive, signInMethod });
    } else {
      onSubmit({ email: email.trim(), displayName: displayName.trim(), role, isActive, sendInvitation, signInMethod }, null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>{editing ? `Edit ${editing.displayName}` : 'Add User'}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <Field label="Email" required hint={editing ? 'The email address cannot be changed. Remove the user and add them again to change it.' : 'This is the address they sign in with. Email codes are sent here; Microsoft sign-in uses the same address.'}>
              <Input type="email" value={email} disabled={!!editing} onChange={(_, d) => setEmail(d.value)} />
            </Field>
            <Field label="Name" required>
              <Input value={displayName} maxLength={200} onChange={(_, d) => setDisplayName(d.value)} />
            </Field>
            <Field label="Role" required>
              <Dropdown value={roleLabel(role)} selectedOptions={[role]} onOptionSelect={(_, d) => d.optionValue && setRole(d.optionValue)}>
                {roles.map((r) => (
                  <Option key={r} value={r}>{roleLabel(r)}</Option>
                ))}
              </Dropdown>
            </Field>
            <Field
              label="Sign-in method"
              required
              hint={entraEnabled ? undefined : 'Microsoft (Entra ID) sign-in is not available in this environment, so only the email code can be used.'}
            >
              <Dropdown
                value={SIGN_IN_METHOD_LABELS[signInMethod]}
                selectedOptions={[signInMethod]}
                onOptionSelect={(_, d) => d.optionValue && setSignInMethod(d.optionValue as SignInMethod)}
              >
                {SIGN_IN_METHODS.map((m) => (
                  // Microsoft is disabled where Entra ID is not set up, unless this person already has it (so they can still be edited).
                  <Option key={m} value={m} disabled={m !== 'Email' && !entraEnabled && editing?.signInMethod !== m}>
                    {SIGN_IN_METHOD_LABELS[m]}
                  </Option>
                ))}
              </Dropdown>
            </Field>
            <Checkbox label="Active (can sign in)" checked={isActive} onChange={(_, d) => setIsActive(!!d.checked)} />
            {!editing && (
              <Checkbox
                label="Send an invitation email"
                checked={sendInvitation}
                onChange={(_, d) => setSendInvitation(!!d.checked)}
              />
            )}
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            <Button appearance="primary" disabled={!canSubmit} onClick={submit}>
              {editing ? 'Save' : 'Add User'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Admin only: who may sign in, and with which role. */
type UsersView = 'users' | 'roles';

export function UsersPage() {
  const { isAdmin, user: me } = useAuth();
  const [view, setView] = useState<UsersView>('users');
  const { data, isLoading, isError } = useUsers(isAdmin);
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isSelf = useCallback((u: AppUser) => u.email.toLowerCase() === me.email?.toLowerCase(), [me.email]);

  const columns = useMemo<ColumnDef<AppUser>[]>(() => [
    {
      id: 'actions',
      size: 96,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div style={{ display: 'flex', gap: 4 }}>
            <Tooltip content="Edit" relationship="label">
              <Button size="small" appearance="subtle" aria-label={`Edit ${item.displayName}`} icon={<EditRegular />} onClick={() => setEditing(item)} />
            </Tooltip>
            <Tooltip content={isSelf(item) ? 'You cannot remove your own access' : 'Remove'} relationship="label">
              <Button
                size="small"
                appearance="subtle"
                aria-label={`Remove ${item.displayName}`}
                icon={<DeleteRegular />}
                disabled={isSelf(item)}
                onClick={() => {
                  if (!window.confirm(`Remove ${item.displayName} (${item.email})? They will no longer be able to sign in.`)) return;
                  setActionError(null);
                  deleteUser.mutate(item.id, {
                    onSuccess: () => setNotice(`${item.displayName} was removed.`),
                    onError: (e) => setActionError(getErrorMessage(e, 'The user could not be removed.')),
                  });
                }}
              />
            </Tooltip>
          </div>
        );
      },
    },
    { accessorKey: 'displayName', header: 'Name', size: 180 },
    { accessorKey: 'email', header: 'Email', size: 240 },
    { accessorKey: 'role', header: 'Role', size: 140, cell: ({ getValue }) => roleLabel(String(getValue())) },
    { accessorKey: 'signInMethod', header: 'Sign-In Method', size: 200, cell: ({ getValue }) => SIGN_IN_METHOD_LABELS[getValue() as SignInMethod] ?? String(getValue()) },
    { id: 'disasterResponses', accessorFn: (u) => u.disasterResponses ?? '', header: 'Disaster Responses', size: 180 },
    { id: 'status', accessorFn: (u) => (u.isActive ? 'Active' : 'Inactive'), header: 'Status', size: 100 },
    {
      accessorKey: 'lastSignInUtc',
      header: 'Last Sign-In',
      size: 180,
      cell: ({ getValue }) => formatSignIn(getValue() as string | null),
    },
  ], [isSelf, deleteUser]);

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Users" icon={<PersonAddRegular />} />
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Admin access required</MessageBarTitle>
            Switch to the Admin role to manage users.
          </MessageBarBody>
        </MessageBar>
      </div>
    );
  }

  const save = (create: CreateAppUser | null, update: UpdateAppUser | null) => {
    setActionError(null);
    setNotice(null);
    if (create) {
      createUser.mutate(create, {
        onSuccess: ({ user, invitationSent }) => {
          setAdding(false);
          if (invitationSent === true) setNotice(`${user.displayName} was added and sent an invitation at ${user.email}.`);
          else if (invitationSent === false) setNotice(`${user.displayName} was added, but the invitation email could not be sent. Check the email settings, or tell them how to sign in.`);
          else setNotice(`${user.displayName} was added.`);
        },
        onError: (e) => setActionError(getErrorMessage(e, 'The user could not be added.')),
      });
    } else if (update && editing) {
      updateUser.mutate({ id: editing.id, dto: update }, {
        onSuccess: (u) => {
          setEditing(null);
          setNotice(`${u.displayName} was updated.`);
        },
        onError: (e) => setActionError(getErrorMessage(e, 'The user could not be saved.')),
      });
    }
  };

  const busy = createUser.isPending || updateUser.isPending;

  return (
    <div>
      <PageHeader title="Users" icon={<PersonAddRegular />} />
      <TabList selectedValue={view} onTabSelect={(_, d) => setView(d.value as UsersView)} style={{ marginBottom: 16 }}>
        <Tab value="users">Users</Tab>
        <Tab value="roles">Roles</Tab>
      </TabList>
      {view === 'roles' && <RolesManager />}
      {view === 'users' && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
          <Button appearance="primary" icon={<AddRegular />} onClick={() => { setNotice(null); setActionError(null); setAdding(true); }}>
            Add User
          </Button>
        </div>
      )}
      {view === 'users' && notice && (
        <MessageBar intent="success" style={{ marginBottom: 12 }}>
          <MessageBarBody>{notice}</MessageBarBody>
        </MessageBar>
      )}
      {view === 'users' && actionError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>{actionError}</MessageBarBody>
        </MessageBar>
      )}
      {view === 'users' && isLoading && <Spinner label="Loading users..." />}
      {view === 'users' && isError && (
        <MessageBar intent="error">
          <MessageBarBody>Users could not be loaded.</MessageBarBody>
        </MessageBar>
      )}
      {view === 'users' && data && (
        <DataTable
          data={data}
          columns={columns}
          getRowId={(item) => String(item.id)}
          initialSorting={[{ id: 'displayName', desc: false }]}
          gridId="users"
          exportFileName="users.csv"
          columnOrder={['actions', 'displayName', 'email', 'role', 'signInMethod', 'disasterResponses', 'status', 'lastSignInUtc']}
        />
      )}

      {adding && (
        <UserFormDialog editing={null} open onOpenChange={(open) => !open && setAdding(false)} isSubmitting={busy} errorMessage={actionError} onSubmit={save} />
      )}
      {editing && (
        <UserFormDialog editing={editing} open onOpenChange={(open) => !open && setEditing(null)} isSubmitting={busy} errorMessage={actionError} onSubmit={save} />
      )}
    </div>
  );
}
