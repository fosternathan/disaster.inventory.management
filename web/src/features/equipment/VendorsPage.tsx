import { useState } from 'react';
import { Badge, Button, MessageBar, MessageBarBody, Spinner, Tooltip } from '@fluentui/react-components';
import { AddRegular, BoxRegular, EditRegular, StoreMicrosoftRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import type { Vendor } from '../../api/types';
import { useCanSeeScreen } from '../../app/useMyScreens';
import { useAuth } from '../../auth/AuthContext';
import { isCenterRole } from '../../auth/roles';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { useCurrentDr } from '../disaster-responses/CurrentDrContext';
import { useSentToVendors, useVendors } from './equipment.api';
import { useRequiredDr } from './NoCurrentDr';
import { SentItemsDialog, VendorDialog } from './VendorDialogs';

/**
 * Every vendor in one list. An internal one is used by every DR; an external one belongs to one DR and only that DR sees it. The center
 * (Logistics Fulfillment, Full Access, Admin) manages the internal ones, says which equipment can be sent to, and brings equipment back.
 */
export function VendorsPage() {
  const { dr, notice } = useRequiredDr();
  const { canEditEquipment, user } = useAuth();
  const currentDr = useCurrentDr();
  // All DRs (Admin and Logistics Fulfillment): the internal vendors and every DR's external ones.
  const all = currentDr?.allSelected ?? false;
  const drs = all ? currentDr?.options : undefined;
  const center = isCenterRole(user);
  const canSeeSent = useCanSeeScreen()('/vendor-returns') && center;
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useVendors(all ? 'all' : dr?.id);
  const sent = useSentToVendors(canSeeSent).data ?? [];
  const [editing, setEditing] = useState<{ vendor: Vendor | null } | null>(null);
  const [showingSent, setShowingSent] = useState<Vendor | null>(null);
  const sentTo = (v: Vendor) => sent.filter((i) => i.vendorId === v.id);
  const canChange = (v: Vendor) => canEditEquipment && (center || !v.isInternal);

  const columns: ColumnDef<Vendor>[] = [
    { id: 'code', accessorFn: (v) => v.code, header: 'Code' },
    { id: 'name', accessorFn: (v) => v.companyName, header: 'Company' },
    { id: 'kind', accessorFn: (v) => (v.isInternal ? 'Internal' : 'External'), header: 'Kind', cell: ({ row }) => <Badge appearance="tint" color={row.original.isInternal ? 'brand' : 'warning'}>{row.original.isInternal ? 'Internal' : 'External'}</Badge> },
    { id: 'dr', accessorFn: (v) => v.drNumber ?? 'All DRs', header: 'DR' },
    { id: 'city', accessorFn: (v) => [v.city, v.state].filter(Boolean).join(', '), header: 'City' },
    { id: 'contact', accessorFn: (v) => [v.contactName, v.phone, v.email].filter(Boolean).join(', '), header: 'Contact' },
    { id: 'ship', accessorFn: (v) => (v.canShipTo ? 'Yes' : ''), header: 'Can send to' },
    { id: 'active', accessorFn: (v) => (v.isActive ? 'Active' : 'Inactive'), header: 'Status', cell: ({ row }) => <Badge appearance="tint" color={row.original.isActive ? 'success' : 'subtle'}>{row.original.isActive ? 'Active' : 'Inactive'}</Badge> },
    ...(canEditEquipment || canSeeSent
      ? [{
          id: 'actions', size: 130, header: '', enableSorting: false, enableColumnFilter: false,
          cell: ({ row }) => {
            const there = sentTo(row.original).length;
            return (
              <div style={{ display: 'flex', gap: 4 }}>
                {canChange(row.original) && (
                  <Tooltip content={`Edit ${row.original.companyName}`} relationship="label">
                    <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditing({ vendor: row.original })} />
                  </Tooltip>
                )}
                {there > 0 && (
                  <Tooltip content={`Equipment sent to ${row.original.companyName}`} relationship="label">
                    <Button appearance="subtle" icon={<BoxRegular />} onClick={() => setShowingSent(row.original)}>{there}</Button>
                  </Tooltip>
                )}
              </div>
            );
          },
        } satisfies ColumnDef<Vendor>]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Vendors"
        icon={<StoreMicrosoftRegular />}
        actions={canEditEquipment && dr && <Button appearance="primary" icon={<AddRegular />} onClick={() => setEditing({ vendor: null })}>New vendor</Button>}
      />
      {notice}
      {isLoading && <Spinner label="Loading vendors..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load vendors. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(v) => String(v.id)} initialSorting={[{ id: 'name', desc: false }]} gridId="vendors" fitToColumnSizes exportFileName="vendors.csv" />}
      {editing && dr && <VendorDialog vendor={editing.vendor} dr={dr} drs={drs} center={center} onClose={() => setEditing(null)} />}
      {showingSent && dr && <SentItemsDialog vendor={showingSent} items={sentTo(showingSent)} dr={dr} drs={drs} canReturn={canEditEquipment} onClose={() => setShowingSent(null)} />}
    </div>
  );
}
