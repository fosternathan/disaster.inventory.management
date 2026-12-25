import { useState } from 'react';
import { Button, Card, MessageBar, MessageBarBody, Option, Field, Spinner, Subtitle2, Text, Textarea, Title3 } from '@fluentui/react-components';
import { DataPieRegular } from '@fluentui/react-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { apiClient } from '../../api/client';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { useRequiredDr } from '../equipment/NoCurrentDr';

const REPORTS: [string, string][] = [
  ['summary', 'Equipment on hand, staff and notes'], ['inventory', 'Inventory'], ['by-type', 'Inventory by type'], ['cases', 'Case listing'], ['issued', 'Issued now'],
  ['history', 'Issue and return history'], ['movements', 'Shipments and relocations'], ['situation', 'Equipment and staff by site'],
];
const STATUS: Record<string, string> = { InStock: 'In stock', Issued: 'Issued', InTransit: 'In transit', ReturnedToVendor: 'Sent outside', Missing: 'Missing' };

interface Count { name: string; count: number }
interface Dashboard { byStatus: Count[]; byLocation: Count[]; staffOnSite: number; itemsOut: number; shipmentsOnTheWay: number }
interface Table { title: string; columns: string[]; rows: string[][] }

const tiles = { display: 'flex', flexWrap: 'wrap', gap: 8 } as const;

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <Card role="group" aria-label={label} style={{ minWidth: 140 }}>
      <Title3>{value}</Title3>
      <Text>{label}</Text>
    </Card>
  );
}

function ReportTable({ name, table, updatedAt, isRefreshing }: { name: string; table: Table; updatedAt: number; isRefreshing: boolean }) {
  const columns: ColumnDef<string[]>[] = table.columns.map((header, i) => ({ id: `${i}`, accessorFn: (r) => r[i], header }));
  return (
    <DataTable updatedAt={updatedAt} isRefreshing={isRefreshing} data={table.rows} columns={columns}
      getRowId={(r) => r.join('|')} initialSorting={[]} gridId={`report-${name}`} fitToColumnSizes exportFileName={`${name}.csv`} />
  );
}

interface Summary { notes: string; equipment: Table; staff: Table }

/** Everything on hand and everyone who has been on the response, with notes kept for the report. */
function SummaryReport({ drId }: { drId: number }) {
  const { canEditEquipment } = useAuth();
  const client = useQueryClient();
  const report = useQuery({ queryKey: ['reports', drId, 'summary'], queryFn: async () => (await apiClient.get<Summary>(`/disaster-responses/${drId}/reports/summary`)).data });
  // Null until typed in, so a refresh never overwrites what is being written.
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async (notes: string) => { await apiClient.put(`/disaster-responses/${drId}/reports/summary/notes`, { notes }); },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['reports', drId, 'summary'] }); setDraft(null); },
  });
  if (report.isLoading) return <Spinner label="Loading the report..." />;
  if (!report.data) return <MessageBar intent="error"><MessageBarBody>Couldn't load the report. Is the API running?</MessageBarBody></MessageBar>;
  return (
    <>
      <Field label="Notes">
        <Textarea rows={4} resize="vertical" maxLength={4000} readOnly={!canEditEquipment} value={draft ?? report.data.notes} onChange={(_, d) => setDraft(d.value)} />
      </Field>
      {save.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
      {canEditEquipment && <div><Button appearance="primary" disabled={draft === null || save.isPending} onClick={() => save.mutate(draft ?? '')}>Save notes</Button></div>}
      <Subtitle2>Equipment on hand</Subtitle2>
      <ReportTable name="equipment-on-hand" table={report.data.equipment} updatedAt={report.dataUpdatedAt} isRefreshing={report.isFetching} />
      <Subtitle2>Staff</Subtitle2>
      <ReportTable name="staff-dates" table={report.data.staff} updatedAt={report.dataUpdatedAt} isRefreshing={report.isFetching} />
    </>
  );
}

function Reports({ drId }: { drId: number }) {
  const [key, setKey] = useState('inventory');
  const base = `/disaster-responses/${drId}/reports`;
  const dashboard = useQuery({ queryKey: ['reports', drId, 'dashboard'], queryFn: async () => (await apiClient.get<Dashboard>(`${base}/dashboard`)).data });
  const table = useQuery({ queryKey: ['reports', drId, 'table', key], enabled: key !== 'summary', queryFn: async () => (await apiClient.get<Table>(`${base}/${key}`)).data });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {(dashboard.isError || table.isError) && <MessageBar intent="error"><MessageBarBody>Couldn't load the reports. Is the API running?</MessageBarBody></MessageBar>}
      {dashboard.data && (
        <>
          <div style={tiles}>
            {dashboard.data.byStatus.map((s) => <Tile key={s.name} label={STATUS[s.name] ?? s.name} value={s.count} />)}
            <Tile label="Staff on the response" value={dashboard.data.staffOnSite} />
            <Tile label="Items out with people" value={dashboard.data.itemsOut} />
            <Tile label="Shipments on the way" value={dashboard.data.shipmentsOnTheWay} />
          </div>
          <Subtitle2>Items on each shelf</Subtitle2>
          <div style={tiles}>{dashboard.data.byLocation.map((l) => <Tile key={l.name} label={l.name} value={l.count} />)}</div>
        </>
      )}
      <Field label="Report" style={{ maxWidth: 320 }}>
        <Dropdown value={REPORTS.find(([k]) => k === key)![1]} selectedOptions={[key]} onOptionSelect={(_, d) => d.optionValue && setKey(d.optionValue)}>
          {REPORTS.map(([k, label]) => <Option key={k} value={k} text={label}>{label}</Option>)}
        </Dropdown>
      </Field>
      {key === 'summary' && <SummaryReport drId={drId} />}
      {table.isLoading && <Spinner label="Loading the report..." />}
      {table.data && <ReportTable key={key} name={key} table={table.data} updatedAt={table.dataUpdatedAt} isRefreshing={table.isFetching} />}
    </div>
  );
}

export function ReportsPage() {
  const { dr, notice } = useRequiredDr();
  return (
    <div>
      <PageHeader title="Reports" icon={<DataPieRegular />} />
      {notice}
      {dr && <Reports key={dr.id} drId={dr.id} />}
    </div>
  );
}
