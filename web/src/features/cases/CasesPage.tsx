import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import { BoxRegular, OpenRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { ScanField } from '../../components/ScanField';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { CaseDetail } from '../../api/types';
import { useRequiredDr } from '../equipment/NoCurrentDr';
import { useDrAccess } from '../disaster-responses/disasterResponses.api';
import { CaseContentsCheck } from './CaseContentsCheck';
import { lookupCase, useCases } from './cases.api';

const sealText = (c: CaseDetail) => (c.isSealed ? 'Sealed' : 'Open');

function CaseDialog({ drId, box, canEdit, onClose }: { drId: number; box: CaseDetail; canEdit: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState(box);
  const [opening, setOpening] = useState(false);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 640, width: '95vw' }}>
        <DialogBody>
          <ThemedDialogTitle>{`Case ${current.itemNumber}`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>{current.description}. {current.locationName || current.status}. Seal: {sealText(current)}.{current.parentCaseNumber && ` Inside ${current.parentCaseNumber}.`}</div>
            {opening ? (
              <CaseContentsCheck drId={drId} box={current} mode="open" showMaintenance onDone={(saved) => { setCurrent(saved); setOpening(false); }} />
            ) : (
              <>
                {current.items.length === 0 && <span>Nothing is in this case.</span>}
                <ul aria-label={`Items in ${current.itemNumber}`} style={{ margin: 0, paddingLeft: 20 }}>
                  {current.items.map((i) => (
                    <li key={i.id}>
                      {i.itemNumber} – {i.description}{i.isCase && ' (a case)'}{i.serialNumber && `, serial ${i.serialNumber}`}
                      {i.maintenanceNote && <div><strong>Maintenance:</strong> {i.maintenanceNote}</div>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Close</Button>
            {!opening && canEdit && current.status === 'InStock' && <Button appearance="primary" onClick={() => setOpening(true)}>Open this case</Button>}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function CasesPage() {
  const { dr, notice } = useRequiredDr();
  const { canEditEquipment: roleCanEdit } = useAuth();
  const access = useDrAccess(dr?.id);
  const canEdit = roleCanEdit && access.data?.inventory !== false;
  const { data, isLoading, isError, error, dataUpdatedAt, isFetching } = useCases(dr?.id);
  const [open, setOpen] = useState<CaseDetail | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const find = async (number: string) => {
    if (!dr) return;
    setMessage(null);
    try {
      const found = await lookupCase(dr.id, number);
      if (found) setOpen(found); else setMessage(`No case has the number ${number}.`);
    } catch (e) {
      setMessage(getErrorMessage(e));
    }
  };

  const columns: ColumnDef<CaseDetail>[] = [
    { id: 'number', accessorFn: (c) => c.itemNumber, header: 'Case' },
    { id: 'description', accessorFn: (c) => c.description, header: 'Description' },
    { id: 'inCase', accessorFn: (c) => c.parentCaseNumber ?? '', header: 'In case' },
    { id: 'location', accessorFn: (c) => c.locationName, header: 'Location' },
    { id: 'status', accessorFn: (c) => c.status, header: 'Status' },
    { id: 'seal', accessorFn: sealText, header: 'Seal' },
    { id: 'items', accessorFn: (c) => c.items.length, header: 'Items', enableColumnFilter: false },
    { id: 'contents', accessorFn: (c) => c.items.map((i) => i.itemNumber).join(', '), header: 'Contents' },
    {
      id: 'actions', size: 64, header: '', enableSorting: false, enableColumnFilter: false,
      cell: ({ row }) => <Button appearance="subtle" aria-label={`View case ${row.original.itemNumber}`} icon={<OpenRegular />} onClick={() => setOpen(row.original)} />,
    },
  ];

  return (
    <div>
      <PageHeader title="Cases" icon={<BoxRegular />} />
      {notice}
      {dr && (
        <div style={{ margin: '8px 0', maxWidth: 420 }}>
          <ScanField label="Scan a case to see inside" onScan={(n) => void find(n)} />
          {message && <MessageBar intent="warning" layout="multiline"><MessageBarBody>{message}</MessageBarBody></MessageBar>}
        </div>
      )}
      {isLoading && <Spinner label="Loading cases..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(error)}</MessageBarBody></MessageBar>}
      {dr && data && (
        <DataTable columns={columns} data={data} getRowId={(c) => String(c.id)} initialSorting={[{ id: 'number', desc: false }]}
          exportFileName="cases" gridId="cases" updatedAt={dataUpdatedAt} isRefreshing={isFetching} />
      )}
      {open && dr && <CaseDialog key={open.id} drId={dr.id} box={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </div>
  );
}
