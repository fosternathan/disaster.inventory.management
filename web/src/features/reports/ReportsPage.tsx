import { useState } from 'react';
import { Card, MessageBar, MessageBarBody, Option, Field, Spinner, Subtitle2, Text, Title3 } from '@fluentui/react-components';
import { DataPieRegular } from '@fluentui/react-icons';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { apiClient } from '../../api/client';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { useRequiredDr } from '../equipment/NoCurrentDr';

const REPORTS: [string, string][] = [
  ['inventory', 'Inventory'], ['by-type', 'Inventory by type'], ['cases', 'Case listing'], ['issued', 'Issued now'],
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

function Reports({ drId }: { drId: number }) {
  const [key, setKey] = useState(REPORTS[0][0]);
  const base = `/disaster-responses/${drId}/reports`;
  const dashboard = useQuery({ queryKey: ['reports', drId, 'dashboard'], queryFn: async () => (await apiClient.get<Dashboard>(`${base}/dashboard`)).data });
  const table = useQuery({ queryKey: ['reports', drId, key], queryFn: async () => (await apiClient.get<Table>(`${base}/${key}`)).data });
  const columns: ColumnDef<string[]>[] = (table.data?.columns ?? []).map((header, i) => ({ id: `${i}`, accessorFn: (r) => r[i], header }));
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
      {table.isLoading && <Spinner label="Loading the report..." />}
      {table.data && (
        <DataTable key={key} updatedAt={table.dataUpdatedAt} isRefreshing={table.isFetching} data={table.data.rows} columns={columns}
          getRowId={(r) => r.join('|')} initialSorting={[]} gridId={`report-${key}`} fitToColumnSizes exportFileName={`${key}.csv`} />
      )}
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
