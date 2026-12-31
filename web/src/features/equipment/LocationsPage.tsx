import { useState } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Spinner, Textarea, Tooltip,
} from '@fluentui/react-components';
import { AddRegular, BuildingRegular, ChevronDownRegular, ChevronRightRegular, DeleteRegular, EditRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { Dropdown } from '../../components/Dropdown';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { Location, UpsertLocation } from '../../api/types';
import { useDeleteLocation, useLocations, useSaveLocation, useWarehouseAccess } from './equipment.api';
import { useRequiredDr } from './NoCurrentDr';
import { locationTree, type LocationNode } from './locationTree';
import { AlsoOnDrs } from './AlsoOnDrs';
import { CountActions } from './CountActions';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { Option } from '@fluentui/react-components';

const EMPTY: UpsertLocation = { code: '', name: '', isSite: true, addressLine1: '', city: '', state: '', zipCode: '', notes: '', parentLocationId: null, dateOpened: null, dateClosed: null };

function toForm(l: Location): UpsertLocation {
  return {
    code: l.code, name: l.name, isSite: l.isSite, addressLine1: l.addressLine1, addressLine2: l.addressLine2, city: l.city, state: l.state,
    zipCode: l.zipCode, notes: l.notes, parentLocationId: l.parentLocationId, dateOpened: l.dateOpened, dateClosed: l.dateClosed,
    isWarehouse: l.isLogisticsCenter, contactEmail: l.contactEmail ?? '', alsoOnDrIds: l.alsoOnDrIds ?? undefined,
  };
}

export function LocationsPage() {
  const { dr, notice } = useRequiredDr();
  const { canEditEquipment, isAdmin } = useAuth();
  const all = useCurrentDr()?.allSelected ?? false;
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useLocations(dr?.id, isAdmin ? 'all' : 'national');
  const [editing, setEditing] = useState<{ id?: number; form: UpsertLocation; national?: boolean } | null>(null);
  const [deleting, setDeleting] = useState<Location | null>(null);
  // A location is saved and deleted under its own DR, which for an Admin may not be the one chosen.
  const save = useSaveLocation((editing?.id === undefined ? undefined : data?.find((l) => l.id === editing.id)?.disasterResponseId) ?? dr?.id ?? 0);
  const remove = useDeleteLocation(deleting?.disasterResponseId ?? dr?.id ?? 0);

  // Warehouse details are shown and managed by Admins and, while their role has it switched on, Logistics Fulfillment.
  const warehouse = useWarehouseAccess().data?.allowed ?? false;
  // An Admin can change every location; everyone else this DR's own, plus the national ones with warehouse access.
  const canChange = (l: Location) => isAdmin || (l.disasterResponseId === null ? warehouse : l.disasterResponseId === dr?.id);

  const columns: ColumnDef<LocationNode>[] = [
    {
      id: 'name', accessorFn: (l) => l.name, header: 'Location',
      cell: ({ row }) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, paddingLeft: row.depth * 24, fontWeight: row.original.group ? 600 : undefined }}>
          {row.getCanExpand() && (
            <Button appearance="subtle" size="small" aria-expanded={row.getIsExpanded()} icon={row.getIsExpanded() ? <ChevronDownRegular /> : <ChevronRightRegular />}
              aria-label={`${row.getIsExpanded() ? 'Hide' : 'Show'} the locations in ${row.original.name}`} onClick={row.getToggleExpandedHandler()} />
          )}
          {row.original.name}
        </span>
      ),
    },
    { id: 'code', accessorFn: (l) => l.code, header: 'Code' },
    { id: 'dr', accessorFn: (l) => (l.group ? '' : l.drNumber ?? (l.isLogisticsCenter ? 'All DRs' : 'Not on a DR')), header: 'DR' },
    { id: 'parent', accessorFn: (l) => l.parentName ?? '', header: 'Inside' },
    { id: 'address', accessorFn: (l) => [l.city, l.state].filter(Boolean).join(', '), header: 'City' },
    { id: 'kind', accessorFn: (l) => (l.group ? '' : warehouse && l.isLogisticsCenter ? 'Logistics center' : l.disasterResponseId === null ? 'National location' : l.isSite ? 'Site' : 'Storage spot'), header: 'Kind' },
    ...(warehouse ? [{ id: 'warehouse', accessorFn: (l: LocationNode) => (l.isLogisticsCenter && !l.group ? 'Yes' : ''), header: 'Warehouse' } satisfies ColumnDef<LocationNode>] : []),
    { id: 'items', accessorFn: (l) => l.itemCount, header: 'Items', enableColumnFilter: false },
    { id: 'closed', accessorFn: (l) => l.dateClosed ?? '', header: 'Closed', enableColumnFilter: false },
    ...(canEditEquipment
      ? [{
          id: 'actions', size: 100, header: '', enableSorting: false, enableColumnFilter: false,
          cell: ({ row }) => row.original.group || !canChange(row.original) ? null : (
            <div style={{ display: 'flex', gap: 4 }}>
              <Tooltip content={`Edit ${row.original.name}`} relationship="label">
                <Button appearance="subtle" icon={<EditRegular />} onClick={() => { save.reset(); setEditing({ id: row.original.id, form: toForm(row.original), national: row.original.disasterResponseId === null }); }} />
              </Tooltip>
              {(isAdmin || row.original.disasterResponseId !== null) && (
                <Tooltip content={`Delete ${row.original.name}`} relationship="label">
                  <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => { remove.reset(); setDeleting(row.original); }} />
                </Tooltip>
              )}
            </div>
          ),
        } satisfies ColumnDef<LocationNode>]
      : []),
  ];

  const form = editing?.form;
  const set = <K extends keyof UpsertLocation>(key: K, value: UpsertLocation[K]) => setEditing((e) => e && { ...e, form: { ...e.form, [key]: value } });
  const datesValid = !form?.dateOpened || !form?.dateClosed || form.dateClosed >= form.dateOpened;
  const canSave = !!form && form.code.trim().length > 0 && form.code.trim().length <= 8 && form.name.trim().length > 0 && datesValid && !save.isPending;
  // A location sits inside another one on the same DR (a national location inside another national one).
  const editingDrId = editing?.id === undefined ? dr?.id ?? null : (data ?? []).find((l) => l.id === editing.id)?.disasterResponseId ?? null;
  const parents = (data ?? []).filter((l) => l.id !== editing?.id && l.disasterResponseId === editingDrId);

  return (
    <div>
      <PageHeader
        title="Locations"
        icon={<BuildingRegular />}
        actions={dr && (
          <>
            <CountActions drId={dr.id} canStart={!all} />
            {canEditEquipment && <Button appearance="primary" icon={<AddRegular />} onClick={() => { save.reset(); setEditing({ form: EMPTY, national: false }); }}>New location</Button>}
          </>
        )}
      />
      {notice}
      {isLoading && <Spinner label="Loading locations..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load locations. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={locationTree(data)} getSubRows={(l) => l.children} columns={columns} getRowId={(l) => String(l.id)} initialSorting={[]} gridId="location-tree" fitToColumnSizes exportFileName="locations.csv" />}

      <Dialog open={!!editing} onOpenChange={(_, d) => !d.open && setEditing(null)}>
        <DialogSurface style={{ width: 'min(640px, 95vw)', maxWidth: 'min(640px, 95vw)' }}>
          <form onSubmit={(e) => { e.preventDefault(); if (canSave && form) save.mutate({ id: editing?.id, dto: { ...form, isNational: editing?.national || undefined, code: form.code.trim(), name: form.name.trim() } }, { onSuccess: () => setEditing(null) }); }}>
            <DialogBody>
              <ThemedDialogTitle>{editing?.id === undefined ? 'New location' : 'Edit location'}</ThemedDialogTitle>
              <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
                {form && (
                  <>
                    {warehouse && editing?.id === undefined && (
                      <Checkbox
                        checked={!!editing?.national}
                        onChange={(_, d) => setEditing((e) => e && { ...e, national: Boolean(d.checked), form: { ...e.form, isWarehouse: d.checked ? e.form.isWarehouse : false } })}
                        label="Not on a DR (a national location, such as the warehouse)"
                      />
                    )}
                    {warehouse && editing?.national && (
                      <Checkbox
                        checked={!!form.isWarehouse}
                        onChange={(_, d) => set('isWarehouse', Boolean(d.checked))}
                        label="This is where inventory is stored when not deployed on a Disaster Response."
                      />
                    )}
                    {form.isWarehouse && (
                      <Field label="Contact email" hint="Emailed when equipment is recorded as missing.">
                        <Input type="email" maxLength={320} value={form.contactEmail ?? ''} onChange={(_, d) => set('contactEmail', d.value)} />
                      </Field>
                    )}
                    <Field label="Code" required hint="Up to 8 characters; unique in this Disaster Response."><Input value={form.code} maxLength={8} onChange={(_, d) => set('code', d.value)} /></Field>
                    <Field label="Name" required><Input value={form.name} maxLength={200} onChange={(_, d) => set('name', d.value)} /></Field>
                    <Field label="Inside">
                      <Dropdown
                        value={parents.find((p) => p.id === form.parentLocationId)?.name ?? ''}
                        selectedOptions={form.parentLocationId ? [String(form.parentLocationId)] : []}
                        onOptionSelect={(_, d) => set('parentLocationId', d.optionValue ? Number(d.optionValue) : null)}
                      >
                        <Option value="">(none)</Option>
                        {parents.map((p) => <Option key={p.id} value={String(p.id)} text={p.name}>{p.code} – {p.name}</Option>)}
                      </Dropdown>
                    </Field>
                    {!editing?.national && editingDrId !== null && (
                      <AlsoOnDrs ownerDrId={editingDrId} value={form.alsoOnDrIds ?? []} onChange={(ids) => set('alsoOnDrIds', ids)} />
                    )}
                    <Field label="Address"><Input value={form.addressLine1 ?? ''} onChange={(_, d) => set('addressLine1', d.value)} /></Field>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                      <Field label="City"><Input style={{ minWidth: 0 }} input={{ style: { minWidth: 0 } }} value={form.city ?? ''} onChange={(_, d) => set('city', d.value)} /></Field>
                      <Field label="State"><Input style={{ minWidth: 0 }} input={{ style: { minWidth: 0 } }} value={form.state ?? ''} maxLength={2} onChange={(_, d) => set('state', d.value)} /></Field>
                      <Field label="Zip"><Input style={{ minWidth: 0 }} input={{ style: { minWidth: 0 } }} value={form.zipCode ?? ''} onChange={(_, d) => set('zipCode', d.value)} /></Field>
                    </div>
                    <Checkbox label="A site people work from (not a storage spot inside one)" checked={form.isSite} onChange={(_, d) => set('isSite', !!d.checked)} />
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                      <Field label="Opened"><Input type="date" value={form.dateOpened ?? ''} onChange={(_, d) => set('dateOpened', d.value || null)} /></Field>
                      <Field label="Closed" validationMessage={datesValid ? undefined : 'Cannot be before the opened date.'}><Input type="date" value={form.dateClosed ?? ''} onChange={(_, d) => set('dateClosed', d.value || null)} /></Field>
                    </div>
                    <Field label="Notes"><Textarea value={form.notes ?? ''} onChange={(_, d) => set('notes', d.value)} /></Field>
                  </>
                )}
              </DialogContent>
              <DialogActions>
                <Button appearance="secondary" onClick={() => setEditing(null)}>Cancel</Button>
                <Button appearance="primary" type="submit" disabled={!canSave}>Save</Button>
              </DialogActions>
            </DialogBody>
          </form>
        </DialogSurface>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(_, d) => !d.open && setDeleting(null)}>
        <DialogSurface style={{ maxWidth: 'min(480px, 95vw)' }}>
          <DialogBody>
            <ThemedDialogTitle>Delete location</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {remove.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(remove.error)}</MessageBarBody></MessageBar>}
              <span>Delete <strong>{deleting?.name}</strong>? This can't be undone.</span>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setDeleting(null)}>Cancel</Button>
              <Button appearance="primary" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}>Delete</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
