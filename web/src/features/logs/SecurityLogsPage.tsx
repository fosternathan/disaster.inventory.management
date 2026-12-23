import { useMemo } from 'react';
import { MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { useSecurityLogs, SECURITY_EVENT_LABELS, type SecurityLogEntry } from './securityLogs.api';

/** The security log: everything that touched sign-in, sessions, users and roles, plus refused requests. Admin only. */
export function SecurityLogsPage() {
  const { data, isLoading, isError } = useSecurityLogs(true);

  const columns = useMemo<ColumnDef<SecurityLogEntry>[]>(() => [
    {
      accessorKey: 'occurredAtUtc',
      header: 'When',
      size: 170,
      cell: ({ getValue }) => new Date(getValue() as string).toLocaleString(),
    },
    {
      accessorKey: 'eventType',
      header: 'Event',
      size: 170,
      cell: ({ getValue }) => SECURITY_EVENT_LABELS[getValue() as string] ?? String(getValue()),
    },
    { accessorKey: 'outcome', header: 'Outcome', size: 100 },
    { accessorKey: 'subjectEmail', header: 'About', size: 220, cell: ({ getValue }) => (getValue() as string | null) ?? '—' },
    { accessorKey: 'actor', header: 'By', size: 220, cell: ({ getValue }) => (getValue() as string | null) ?? '—' },
    { accessorKey: 'ipAddress', header: 'IP Address', size: 130, cell: ({ getValue }) => (getValue() as string | null) ?? '—' },
    { accessorKey: 'detail', header: 'Detail', size: 360, cell: ({ getValue }) => (getValue() as string | null) ?? '' },
  ], []);

  if (isLoading) return <Spinner label="Loading security log..." />;
  if (isError) {
    return (
      <MessageBar intent="error">
        <MessageBarBody>The security log could not be loaded.</MessageBarBody>
      </MessageBar>
    );
  }
  return (
    <DataTable
      data={data ?? []}
      columns={columns}
      getRowId={(item) => String(item.id)}
      initialSorting={[{ id: 'occurredAtUtc', desc: true }]}
      gridId="security-logs"
      exportFileName="security-log.csv"
      columnOrder={['occurredAtUtc', 'eventType', 'outcome', 'subjectEmail', 'actor', 'ipAddress', 'detail']}
    />
  );
}
