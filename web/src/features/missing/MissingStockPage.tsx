import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody, Option, Spinner } from '@fluentui/react-components';
import { LocationRegular, SearchRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { PageHeader } from '../../components/PageHeader';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import { useFoundPlaces, useMissingStock, useRecordFound, type FoundPlace, type MissingItem } from './missing.api';

const placeText = (p: FoundPlace) => `${p.drNumber ? `DR ${p.drNumber}` : 'National'} – ${p.code} – ${p.name}`;

function FoundDialog({ item, onClose }: { item: MissingItem; onClose: () => void }) {
  const places = useFoundPlaces();
  const save = useRecordFound();
  const [placeId, setPlaceId] = useState<number | null>(null);
  const chosen = places.data?.find((p) => p.id === placeId);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 'min(520px, 95vw)' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Where is ${item.itemNumber}?`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {save.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody></MessageBar>}
            <Field label="Location">
              <Dropdown value={chosen ? placeText(chosen) : ''} selectedOptions={placeId ? [String(placeId)] : []} onOptionSelect={(_, d) => setPlaceId(Number(d.optionValue) || null)}>
                {(places.data ?? []).map((p) => <Option key={p.id} value={String(p.id)} text={placeText(p)}>{placeText(p)}</Option>)}
              </Dropdown>
            </Field>
            {chosen?.drNumber && <span>{`It joins DR ${chosen.drNumber}'s inventory, not in a case. The DR Lead is emailed, and the site is asked to confirm it.`}</span>}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!placeId || save.isPending} onClick={() => save.mutate({ id: item.id, locationId: placeId! }, { onSuccess: onClose })}>Record it there</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function MissingStockPage() {
  const { data, isLoading, isError, error, dataUpdatedAt, isFetching } = useMissingStock();
  const [finding, setFinding] = useState<MissingItem | null>(null);
  const columns: ColumnDef<MissingItem>[] = [
    { id: 'itemNumber', accessorFn: (i) => i.itemNumber, header: 'Item number' },
    { id: 'type', accessorFn: (i) => i.itemTypeName, header: 'Type' },
    { id: 'description', accessorFn: (i) => i.description, header: 'Description' },
    { id: 'serial', accessorFn: (i) => i.serialNumber, header: 'Serial' },
    { id: 'dr', accessorFn: (i) => i.drNumber, header: 'DR' },
    { id: 'since', accessorFn: (i) => new Date(i.missingSinceUtc).toLocaleDateString(), header: 'Missing since' },
    {
      id: 'actions', size: 64, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => <Button appearance="subtle" aria-label={`Record where ${row.original.itemNumber} is`} icon={<LocationRegular />} onClick={() => setFinding(row.original)} />,
    },
  ];
  return (
    <div>
      <PageHeader title="Missing Stock" icon={<SearchRegular />} />
      <p>Equipment recorded as missing on any Disaster Response. It is not counted in any site's inventory until you record where it is.</p>
      {isLoading && <Spinner label="Loading missing stock..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(error)}</MessageBarBody></MessageBar>}
      {data && (
        <DataTable columns={columns} data={data} getRowId={(i) => String(i.id)} initialSorting={[{ id: 'dr', desc: false }]}
          gridId="missing-stock" exportFileName="missing-stock.csv" updatedAt={dataUpdatedAt} isRefreshing={isFetching} />
      )}
      {finding && <FoundDialog key={finding.id} item={finding} onClose={() => setFinding(null)} />}
    </div>
  );
}
