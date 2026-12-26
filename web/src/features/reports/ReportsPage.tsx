import { useState } from 'react';
import { Button, Card, MessageBar, MessageBarBody, Option, Field, Spinner, Subtitle2, Text, Textarea, Title3, Input, tokens } from '@fluentui/react-components';
import { DataPieRegular, DocumentPdfRegular } from '@fluentui/react-icons';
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
  ['maintenance', 'Needs maintenance'], ['missing', 'Missing stock'], ['staff', 'Staff roster'], ['lodging', 'Lodging'], ['vehicles', 'Vehicles'],
];
const STATUS: Record<string, string> = { InStock: 'In stock', Issued: 'Issued', InTransit: 'In transit', ReturnedToVendor: 'Sent outside', Missing: 'Missing' };

interface Count { name: string; count: number }
interface Dashboard { byStatus: Count[]; byLocation: Count[]; staffOnSite: number; itemsOut: number; shipmentsOnTheWay: number }
interface Table { title: string; columns: string[]; rows: string[][]; description?: string; chartTitle?: string; chart?: Count[] | null }
/** The reports of things that happened, which a date range narrows. */
const DATED = ['history', 'movements'];

const tiles = { display: 'flex', flexWrap: 'wrap', gap: 8 } as const;

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <Card role="group" aria-label={label} style={{ minWidth: 140 }}>
      <Title3>{value}</Title3>
      <Text>{label}</Text>
    </Card>
  );
}

/** One row per value: its name, a bar against the largest, and the number. */
function Bars({ title, bars }: { title: string; bars: Count[] }) {
  if (bars.length === 0) return null;
  const most = Math.max(1, ...bars.map((b) => b.count));
  return (
    <Card>
      <Subtitle2>{title}</Subtitle2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {bars.map((b) => (
          <div key={b.name} role="group" aria-label={b.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(80px, 200px) 1fr 48px', gap: 8, alignItems: 'center' }}>
            <Text truncate wrap={false} title={b.name}>{b.name}</Text>
            <div aria-hidden style={{ background: tokens.colorNeutralBackground4, borderRadius: 4 }}>
              <div style={{ width: `${(b.count / most) * 100}%`, minWidth: b.count ? 4 : 0, height: 14, borderRadius: 4, background: tokens.colorBrandBackground }} />
            </div>
            <Text weight="semibold" align="end">{b.count}</Text>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PdfButton({ drId, report, query = '' }: { drId: number; report: string; query?: string }) {
  const save = useMutation({
    mutationFn: async () => {
      const response = await apiClient.get<Blob>(`/disaster-responses/${drId}/reports/${report}/pdf${query}`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${report}-report.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
  });
  return (
    <div>
      <Button icon={<DocumentPdfRegular />} disabled={save.isPending} onClick={() => save.mutate()}>Download PDF</Button>
      {save.isError && <MessageBar intent="error"><MessageBarBody>The PDF could not be made.</MessageBarBody></MessageBar>}
    </div>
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
      <PdfButton drId={drId} report="summary" />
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
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const dates = DATED.includes(key) ? new URLSearchParams(Object.entries({ from, to }).filter(([, v]) => v)).toString() : '';
  const query = dates ? `?${dates}` : '';
  const table = useQuery({ queryKey: ['reports', drId, 'table', key, query], enabled: key !== 'summary', queryFn: async () => (await apiClient.get<Table>(`${base}/${key}${query}`)).data });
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
          <Bars title="Items on each shelf" bars={dashboard.data.byLocation} />
        </>
      )}
      <Field label="Report" style={{ maxWidth: 320 }}>
        <Dropdown value={REPORTS.find(([k]) => k === key)![1]} selectedOptions={[key]} onOptionSelect={(_, d) => d.optionValue && setKey(d.optionValue)}>
          {REPORTS.map(([k, label]) => <Option key={k} value={k} text={label}>{label}</Option>)}
        </Dropdown>
      </Field>
      {key === 'summary' && <SummaryReport drId={drId} />}
      {table.isLoading && <Spinner label="Loading the report..." />}
      {DATED.includes(key) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Field label="From"><Input type="date" value={from} onChange={(_, d) => setFrom(d.value)} /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(_, d) => setTo(d.value)} /></Field>
        </div>
      )}
      {key !== 'summary' && table.data && (
        <>
          <div>
            <Title3 as="h2" block>{table.data.title}</Title3>
            <Text block>{table.data.description} {table.data.rows.length} {table.data.rows.length === 1 ? 'line' : 'lines'}.</Text>
          </div>
          <PdfButton drId={drId} report={key} query={query} />
          <Bars title={table.data.chartTitle ?? ''} bars={table.data.chart ?? []} />
          <ReportTable key={key} name={key} table={table.data} updatedAt={table.dataUpdatedAt} isRefreshing={table.isFetching} />
        </>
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
