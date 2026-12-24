import { useState } from 'react';
import { Button, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { AddRegular, ArrowUndoRegular, BarcodeScannerRegular, DismissRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import type { VendorReturn } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { useRequiredDr } from '../equipment/NoCurrentDr';
import { NewReturnDialog, TrackingDialog, UndoDialog } from './ReturnDialogs';
import { useReturnOptions, useVendorReturns } from './vendorReturns.api';

/** What has gone back to vendors from this DR. */
function ReturnsWorkspace({ drId }: { drId: number }) {
  const { canEditEquipment } = useAuth();
  const returns = useVendorReturns(drId);
  const methods = useReturnOptions(drId).data?.methods ?? [];
  const [dialog, setDialog] = useState<{ type: 'new' } | { type: 'tracking' | 'undo'; record: VendorReturn } | null>(null);

  const columns: ColumnDef<VendorReturn>[] = [
    { id: 'item', accessorFn: (r) => r.itemNumber, header: 'Item' },
    { id: 'case', accessorFn: (r) => r.caseNumber, header: 'In case' },
    { id: 'type', accessorFn: (r) => r.itemType, header: 'Type' },
    { id: 'serial', accessorFn: (r) => r.serialNumber, header: 'Serial number' },
    { id: 'vendor', accessorFn: (r) => r.vendorName, header: 'Vendor' },
    { id: 'method', accessorFn: (r) => methods.find((m) => m.code === r.methodCode)?.name ?? r.methodCode, header: 'Method' },
    { id: 'tracking', accessorFn: (r) => r.trackingNumber, header: 'Tracking number' },
    { id: 'returned', accessorFn: (r) => r.returnedAtUtc, header: 'Returned', cell: ({ row }) => new Date(row.original.returnedAtUtc).toLocaleDateString(), enableColumnFilter: false },
    { id: 'reason', accessorFn: (r) => r.reason, header: 'Reason' },
    ...(canEditEquipment ? [{
      id: 'actions', size: 104, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => (
        <span style={{ display: 'inline-flex' }}>
          <Button appearance="subtle" aria-label={`Tracking number for ${row.original.itemNumber}`} icon={<BarcodeScannerRegular />} onClick={() => setDialog({ type: 'tracking', record: row.original })} />
          <Button appearance="subtle" aria-label={`Undo return of ${row.original.itemNumber}`} icon={<DismissRegular />} onClick={() => setDialog({ type: 'undo', record: row.original })} />
        </span>
      ),
    } satisfies ColumnDef<VendorReturn>] : []),
  ];

  return (
    <>
      {canEditEquipment && (
        <div style={{ marginBottom: 8 }}>
          <Button appearance="primary" icon={<AddRegular />} onClick={() => setDialog({ type: 'new' })}>Return to vendor</Button>
        </div>
      )}
      {returns.isLoading && <Spinner label="Loading returns..." />}
      {returns.isError && <MessageBar intent="error"><MessageBarBody>Couldn't load vendor returns. Is the API running?</MessageBarBody></MessageBar>}
      {!returns.isLoading && !returns.isError && (
        <DataTable updatedAt={returns.dataUpdatedAt} isRefreshing={returns.isFetching} data={returns.data ?? []} columns={columns} getRowId={(r) => String(r.id)}
          initialSorting={[{ id: 'returned', desc: true }]} gridId="vendor-returns" fitToColumnSizes exportFileName="vendor-returns.csv" />
      )}
      {dialog?.type === 'new' && <NewReturnDialog drId={drId} onClose={() => setDialog(null)} />}
      {dialog?.type === 'tracking' && <TrackingDialog drId={drId} record={dialog.record} onClose={() => setDialog(null)} />}
      {dialog?.type === 'undo' && <UndoDialog drId={drId} record={dialog.record} onClose={() => setDialog(null)} />}
    </>
  );
}

export function VendorReturnsPage() {
  const { dr, notice } = useRequiredDr();
  return (
    <div>
      <PageHeader title="Vendor Returns" icon={<ArrowUndoRegular />} />
      {notice}
      {dr && <ReturnsWorkspace key={dr.id} drId={dr.id} />}
    </div>
  );
}
