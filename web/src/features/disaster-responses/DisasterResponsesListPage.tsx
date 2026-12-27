import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { ColumnDef } from '@tanstack/react-table';
import { AddRegular, DeleteRegular, EditRegular, PersonAddRegular, VehicleTruckFilled } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useRecordChange } from '../../components/useRecordChange';
import { DataTable } from '../../components/DataTable';
import { useAuth } from '../../auth/AuthContext';
import {
  useCreateDisasterResponse,
  useDeleteDisasterResponse,
  useDisasterResponses,
  useUpdateDisasterResponse,
} from './disasterResponses.api';
import {
  DisasterResponseFormDialog,
  type DisasterResponseFormTab,
  disasterResponseToFormValues,
  EMPTY_DISASTER_RESPONSE_FORM,
} from './DisasterResponseFormDialog';
import { getErrorMessage } from '../../api/errors';
import { formatDisasterResponse } from '../../api/labels';
import type { DisasterResponse, DisasterResponseStatus } from '../../api/types';
import { DisasterResponseStatusPill } from '../../components/Pills';
import { useRememberedSetFilter } from '../../components/useRememberedFilter';
import { Dropdown } from '../../components/Dropdown';

const STATUS_OPTIONS: DisasterResponseStatus[] = ['Open', 'Closed'];

/** Sorts 466-22 by fiscal year, then number (the part after the dash first). */
function drSortKey(drNumber: string): string {
  const [number = '', year = ''] = drNumber.split('-');
  return `${year.padStart(2, '0')}-${number.padStart(4, '0')}`;
}

export function DisasterResponsesListPage() {
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useDisasterResponses();
  const { isAdmin } = useAuth();
  const createDisasterResponse = useCreateDisasterResponse();
  const updateDisasterResponse = useUpdateDisasterResponse();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingDr, setEditingDr] = useState<DisasterResponse | null>(null);
  const recordChange = useRecordChange({
    live: editingDr ? data?.find((r) => r.id === editingDr.id) : undefined,
    id: editingDr?.id,
    onRefresh: setEditingDr,
  });
  /** Set when the dialog is opened from the Add user button, so it lands on the Users tab. */
  const [openOnUsersTab, setOpenOnUsersTab] = useState(false);
  const [deletingDr, setDeletingDr] = useState<DisasterResponse | null>(null);
  const deleteDisasterResponse = useDeleteDisasterResponse();

  const [statusFilter, setStatusFilter] = useRememberedSetFilter<DisasterResponseStatus>('disaster-responses', 'status', new Set(STATUS_OPTIONS), STATUS_OPTIONS);

  // Arriving from a related-record link (e.g. a Client's or Contract's Disaster Response cell).
  const location = useLocation();
  // `tab` is set when returning from a related record opened from the dialog (e.g. the Clients tab grid).
  const { editId, tab: initialTab } = (location.state as { editId?: number; tab?: DisasterResponseFormTab } | null) ?? {};
  useEffect(() => {
    if (editId && isAdmin && data) {
      const match = data.find((d) => d.id === editId);
      if (match) setEditingDr(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, isAdmin, data]);

  const filteredData = useMemo(() => {
    if (!data) return data;
    return data.filter((item) => statusFilter.has(item.status));
  }, [data, statusFilter]);

  const columns: ColumnDef<DisasterResponse>[] = [
    { id: 'drNumber', accessorFn: (item) => item.drNumber, header: 'DR Number', sortingFn: (a, b) => drSortKey(a.original.drNumber).localeCompare(drSortKey(b.original.drNumber)), cell: ({ row }) => row.original.drNumber },
    { id: 'name', accessorFn: (item) => item.name, header: 'Name', sortingFn: (a, b) => a.original.name.localeCompare(b.original.name), cell: ({ row }) => row.original.name },
    { id: 'status', accessorFn: (item) => item.status, header: 'Status', enableColumnFilter: false, sortingFn: (a, b) => a.original.status.localeCompare(b.original.status), cell: ({ row }) => <DisasterResponseStatusPill status={row.original.status} /> },
    { id: 'startDate', accessorFn: (item) => item.startDate ?? '', header: 'Start', enableColumnFilter: false },
    { id: 'closeDate', accessorFn: (item) => item.closeDate ?? '', header: 'Close', enableColumnFilter: false },
    { id: 'email', accessorFn: (item) => item.email ?? '', header: 'DR email' },
    { id: 'location', accessorFn: (item) => [item.locationCity, item.locationState].filter(Boolean).join(', '), header: 'Location' },
    {
      id: 'userCount',
      header: 'Users',
      accessorFn: (item) => item.userCount ?? 0,
      enableColumnFilter: false,
      sortingFn: (a, b) => (a.original.userCount ?? 0) - (b.original.userCount ?? 0),
    },
    ...(isAdmin
      ? [
          {
            id: 'actions',
            size: 136,
            header: '',
            enableSorting: false,
            enableColumnFilter: false,
            cell: ({ row }) => (
              <div style={{ display: 'flex', gap: 4 }}>
                <Tooltip content={`Edit ${row.original.name}`} relationship="label">
                  <Button
                    appearance="subtle"
                    icon={<EditRegular />}
                    onClick={() => {
                      setOpenOnUsersTab(false);
                      setEditingDr(row.original);
                    }}
                  />
                </Tooltip>
                <Tooltip content={`Delete ${row.original.name}`} relationship="label">
                  <Button
                    appearance="subtle"
                    icon={<DeleteRegular />}
                    onClick={() => {
                      deleteDisasterResponse.reset();
                      setDeletingDr(row.original);
                    }}
                  />
                </Tooltip>
                <Tooltip content={`Add user to ${row.original.name}`} relationship="label">
                  <Button
                    appearance="subtle"
                    icon={<PersonAddRegular />}
                    onClick={() => {
                      setOpenOnUsersTab(true);
                      setEditingDr(row.original);
                    }}
                  />
                </Tooltip>
              </div>
            ),
          } satisfies ColumnDef<DisasterResponse>,
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Disaster Responses"
        icon={<VehicleTruckFilled style={{ color: tokens.colorPaletteRedForeground1 }} />}
        actions={
          isAdmin && (
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setCreateOpen(true)}>
              New Disaster Response
            </Button>
          )
        }
      />

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <Dropdown
          placeholder="Status"
          multiselect
          value={[...statusFilter].join(', ')}
          selectedOptions={[...statusFilter]}
          onOptionSelect={(_, data) => {
            const next = new Set(statusFilter);
            if (data.optionValue) {
              const status = data.optionValue as DisasterResponseStatus;
              if (next.has(status)) next.delete(status); else next.add(status);
            }
            setStatusFilter(next);
          }}
          style={{ minWidth: 160 }}
        >
          <div style={{ display: 'flex', gap: 4, padding: 4 }}>
            <Button appearance="transparent" size="small" onClick={() => setStatusFilter(new Set(STATUS_OPTIONS))}>Select all</Button>
            <Button appearance="transparent" size="small" onClick={() => setStatusFilter(new Set())}>Clear all</Button>
          </div>
          {STATUS_OPTIONS.map((status) => (
            <Option key={status} value={status}>{status}</Option>
          ))}
        </Dropdown>
      </div>

      {isLoading && <Spinner label="Loading disaster responses..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load disaster responses. Is the API running?</MessageBarBody>
        </MessageBar>
      )}

      {filteredData && (
        <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={filteredData} columns={columns} getRowId={(item) => String(item.id)} initialSorting={[{ id: 'drNumber', desc: true }]} gridId="disaster-responses" fitToColumnSizes exportFileName="disaster-responses.csv" />
      )}

      <DisasterResponseFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialValue={EMPTY_DISASTER_RESPONSE_FORM}
        isSubmitting={createDisasterResponse.isPending}
        errorMessage={createDisasterResponse.isError ? getErrorMessage(createDisasterResponse.error) : null}
        onSubmit={(dto) => createDisasterResponse.mutate(dto, { onSuccess: () => setCreateOpen(false) })}
      />

      {editingDr && (
        <DisasterResponseFormDialog
          key={recordChange.version}
          notice={recordChange.notice}
          mode="edit"
          open={!!editingDr}
          onOpenChange={(open) => !open && setEditingDr(null)}
          initialValue={disasterResponseToFormValues(editingDr)}
          isSubmitting={updateDisasterResponse.isPending}
          errorMessage={updateDisasterResponse.isError ? getErrorMessage(updateDisasterResponse.error) : null}
          onSubmit={(dto) => updateDisasterResponse.mutate({ id: editingDr.id, dto }, { onSuccess: () => setEditingDr(null) })}
          disasterResponseId={editingDr.id}
          initialTab={openOnUsersTab ? 'users' : editingDr.id === editId ? initialTab : undefined}
        />
      )}

      <Dialog open={!!deletingDr} onOpenChange={(_, d) => !d.open && setDeletingDr(null)}>
        <DialogSurface style={{ maxWidth: 'min(480px, 95vw)' }}>
          <DialogBody>
            <ThemedDialogTitle>Delete Disaster Response</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {deleteDisasterResponse.isError && (
                <MessageBar intent="error">
                  <MessageBarBody>{getErrorMessage(deleteDisasterResponse.error)}</MessageBarBody>
                </MessageBar>
              )}
              <span>
                Delete <strong>{deletingDr && formatDisasterResponse(deletingDr)}</strong>? This can't be undone.
                
              </span>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setDeletingDr(null)}>Cancel</Button>
              <Button
                appearance="primary"
                disabled={deleteDisasterResponse.isPending}
                onClick={() => deletingDr && deleteDisasterResponse.mutate(deletingDr.id, { onSuccess: () => setDeletingDr(null) })}
              >
                Delete
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
