import { useState } from 'react';
import { Button, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { ClipboardTaskListLtrRegular, OpenRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import type { CountSession } from '../../api/types';
import { useCounts } from './equipment.api';
import { useRequiredDr } from './NoCurrentDr';
import { CountActions } from './CountActions';
import { CountWorkspace } from './CountWorkspace';

export function CountsPage() {
  const { dr, notice } = useRequiredDr();
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useCounts(dr?.id);
  const [openId, setOpenId] = useState<number | null>(null);

  const columns: ColumnDef<CountSession>[] = [
    { id: 'name', accessorFn: (c) => c.name, header: 'Count' },
    { id: 'location', accessorFn: (c) => c.locationName, header: 'Location' },
    { id: 'started', accessorFn: (c) => c.startedAtUtc, header: 'Started', cell: ({ row }) => new Date(row.original.startedAtUtc).toLocaleString(), enableColumnFilter: false },
    { id: 'state', accessorFn: (c) => (c.completedAtUtc ? 'Finished' : 'Open'), header: 'State' },
    { id: 'expected', accessorFn: (c) => c.expectedCount, header: 'Expected', enableColumnFilter: false },
    { id: 'found', accessorFn: (c) => c.foundCount, header: 'Found', enableColumnFilter: false },
    { id: 'missing', accessorFn: (c) => c.notFoundCount, header: 'Not found', enableColumnFilter: false },
    { id: 'unexpected', accessorFn: (c) => c.unexpectedCount, header: 'Unexpected', enableColumnFilter: false },
    {
      id: 'actions', size: 64, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => <Button appearance="subtle" aria-label={`Open ${row.original.name}`} icon={<OpenRegular />} onClick={() => setOpenId(row.original.id)} />,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Counts"
        icon={<ClipboardTaskListLtrRegular />}
        actions={dr && <CountActions drId={dr.id} primary />}
      />
      {notice}
      {isLoading && <Spinner label="Loading counts..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load counts. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(c) => String(c.id)} initialSorting={[{ id: 'started', desc: true }]} gridId="counts" fitToColumnSizes exportFileName="counts.csv" />}

      {openId !== null && dr && <CountWorkspace drId={dr.id} countId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
