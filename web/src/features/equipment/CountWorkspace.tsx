import { useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { CountOutcomePill } from '../../components/Pills';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { CountLine } from '../../api/types';
import type { CountMismatch } from './equipment.api';
import { useCompleteCount, useCount, useCountReview, useScan } from './equipment.api';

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
export function CountWorkspace({ drId, countId, onClose }: { drId: number; countId: number; onClose: () => void }) {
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
