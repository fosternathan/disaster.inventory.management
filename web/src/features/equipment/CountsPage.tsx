import { useRef, useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Option, Spinner,
} from '@fluentui/react-components';
import { AddRegular, ClipboardTaskListLtrRegular, OpenRegular, PrintRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { CountOutcomePill } from '../../components/Pills';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { CountLine, CountSession } from '../../api/types';
import type { CountMismatch } from './equipment.api';
import { downloadCountSheet, useCompleteCount, useCount, useCountReview, useCounts, useLocations, useScan, useStartCount } from './equipment.api';
import { useRequiredDr } from './NoCurrentDr';

function Mismatches({ title, list, empty }: { title: string; list: CountMismatch[]; empty: string }) {
  return (
    <div style={{ flexShrink: 0 }}>
      <strong>{`${title} (${list.length})`}</strong>
      {list.length === 0 ? <div>{empty}</div> : (
        <ul aria-label={title} style={{ margin: 0, paddingLeft: 20 }}>
          {list.map((m) => <li key={`${m.itemId}-${m.number}`}>{`${m.number} ${m.description} – ${m.why}`}</li>)}
        </ul>
      )}
    </div>
  );
}

/** The open count: type or scan a number and press Enter; the box clears and keeps focus so a barcode scanner can run down the shelf. */
function CountWorkspace({ drId, countId, onClose }: { drId: number; countId: number; onClose: () => void }) {
  const { canEditEquipment } = useAuth();
  const { data } = useCount(drId, countId);
  const scan = useScan(drId, countId);
  const complete = useCompleteCount(drId, countId);
  const [number, setNumber] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [recent, setRecent] = useState<CountLine[]>([]);
  const session = data?.session;
  const open = !!session && session.completedAtUtc === null;
  const [reviewing, setReviewing] = useState(false);
  const review = useCountReview(drId, countId, reviewing && open);
  const lines = [...recent, ...(data?.lines ?? [])].filter((l, i, all) => all.findIndex((x) => x.id === l.id) === i).sort((a, b) => b.id - a.id);

  const submit = () => {
    const n = number.trim();
    if (!n) return;
    scan.mutate(n, { onSuccess: (line) => { setRecent((r) => [line, ...r]); setNumber(''); input.current?.focus(); } });
  };

  const columns: ColumnDef<CountLine>[] = [
    { id: 'scanned', accessorFn: (l) => l.scannedNumber, header: 'Scanned' },
    { id: 'item', accessorFn: (l) => l.itemNumber ?? '', header: 'Item' },
    { id: 'description', accessorFn: (l) => l.description ?? '', header: 'Description' },
    { id: 'outcome', accessorFn: (l) => l.outcome, header: 'Result', cell: ({ row }) => <CountOutcomePill outcome={row.original.outcome} /> },
  ];

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ width: 'min(860px, 96vw)', maxWidth: 'min(860px, 96vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{session?.name ?? 'Count'}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!session && <Spinner label="Loading count..." />}
            {session && (
              <span>
                {session.locationName}: expected {session.expectedCount}, found {session.foundCount}, not found {session.notFoundCount}, unexpected {session.unexpectedCount}.
                {open ? '' : ' This count is finished.'}
              </span>
            )}
            {scan.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(scan.error)}</MessageBarBody></MessageBar>}
            {complete.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(complete.error)}</MessageBarBody></MessageBar>}
            {reviewing && open && review.isLoading && <Spinner label="Comparing with the inventory..." />}
            {reviewing && open && review.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(review.error)}</MessageBarBody></MessageBar>}
            {reviewing && open && review.data && (
              <>
                <Mismatches title="Will be marked missing" list={review.data.missing} empty="Everything expected here was scanned." />
                <Mismatches title="Will be put on this shelf" list={review.data.found} empty="Nothing extra to put back." />
                <Mismatches title="Left as they are" list={review.data.leftAlone} empty="Nothing else does not match." />
              </>
            )}
            {open && canEditEquipment && !reviewing && (
              <Field label="Scan or type an item, serial or asset number">
                <Input
                  ref={input}
                  autoFocus
                  value={number}
                  disabled={scan.isPending}
                  onChange={(_, d) => setNumber(d.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
                  contentAfter={<Button appearance="transparent" size="small" onClick={submit} disabled={!number.trim() || scan.isPending}>Add</Button>}
                />
              </Field>
            )}
            <DataTable data={lines} columns={columns} getRowId={(l) => String(l.id)} initialSorting={[{ id: 'scanned', desc: false }]} gridId="count-lines" fitToColumnSizes exportFileName="count.csv" />
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            {open && canEditEquipment && (reviewing ? (
              <>
                <Button onClick={() => setReviewing(false)}>Keep counting</Button>
                <Button appearance="primary" disabled={!review.data || complete.isPending} onClick={() => complete.mutate()}>Update the inventory and finish</Button>
              </>
            ) : <Button appearance="primary" onClick={() => setReviewing(true)}>Finish count</Button>)}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function CountsPage() {
  const { dr, notice } = useRequiredDr();
  const { canEditEquipment } = useAuth();
  const drId = dr?.id ?? 0;
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useCounts(dr?.id);
  const locations = useLocations(dr?.id);
  const start = useStartCount(drId);
  // The same location choice serves both: starting a count, or printing the sheet to take to the shelf.
  const [choosing, setChoosing] = useState<'count' | 'sheet' | null>(null);
  const [sheet, setSheet] = useState<'idle' | 'busy' | 'failed'>('idle');
  const print = (location: number) => {
    setSheet('busy');
    downloadCountSheet(drId, location).then(() => { setSheet('idle'); setChoosing(null); }, () => setSheet('failed'));
  };
  const choose = (what: 'count' | 'sheet') => { start.reset(); setSheet('idle'); setLocationId(null); setChoosing(what); };
  const [locationId, setLocationId] = useState<number | null>(null);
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
        actions={dr && (
          <>
            <Button icon={<PrintRegular />} onClick={() => choose('sheet')}>Print count sheet</Button>
            {canEditEquipment && <Button appearance="primary" icon={<AddRegular />} onClick={() => choose('count')}>New count</Button>}
          </>
        )}
      />
      {notice}
      {isLoading && <Spinner label="Loading counts..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn't load counts. Is the API running?</MessageBarBody></MessageBar>}
      {data && <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(c) => String(c.id)} initialSorting={[{ id: 'started', desc: true }]} gridId="counts" fitToColumnSizes exportFileName="counts.csv" />}

      <Dialog open={choosing !== null} onOpenChange={(_, d) => !d.open && setChoosing(null)}>
        <DialogSurface style={{ maxWidth: 'min(480px, 95vw)' }}>
          <DialogBody>
            <ThemedDialogTitle>{choosing === 'sheet' ? 'Print count sheet' : 'New count'}</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {start.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(start.error)}</MessageBarBody></MessageBar>}
              {sheet === 'failed' && <MessageBar intent="error"><MessageBarBody>The count sheet could not be made.</MessageBarBody></MessageBar>}
              <Field label="Location to count" required>
                <Dropdown
                  value={(locations.data ?? []).find((l) => l.id === locationId)?.name ?? ''}
                  selectedOptions={locationId ? [String(locationId)] : []}
                  onOptionSelect={(_, d) => setLocationId(d.optionValue ? Number(d.optionValue) : null)}
                >
                  {(locations.data ?? []).filter((l) => !l.isLogisticsCenter && !l.dateClosed).map((l) => <Option key={l.id} value={String(l.id)} text={l.name}>{l.code} – {l.name} ({l.itemCount})</Option>)}
                </Dropdown>
              </Field>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setChoosing(null)}>Cancel</Button>
              {choosing === 'sheet'
                ? <Button appearance="primary" disabled={!locationId || sheet === 'busy'} onClick={() => locationId && print(locationId)}>Download PDF</Button>
                : <Button appearance="primary" disabled={!locationId || start.isPending} onClick={() => locationId && start.mutate({ locationId }, { onSuccess: (d) => { setChoosing(null); setOpenId(d.session.id); } })}>Start</Button>}
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      {openId !== null && dr && <CountWorkspace drId={dr.id} countId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
