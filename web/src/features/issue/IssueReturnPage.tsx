import { useState } from 'react';
import { Button, MessageBar, MessageBarBody, Spinner, Tab, TabList } from '@fluentui/react-components';
import { AddRegular, ArrowSwapRegular, ArrowUndoRegular, BuildingRegular, DocumentRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import type { IssueRecord } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { useDrAccess } from '../disaster-responses/disasterResponses.api';
import { useRequiredDr } from '../equipment/NoCurrentDr';
import { IssueDialog } from './IssueDialog';
import { IssueDocumentDialog } from './IssueDocument';
import { NationalDialog } from './NationalDialog';
import { ReturnDialog } from './ReturnDialog';
import { useIssueData } from './useIssueData';

const day = (value: string | null) => (value ? new Date(value).toLocaleDateString() : '');

/** Who has what: equipment that is out, and the history of everything issued and returned in this DR. */
function IssueWorkspace({ drId }: { drId: number }) {
  const { canEditEquipment } = useAuth();
  const access = useDrAccess(drId);
  const canIssue = canEditEquipment && access.data?.issuing !== false;
  const data = useIssueData(drId);
  const [view, setView] = useState<'out' | 'history'>('out');
  const [dialog, setDialog] = useState<{ type: 'issue' } | { type: 'return'; record?: IssueRecord } | { type: 'document'; record: IssueRecord } | { type: 'national'; record: IssueRecord } | null>(null);
  const rows = view === 'history' ? data.records : data.records.filter((r) => !r.returnedAtUtc);
  const gapName = (list: 'groups' | 'activities' | 'positions', code = '') => data.gap[list].find((v) => v.code === code)?.name ?? code;

  const columns: ColumnDef<IssueRecord>[] = [
    { id: 'item', accessorFn: (r) => r.itemNumber, header: 'Item' },
    { id: 'type', accessorFn: (r) => r.itemType, header: 'Type' },
    { id: 'serial', accessorFn: (r) => r.serialNumber, header: 'Serial number' },
    { id: 'person', accessorFn: (r) => r.staffName, header: 'Issued to' },
    { id: 'member', accessorFn: (r) => r.memberNumber, header: 'Member number' },
    { id: 'group', accessorFn: (r) => gapName('groups', r.groupCode), header: 'Group' },
    { id: 'activity', accessorFn: (r) => gapName('activities', r.activityCode), header: 'Activity' },
    { id: 'position', accessorFn: (r) => gapName('positions', r.positionCode), header: 'Position' },
    { id: 'location', accessorFn: (r) => r.locationName, header: 'Location' },
    { id: 'issued', accessorFn: (r) => r.issuedAtUtc, header: 'Issued', cell: ({ row }) => day(row.original.issuedAtUtc), enableColumnFilter: false },
    ...(view === 'history'
      ? [{ id: 'returned', accessorFn: (r: IssueRecord) => r.returnedAtUtc ?? '', header: 'Returned', cell: ({ row }) => day(row.original.returnedAtUtc), enableColumnFilter: false } satisfies ColumnDef<IssueRecord>]
      : []),
    { id: 'accessories', accessorFn: (r) => r.accessories, header: 'Accessories' },
    { id: 'comments', accessorFn: (r) => r.comments, header: 'Comments' },
    {
      id: 'actions', size: 140, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => {
        const r = row.original;
        const canReturn = !r.returnedAtUtc && canIssue;
        // Only something still out, and not already at the warehouse.
        const canHandOver = canReturn && data.center && data.warehouses.length > 0 && !data.warehouses.some((w) => w.id === r.locationId);
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            {canHandOver && <Button appearance="subtle" aria-label={`Move ${r.itemNumber} to national control`} icon={<BuildingRegular />} onClick={() => setDialog({ type: 'national', record: r })} />}
            <Button appearance="subtle" aria-label={`Issue document for ${r.itemNumber}`} icon={<DocumentRegular />} onClick={() => setDialog({ type: 'document', record: r })} />
            {canReturn && (data.waitingReturns.has(r.id)
              ? <span>Waiting to send</span>
              : <Button appearance="subtle" aria-label={`Return ${r.itemNumber}`} icon={<ArrowUndoRegular />} onClick={() => setDialog({ type: 'return', record: r })} />)}
          </span>
        );
      },
    },
  ];

  return (
    <>
      {canIssue && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <Button appearance="primary" icon={<AddRegular />} onClick={() => setDialog({ type: 'issue' })}>Issue equipment</Button>
          <Button icon={<ArrowUndoRegular />} onClick={() => setDialog({ type: 'return' })}>Return equipment</Button>
        </div>
      )}
      <TabList selectedValue={view} onTabSelect={(_, d) => setView(d.value as 'out' | 'history')}>
        <Tab value="out">Out now</Tab>
        <Tab value="history">All history</Tab>
      </TabList>
      {data.isLoading && <Spinner label="Loading issued equipment..." />}
      {data.isError && <MessageBar intent="error"><MessageBarBody>Couldn't load issued equipment. Is the API running?</MessageBarBody></MessageBar>}
      {!data.isLoading && !data.isError && (
        <DataTable updatedAt={data.updatedAt} isRefreshing={data.isFetching} data={rows} columns={columns} getRowId={(r) => String(r.id)}
          initialSorting={[{ id: 'issued', desc: true }]} gridId="issues" fitToColumnSizes exportFileName="issues.csv" />
      )}
      {dialog?.type === 'issue' && <IssueDialog drId={drId} data={data} onClose={() => setDialog(null)} />}
      {dialog?.type === 'document' && <IssueDocumentDialog drId={drId} record={dialog.record} canEmail={canIssue} onClose={() => setDialog(null)} />}
      {dialog?.type === 'national' && <NationalDialog drId={drId} record={dialog.record} warehouses={data.warehouses} onClose={() => setDialog(null)} />}
      {dialog?.type === 'return' && <ReturnDialog drId={drId} data={data} initial={dialog.record} onClose={() => setDialog(null)} />}
    </>
  );
}

export function IssueReturnPage() {
  const { dr, notice } = useRequiredDr();
  return (
    <div>
      <PageHeader title="Issue and Return" icon={<ArrowSwapRegular />} />
      {notice}
      {dr && <IssueWorkspace key={dr.id} drId={dr.id} />}
    </div>
  );
}
