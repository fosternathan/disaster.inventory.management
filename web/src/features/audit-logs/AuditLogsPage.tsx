import { Body1, MessageBar, MessageBarBody, MessageBarTitle, Spinner } from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { DocumentBulletListRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { useAuth } from '../../auth/AuthContext';
import { useAuditLogs } from './auditLogs.api';
import type { AuditLogEntry } from '../../api/types';

const columns: ColumnDef<AuditLogEntry>[] = [
  { id: 'changedAt', accessorFn: (e) => new Date(e.changedAtUtc).toLocaleString(), header: 'When', sortingFn: (a, b) => a.original.changedAtUtc.localeCompare(b.original.changedAtUtc) },
  { id: 'changedBy', accessorFn: (e) => e.changedBy, header: 'User' },
  { id: 'changeType', accessorFn: (e) => e.changeType, header: 'Change', size: 110 },
  { id: 'entity', accessorFn: (e) => e.entityName, header: 'Record Type' },
  { id: 'entityId', accessorFn: (e) => e.entityId, header: 'Record ID', size: 100 },
  { id: 'field', accessorFn: (e) => e.fieldName, header: 'Field' },
  { id: 'oldValue', accessorFn: (e) => e.oldValue ?? '', header: 'Old Value' },
  { id: 'newValue', accessorFn: (e) => e.newValue ?? '', header: 'New Value' },
];

export function AuditLogsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { isAdmin } = useAuth();
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useAuditLogs(isAdmin);

  if (!isAdmin) {
    return (
      <div>
        {!embedded && <PageHeader title="Audit Logs" icon={<DocumentBulletListRegular />} />}
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Admin access required</MessageBarTitle>
            <Body1>Switch to the Admin role to view audit logs.</Body1>
          </MessageBarBody>
        </MessageBar>
      </div>
    );
  }

  return (
    <div>
      {!embedded && <PageHeader title="Audit Logs" icon={<DocumentBulletListRegular />} />}
      {isLoading && <Spinner label="Loading audit logs..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load audit logs. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {data && (
        <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(e) => String(e.id)} initialSorting={[{ id: 'changedAt', desc: true }]} gridId="audit-logs" exportFileName="audit-logs.csv" />
      )}
    </div>
  );
}
