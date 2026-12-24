import { useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  Tooltip,
} from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { AddRegular, ArrowUndoRegular, DeleteRegular, EditRegular, ListRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { LookupCategory, LookupValue, UpsertLookupValue } from '../../api/types';
import { useCreateLookup, useHideLookup, useLookups, useUpdateLookup } from './lookups.api';
import { Pill } from '../../components/Pills';
import { useRememberedSetFilter } from '../../components/useRememberedFilter';
import { Dropdown } from '../../components/Dropdown';

export const LOOKUP_CATEGORY_LABELS: Record<LookupCategory, string> = {
  State: 'State',
  ShippingCarrier: 'Shipping Carrier',
  SimCarrier: 'SIM Carrier',
  ReturnMethod: 'Return Method',
  Activity: 'Activity',
  FunctionalGroup: 'Functional Group',
  PersonnelClass: 'Personnel Class',
  StaffPosition: 'Staff Position',
  StaffingCategory: 'Staffing Category',
  Accessory: 'Accessory',
  VehicleColor: 'Vehicle Color',
  DocumentType: 'Document Type',
};
const CATEGORIES = Object.keys(LOOKUP_CATEGORY_LABELS) as LookupCategory[];

interface LookupFormDialogProps {
  /** null = adding a new value; `newCategory` is the list it starts in (changeable in the dialog). */
  editing: LookupValue | null;
  newCategory?: LookupCategory;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpsertLookupValue) => void;
}

export function LookupFormDialog({ editing, newCategory = 'ShippingCarrier', open, onOpenChange, isSubmitting, errorMessage, onSubmit }: LookupFormDialogProps) {
  const [name, setName] = useState(editing?.name ?? '');
  const [sortOrder, setSortOrder] = useState(editing?.sortOrder ?? 100);
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);
  const [newValueCategory, setNewValueCategory] = useState<LookupCategory>(newCategory);
  const [code, setCode] = useState('');
  const category: LookupCategory = editing?.category ?? newValueCategory;
  const isState = category === 'State';
  // A state's code is the 2-letter abbreviation hotels store; for the other lists it defaults to the name.
  const codeMissing = !editing && isState && code.trim().length !== 2;

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>{editing ? `Edit ${LOOKUP_CATEGORY_LABELS[category]}` : `New ${LOOKUP_CATEGORY_LABELS[category]}`}</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            {!editing && (
              <Field label="Lookup" required>
                <Dropdown
                  value={LOOKUP_CATEGORY_LABELS[category]}
                  selectedOptions={[category]}
                  onOptionSelect={(_, d) => d.optionValue && setNewValueCategory(d.optionValue as LookupCategory)}
                >
                  {CATEGORIES.map((c) => (
                    <Option key={c} value={c}>{LOOKUP_CATEGORY_LABELS[c]}</Option>
                  ))}
                </Dropdown>
              </Field>
            )}
            <Field label="Name" required>
              <Input value={name} onChange={(_, d) => setName(d.value)} />
            </Field>
            {!editing && (
              <Field
                label="Code"
                required={isState}
                hint={isState ? 'The 2-letter abbreviation, e.g. WA.' : 'Optional. Stored on records that use this value; defaults to the name and can’t be changed later.'}
              >
                <Input value={code} maxLength={isState ? 2 : 50} onChange={(_, d) => setCode(d.value)} />
              </Field>
            )}
            <Field label="Sort Order" hint="Lower numbers appear first in dropdowns.">
              <Input type="number" value={String(sortOrder)} onChange={(_, d) => setSortOrder(Number(d.value) || 0)} />
            </Field>
            <Checkbox
              label={editing?.isRequired ? 'Active (used by the app, cannot be hidden)' : 'Active (offered for new selections)'}
              disabled={!!editing?.isRequired && editing.isActive}
              checked={isActive}
              onChange={(_, d) => setIsActive(!!d.checked)}
            />
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            <Button
              appearance="primary"
              disabled={!name.trim() || codeMissing || isSubmitting}
              onClick={() =>
                onSubmit({
                  category,
                  name: name.trim(),
                  sortOrder,
                  isActive,
                  ...(!editing && code.trim() ? { code: code.trim() } : {}),
                })
              }
            >
              {editing ? 'Save' : 'Create'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** Admin-only: manage the lookup lists (add pet types; rename / reorder / hide any value). */
export function LookupsPage() {
  const { isAdmin } = useAuth();
  const { data, isLoading, isError } = useLookups(true);
  const createLookup = useCreateLookup();
  const updateLookup = useUpdateLookup();
  const hideLookup = useHideLookup();

  const [categoryFilter, setCategoryFilter] = useRememberedSetFilter<LookupCategory>('lookups', 'category', new Set(CATEGORIES), CATEGORIES);
  const [createCategory, setCreateCategory] = useState<LookupCategory | null>(null);
  const [editing, setEditing] = useState<LookupValue | null>(null);

  // The New dialog starts in the list being filtered to, when there is exactly one.
  const firstFilteredCategory: LookupCategory = categoryFilter.size === 1 ? [...categoryFilter][0] : 'ShippingCarrier';
  const filtered = useMemo(() => data?.filter((l) => categoryFilter.has(l.category)), [data, categoryFilter]);

  const columns: ColumnDef<LookupValue>[] = [
    {
      id: 'actions',
      size: 96,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div style={{ display: 'flex', gap: 4 }}>
            <Tooltip content={`Edit ${item.name}`} relationship="label">
              <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditing(item)} />
            </Tooltip>
            {item.isActive && item.isRequired ? (
              <Tooltip content={`${item.name} is used by the app and cannot be deleted`} relationship="label">
                <Button appearance="subtle" icon={<DeleteRegular />} disabledFocusable />
              </Tooltip>
            ) : item.isActive ? (
              <Tooltip content={`Hide ${item.name} from new selections`} relationship="label">
                <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => hideLookup.mutate(item.id)} />
              </Tooltip>
            ) : (
              <Tooltip content={`Restore ${item.name}`} relationship="label">
                <Button
                  appearance="subtle"
                  icon={<ArrowUndoRegular />}
                  onClick={() =>
                    updateLookup.mutate({ id: item.id, dto: { category: item.category, name: item.name, sortOrder: item.sortOrder, isActive: true } })
                  }
                />
              </Tooltip>
            )}
          </div>
        );
      },
    },
    { id: 'category', accessorFn: (item) => LOOKUP_CATEGORY_LABELS[item.category], header: 'Lookup' },
    { id: 'name', accessorFn: (item) => item.name, header: 'Name' },
    { id: 'code', accessorFn: (item) => item.code, header: 'Code' },
    { id: 'sortOrder', accessorFn: (item) => item.sortOrder, header: 'Sort Order' },
    {
      id: 'status',
      accessorFn: (item) => (item.isActive ? 'Active' : 'Hidden'),
      header: 'Status',
      cell: ({ row }) => (
        <Pill color={row.original.isActive ? 'success' : 'subtle'}>{row.original.isActive ? 'Active' : 'Hidden'}</Pill>
      ),
    },
  ];

  if (!isAdmin) {
    return (
      <MessageBar intent="warning">
        <MessageBarBody>Only administrators can manage lookups.</MessageBarBody>
      </MessageBar>
    );
  }

  return (
    <div>
      <PageHeader
        title="Lookups"
        icon={<ListRegular />}
        actions={
          <Button appearance="primary" icon={<AddRegular />} onClick={() => setCreateCategory(firstFilteredCategory)}>
            New Lookup Value
          </Button>
        }
      />
      <MessageBar style={{ marginBottom: 16 }}>
        <MessageBarBody>
          Hiding a value removes it from new selections but keeps it, so existing records still display it. New values can be added to any
          list. A value's code is fixed once it is created; you can rename or reorder it at any time. Values the app depends on cannot be
          hidden. The built-in values of the Request Type and Lodging Request Status lists drive workflow (amendments, completion), so a
          value you add behaves like a plain label.
        </MessageBarBody>
      </MessageBar>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Dropdown
          placeholder="Lookup"
          multiselect
          value={categoryFilter.size === CATEGORIES.length ? 'All lookups' : [...categoryFilter].map((c) => LOOKUP_CATEGORY_LABELS[c]).join(', ')}
          selectedOptions={[...categoryFilter]}
          onOptionSelect={(_, d) => {
            const next = new Set(categoryFilter);
            const value = d.optionValue as LookupCategory | undefined;
            if (value) if (next.has(value)) next.delete(value); else next.add(value);
            setCategoryFilter(next);
          }}
          style={{ minWidth: 220 }}
        >
          <div style={{ display: 'flex', gap: 4, padding: 4 }}>
            <Button appearance="transparent" size="small" onClick={() => setCategoryFilter(new Set(CATEGORIES))}>Select all</Button>
            <Button appearance="transparent" size="small" onClick={() => setCategoryFilter(new Set())}>Clear all</Button>
          </div>
          {CATEGORIES.map((c) => (
            <Option key={c} value={c}>{LOOKUP_CATEGORY_LABELS[c]}</Option>
          ))}
        </Dropdown>
      </div>

      {isLoading && <Spinner label="Loading lookups..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load lookups. Is the API running?</MessageBarBody>
        </MessageBar>
      )}

      {filtered && (
        <DataTable
          data={filtered}
          columns={columns}
          getRowId={(item) => String(item.id)}
          initialSorting={[{ id: 'category', desc: false }, { id: 'sortOrder', desc: false }]}
          gridId="lookups" exportFileName="lookups.csv"
          columnOrder={['actions', 'category', 'name', 'code', 'sortOrder', 'status']}
        />
      )}

      {createCategory && (
        <LookupFormDialog
          editing={null}
          newCategory={createCategory}
          open
          onOpenChange={(open) => !open && setCreateCategory(null)}
          isSubmitting={createLookup.isPending}
          errorMessage={createLookup.isError ? getErrorMessage(createLookup.error) : null}
          onSubmit={(dto) => createLookup.mutate(dto, { onSuccess: () => setCreateCategory(null) })}
        />
      )}
      {editing && (
        <LookupFormDialog
          editing={editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          isSubmitting={updateLookup.isPending}
          errorMessage={updateLookup.isError ? getErrorMessage(updateLookup.error) : null}
          onSubmit={(dto) => updateLookup.mutate({ id: editing.id, dto }, { onSuccess: () => setEditing(null) })}
        />
      )}
    </div>
  );
}
