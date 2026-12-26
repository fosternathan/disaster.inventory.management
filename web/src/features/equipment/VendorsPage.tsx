import { useState } from 'react';
import {
  Badge, Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Spinner, Tooltip,
} from '@fluentui/react-components';
import { AddRegular, EditRegular, StoreMicrosoftRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { UpsertVendor, Vendor } from '../../api/types';
import { useSaveVendor, useVendors } from './equipment.api';
import { useRequiredDr } from './NoCurrentDr';
import { AlsoOnDrs } from './AlsoOnDrs';

const EMPTY: UpsertVendor = { code: '', companyName: '', addressLine1: '', city: '', state: '', zipCode: '', isActive: true };

export function VendorsPage() {
  const { dr, notice } = useRequiredDr();
  const { canEditEquipment } = useAuth();
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useVendors(dr?.id);
  const [editing, setEditing] = useState<{ id?: number; form: UpsertVendor } | null>(null);
  const save = useSaveVendor(dr?.id ?? 0);

  const columns: ColumnDef<Vendor>[] = [
    { id: 'code', accessorFn: (v) => v.code, header: 'Code' },
    { id: 'name', accessorFn: (v) => v.companyName, header: 'Company' },
    { id: 'city', accessorFn: (v) => [v.city, v.state].filter(Boolean).join(', '), header: 'City' },
    { id: 'scope', accessorFn: (v) => (v.disasterResponseId === null ? 'National' : v.disasterResponseId !== dr?.id ? 'Shared with this DR' : v.alsoOnDrIds?.length ? 'This DR and others' : 'This DR'), header: 'Shared' },
    { id: 'active', accessorFn: (v) => (v.isActive ? 'Active' : 'Inactive'), header: 'Status', cell: ({ row }) => <Badge appearance="tint" color={row.original.isActive ? 'success' : 'subtle'}>{row.original.isActive ? 'Active' : 'Inactive'}</Badge> },
    ...(canEditEquipment
      ? [{
          id: 'actions', size: 64, header: '', enableSorting: false, enableColumnFilter: false,
          // National vendors are shared by every DR, so they are not edited from one.
          // One shared from another DR is changed there.
          cell: ({ row }) => row.original.disasterResponseId !== dr?.id ? null : (
            <Tooltip content={`Edit ${row.original.companyName}`} relationship="label">
              <Button appearance="subtle" icon={<EditRegular />} onClick={() => { save.reset(); const v = row.original; setEditing({ id: v.id, form: { code: v.code, companyName: v.companyName, addressLine1: v.addressLine1, city: v.city, state: v.state, zipCode: v.zipCode, isActive: v.isActive, alsoOnDrIds: v.alsoOnDrIds ?? undefined } }); }} />
            </Tooltip>
          ),
        } satisfies ColumnDef<Vendor>]
      : []),
  ];

  const form = editing?.form;
  const set = <K extends keyof UpsertVendor>(key: K, value: UpsertVendor[K]) => setEditing((e) => e && { ...e, form: { ...e.form, [key]: value } });
  const canSave = !!form && form.code.trim().length > 0 && form.companyName.trim().length > 0 && !save.isPending;

  return (
    <div>
      <PageHeader
        title="Vendors"
        icon={<StoreMicrosoftRegular />}
        actions={canEditEquipment && dr && <Button appearance="primary" icon={<AddRegular />} onClick={() => { save.reset(); setEditing({ form: EMPTY }); }}>New vendor</Button>}
      />
      {notice}
      {isLoading && <Spinner label="Loading vendors..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load vendors. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(v) => String(v.id)} initialSorting={[{ id: 'name', desc: false }]} gridId="vendors" fitToColumnSizes exportFileName="vendors.csv" />}

      <Dialog open={!!editing} onOpenChange={(_, d) => !d.open && setEditing(null)}>
        <DialogSurface style={{ width: 'min(560px, 95vw)', maxWidth: 'min(560px, 95vw)' }}>
          <form onSubmit={(e) => { e.preventDefault(); if (canSave && form) save.mutate({ id: editing?.id, dto: { ...form, code: form.code.trim(), companyName: form.companyName.trim() } }, { onSuccess: () => setEditing(null) }); }}>
            <DialogBody>
              <ThemedDialogTitle>{editing?.id === undefined ? 'New vendor' : 'Edit vendor'}</ThemedDialogTitle>
              <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
                {form && (
                  <>
                    <Field label="Code" required><Input value={form.code} maxLength={20} onChange={(_, d) => set('code', d.value)} /></Field>
                    <Field label="Company name" required><Input value={form.companyName} maxLength={200} onChange={(_, d) => set('companyName', d.value)} /></Field>
                    <Field label="Address"><Input value={form.addressLine1 ?? ''} onChange={(_, d) => set('addressLine1', d.value)} /></Field>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                      <Field label="City"><Input value={form.city ?? ''} onChange={(_, d) => set('city', d.value)} /></Field>
                      <Field label="State"><Input value={form.state ?? ''} maxLength={2} onChange={(_, d) => set('state', d.value)} /></Field>
                      <Field label="Zip"><Input value={form.zipCode ?? ''} onChange={(_, d) => set('zipCode', d.value)} /></Field>
                    </div>
                    <AlsoOnDrs ownerDrId={dr?.id ?? null} value={form.alsoOnDrIds ?? []} onChange={(ids) => set('alsoOnDrIds', ids)} />
                    <Checkbox label="Active (offered when adding equipment)" checked={form.isActive} onChange={(_, d) => set('isActive', !!d.checked)} />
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
    </div>
  );
}
