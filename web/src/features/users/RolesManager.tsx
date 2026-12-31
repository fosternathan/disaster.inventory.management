import { useMemo, useState } from 'react';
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
  Option,
  Spinner,
  Switch,
  Text,
  Tooltip,
} from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { useQueryClient } from '@tanstack/react-query';
import { AddRegular, DeleteRegular, EditRegular } from '@fluentui/react-icons';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import { roleLabel } from './users.api';
import { holds, PERMISSIONS, withPermission, useCreateRole, useDeleteRole, useRoleScreens, useRoles, useUpdateRole, type AppRoleDef, type RoleAccess, type SaveRole, type ScreenDef } from './roles.api';

interface RoleDialogProps {
  /** null = adding a role. */
  editing: AppRoleDef | null;
  screens: ScreenDef[];
  /** The built-in roles an added role can work like. */
  bases: AppRoleDef[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSave: (dto: SaveRole) => void;
}

/** Name, description and what the role may do on each screen. The Administrator role is shown read-only. */
export function RoleDialog({ editing, screens, bases, open, onOpenChange, isSubmitting, errorMessage, onSave }: RoleDialogProps) {
  const protectedRole = !!editing?.isProtected;
  const [name, setName] = useState(editing?.name ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [access, setAccess] = useState<RoleAccess>(() => editing?.access ?? bases.find((b) => b.name === 'Viewer')?.access ?? Object.fromEntries(screens.map((s) => [s.key, 'None'])));
  const [worksLike, setWorksLike] = useState(editing?.worksLike ?? 'Viewer');
  // A built-in role is its own; what an added one is limited to follows the one it works like.
  const base = editing?.isBuiltIn ? editing.name : worksLike;
  const [warehouseAccess, setWarehouseAccess] = useState(editing?.warehouseAccess ?? false);
  const [drOnly, setDrOnly] = useState(editing?.drOnly ?? false);
  // The DR user is DR only by definition, and Logistics Fulfillment works every DR.
  const drOnlySwitchable = !protectedRole && base !== 'DrUser' && base !== 'Logistics';
  const warehouseSwitchable = editing?.name === 'Logistics';
  // A built-in role keeps its name.
  const nameLocked = !!editing?.isBuiltIn;
  const canSave = !protectedRole && !isSubmitting && name.trim().length >= 2;

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface style={{ maxWidth: 760, width: 'min(760px, calc(100vw - 32px))' }}>
        <DialogBody>
          <ThemedDialogTitle>{editing ? (protectedRole ? `${editing.name} (protected)` : `Edit ${editing.name}`) : 'Add Role'}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '70vh', overflowY: 'auto', padding: '0 20px 20px 4px' }}>
            {protectedRole && (
              <MessageBar intent="info">
                <MessageBarBody>The Administrator role has every permission and cannot be changed or deleted.</MessageBarBody>
              </MessageBar>
            )}
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <Field label="Name" required hint={nameLocked ? 'Built-in roles keep their names.' : 'At least 2 characters. Each role name must be unique.'}>
              <Input value={name} disabled={nameLocked || protectedRole} maxLength={50} onChange={(_, d) => setName(d.value)} />
            </Field>
            <Field label="Description">
              <Input value={description} disabled={protectedRole} maxLength={500} onChange={(_, d) => setDescription(d.value)} />
            </Field>
            {!nameLocked && (
              <Field label="Works like" hint="Sets the most this role can do. The ticks below take away from it.">
                <Dropdown
                  value={roleLabel(worksLike)}
                  selectedOptions={[worksLike]}
                  onOptionSelect={(_, d) => {
                    if (!d.optionValue) return;
                    setWorksLike(d.optionValue);
                    // A new role starts with that role's ticks; one being changed keeps its own.
                    const start = bases.find((b) => b.name === d.optionValue);
                    if (!editing && start) setAccess(start.access);
                  }}
                >
                  {bases.map((b) => <Option key={b.name} value={b.name}>{roleLabel(b.name)}</Option>)}
                </Dropdown>
              </Field>
            )}
            {base !== 'Logistics' && !protectedRole && (
              <Field hint={base === 'DrUser' ? 'The DR User role is always limited to its own Disaster Responses.' : 'They see only the Disaster Responses they are on, and no warehouses or equipment sent to vendors. Put people on a DR from its Users tab; someone on none sees nothing.'}>
                <Switch label="DR only" checked={drOnly || base === 'DrUser'} disabled={!drOnlySwitchable} onChange={(_, d) => setDrOnly(d.checked)} />
              </Field>
            )}
            {editing && drOnlySwitchable && drOnly && !editing.drOnly && editing.peopleCount > 0 && (
              <MessageBar intent="warning">
                <MessageBarBody>{`${editing.peopleCount} ${editing.peopleCount === 1 ? 'person has' : 'people have'} this role now. When you save, they lose every Disaster Response they are not on.`}</MessageBarBody>
              </MessageBar>
            )}
            {(warehouseSwitchable || protectedRole) && (
              <div>
                <Text weight="semibold">Features</Text>
                <div>
                  <Switch
                    label="Warehouse details on locations (see and change)"
                    checked={protectedRole || warehouseAccess}
                    disabled={protectedRole}
                    onChange={(_, d) => setWarehouseAccess(d.checked)}
                  />
                </div>
              </div>
            )}
            <Text weight="semibold">Access by screen</Text>
            <Text size={200}>Unticking takes something away from the role. A tick cannot give more than the role can do by its nature: a Viewer stays read-only.</Text>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) repeat(4, auto)', gap: '2px 4px', alignItems: 'center', paddingRight: 8 }}>
              <span />
              {PERMISSIONS.map((p) => <Text key={p} size={200} align="center">{p}</Text>)}
              {screens.map((screen) => (
                <div key={screen.key} style={{ display: 'contents' }}>
                  <Text>{screen.name}</Text>
                  {PERMISSIONS.map((p) => (
                    <Checkbox
                      key={p}
                      aria-label={`${p} on ${screen.name}`}
                      disabled={protectedRole}
                      checked={protectedRole || holds(access[screen.key], p)}
                      onChange={(_, d) => setAccess((prev) => ({ ...prev, [screen.key]: withPermission(prev[screen.key], p, !!d.checked) }))}
                    />
                  ))}
                </div>
              ))}
            </div>
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">{protectedRole ? 'Close' : 'Cancel'}</Button>
            </DialogTrigger>
            {!protectedRole && (
              <Button
                appearance="primary"
                disabled={!canSave}
                onClick={() => onSave({ name: name.trim(), description: description.trim(), access, ...(warehouseSwitchable && { warehouseAccess }), ...(drOnlySwitchable && { drOnly }), ...(!nameLocked && { worksLike }) })}
              >
                {editing ? 'Save' : 'Add Role'}
              </Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Admin only: the roles, their access per screen, and the add, change and delete actions. */
export function RolesManager() {
  const roles = useRoles(true);
  const screens = useRoleScreens(true);
  const createRole = useCreateRole();
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AppRoleDef | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const columns = useMemo<ColumnDef<AppRoleDef>[]>(() => [
    {
      id: 'actions',
      size: 110,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => {
        const role = row.original;
        const removable = !role.isProtected && role.peopleCount === 0;
        return (
          <div style={{ display: 'flex', gap: 4 }}>
            <Tooltip content={role.isProtected ? 'View' : 'Edit'} relationship="label">
              <Button size="small" appearance="subtle" aria-label={`${role.isProtected ? 'View' : 'Edit'} ${role.name}`} icon={<EditRegular />} onClick={() => { setActionError(null); setEditing(role); }} />
            </Tooltip>
            <Tooltip
              content={role.isProtected ? 'The Administrator role cannot be deleted' : role.peopleCount > 0 ? 'Give these people another role first' : 'Delete'}
              relationship="label"
            >
              <Button
                size="small"
                appearance="subtle"
                aria-label={`Delete ${role.name}`}
                icon={<DeleteRegular />}
                disabled={!removable}
                onClick={() => {
                  if (!window.confirm(`Delete the ${role.name} role? It cannot be undone.`)) return;
                  setActionError(null);
                  deleteRole.mutate(role.id, {
                    onSuccess: () => setNotice(`${role.name} was deleted.`),
                    onError: (e) => setActionError(getErrorMessage(e, 'The role could not be deleted.')),
                  });
                }}
              />
            </Tooltip>
          </div>
        );
      },
    },
    { accessorKey: 'name', header: 'Role', size: 180 },
    { id: 'type', accessorFn: (r) => (r.isProtected ? 'Protected' : r.isBuiltIn ? 'Built-in' : r.worksLike ? `Added, like ${roleLabel(r.worksLike)}` : 'Added'), header: 'Type', size: 200 },
    { accessorKey: 'peopleCount', header: 'People', size: 90 },
    { id: 'reach', accessorFn: (r) => (r.drOnly ? 'Their DRs only' : 'Every DR'), header: 'Disaster Responses', size: 160 },
    { accessorKey: 'description', header: 'Description', size: 360 },
  ], [deleteRole]);

  if (roles.isLoading || screens.isLoading) return <Spinner label="Loading roles..." />;
  if (roles.isError || screens.isError) {
    return (
      <MessageBar intent="error">
        <MessageBarBody>Roles could not be loaded.</MessageBarBody>
      </MessageBar>
    );
  }

  const save = (dto: SaveRole, role: AppRoleDef | null) => {
    setActionError(null);
    setNotice(null);
    if (role) {
      updateRole.mutate({ id: role.id, dto }, {
        onSuccess: (r) => {
          void queryClient.invalidateQueries({ queryKey: ['warehouse-access'] });
          setEditing(null);
          setNotice(`${r.name} was saved.`);
        },
        onError: (e) => setActionError(getErrorMessage(e, 'The role could not be saved.')),
      });
    } else {
      createRole.mutate({ ...dto, name: dto.name ?? '' }, {
        onSuccess: (r) => {
          setAdding(false);
          setNotice(`${r.name} was added.`);
        },
        onError: (e) => setActionError(getErrorMessage(e, 'The role could not be added.')),
      });
    }
  };

  const bases = (roles.data ?? []).filter((r) => r.isBuiltIn && !r.isProtected);
  const busy = createRole.isPending || updateRole.isPending;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <Text>Roles decide what each person can see and change, screen by screen. The Administrator role is protected.</Text>
        <Button appearance="primary" icon={<AddRegular />} onClick={() => { setNotice(null); setActionError(null); setAdding(true); }}>
          Add Role
        </Button>
      </div>
      {notice && (
        <MessageBar intent="success" style={{ marginBottom: 12 }}>
          <MessageBarBody>{notice}</MessageBarBody>
        </MessageBar>
      )}
      {actionError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>{actionError}</MessageBarBody>
        </MessageBar>
      )}
      {roles.data && (
        <DataTable
          data={roles.data}
          columns={columns}
          getRowId={(item) => String(item.id)}
          initialSorting={[{ id: 'name', desc: false }]}
          gridId="roles"
          exportFileName="roles.csv"
          columnOrder={['actions', 'name', 'type', 'peopleCount', 'reach', 'description']}
        />
      )}

      {adding && screens.data && (
        <RoleDialog editing={null} screens={screens.data} bases={bases} open onOpenChange={(open) => !open && setAdding(false)} isSubmitting={busy} errorMessage={actionError} onSave={(dto) => save(dto, null)} />
      )}
      {editing && screens.data && (
        <RoleDialog editing={editing} screens={screens.data} bases={bases} open onOpenChange={(open) => !open && setEditing(null)} isSubmitting={busy} errorMessage={actionError} onSave={(dto) => save(dto, editing)} />
      )}
    </div>
  );
}
