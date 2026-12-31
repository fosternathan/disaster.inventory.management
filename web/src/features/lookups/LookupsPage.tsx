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
import { AddRegular, ArrowSortRegular, ArrowUndoRegular, DeleteRegular, EditRegular, ListRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../api/errors';
import type { LookupCategory, LookupValue, UpsertLookupValue } from '../../api/types';
import { useItemTypes } from '../equipment/equipment.api';
import { useAddCategory, useItemGroupTiles, useSetCategoryOrder, type ItemGroupTile } from '../stock-tiles/stockTiles.api';
import { CategoryActions } from './CategoryActions';
import { OrderDialog } from './OrderDialog';
import { inOrder, nextOrder } from './order';
import { useCreateLookup, useHideLookup, useLookups, useSetLookupOrder, useUpdateLookup } from './lookups.api';
import { Pill } from '../../components/Pills';
import { useRememberedSetFilter } from '../../components/useRememberedFilter';
import { Dropdown } from '../../components/Dropdown';

/** Equipment categories (Laptops, Printers...) are listed here too, but are not lookup values: they are the item groups, with item types in them. */
const EQUIPMENT = 'EquipmentCategory';
type ListKey = LookupCategory | typeof EQUIPMENT;
/** A line of the grid: a lookup value, or an equipment category (`group`), which has no code. */
type LookupRow = Omit<LookupValue, 'category'> & { category: ListKey; group?: ItemGroupTile };
type LookupForm = Omit<UpsertLookupValue, 'category'> & { category: ListKey };

export const LOOKUP_CATEGORY_LABELS: Record<ListKey, string> = {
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
  EquipmentCategory: 'Equipment Category',
};
const CATEGORIES = Object.keys(LOOKUP_CATEGORY_LABELS) as ListKey[];

interface LookupFormDialogProps {
  /** null = adding a new value; `newCategory` is the list it starts in (changeable in the dialog). */
  editing: LookupValue | null;
  newCategory?: ListKey;
  /** Where a new value goes in a list unless another sort order is typed: the end. */
  endOf?: (category: ListKey) => number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: LookupForm) => void;
}

export function LookupFormDialog({ editing, newCategory = 'ShippingCarrier', endOf = () => 100, open, onOpenChange, isSubmitting, errorMessage, onSubmit }: LookupFormDialogProps) {
  const [name, setName] = useState(editing?.name ?? '');
  const [typedOrder, setSortOrder] = useState<number | null>(editing?.sortOrder ?? null);
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);
  const [newValueCategory, setNewValueCategory] = useState<ListKey>(newCategory);
  const [code, setCode] = useState('');
  const category: ListKey = editing?.category ?? newValueCategory;
  const sortOrder = typedOrder ?? endOf(category);
  const isState = category === 'State';
  const isEquipment = category === EQUIPMENT;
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
                  onOptionSelect={(_, d) => d.optionValue && setNewValueCategory(d.optionValue as ListKey)}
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
            {isEquipment && <span>It starts empty. Then use the items button on its line to put item types in it, and Settings to give it a dashboard or SitRep tile.</span>}
            {!editing && !isEquipment && (
              <Field
                label="Code"
                required={isState}
                hint={isState ? 'The 2-letter abbreviation, e.g. WA.' : 'Optional. Stored on records that use this value; defaults to the name and can’t be changed later.'}
              >
                <Input value={code} maxLength={isState ? 2 : 50} onChange={(_, d) => setCode(d.value)} />
              </Field>
            )}
            {!isEquipment && <Field label="Sort Order" hint="Lower numbers appear first in dropdowns. Change order on the Lookups page sets them for a whole list.">
              <Input type="number" value={String(sortOrder)} onChange={(_, d) => setSortOrder(Number(d.value) || 0)} />
            </Field>}
            {!isEquipment && <Checkbox
              label={editing?.isRequired ? 'Active (used by the app, cannot be hidden)' : 'Active (offered for new selections)'}
              disabled={!!editing?.isRequired && editing.isActive}
              checked={isActive}
              onChange={(_, d) => setIsActive(!!d.checked)}
            />}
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
  const groups = useItemGroupTiles();
  const types = useItemTypes().data;
  const addCategory = useAddCategory();
  const lookupOrder = useSetLookupOrder();
  const categoryOrder = useSetCategoryOrder();
  const [ordering, setOrdering] = useState(false);

  const [categoryFilter, setCategoryFilter] = useRememberedSetFilter<ListKey>('lookups', 'category', new Set(CATEGORIES), CATEGORIES);
  const [createCategory, setCreateCategory] = useState<ListKey | null>(null);
  const [editing, setEditing] = useState<LookupValue | null>(null);

  // The New dialog starts in the list being filtered to, when there is exactly one.
  const firstFilteredCategory: ListKey = categoryFilter.size === 1 ? [...categoryFilter][0] : 'ShippingCarrier';
  const rows = useMemo(() => {
    if (!data) return undefined;
    const equipment = (groups.data ?? []).map((group): LookupRow => ({ id: group.id, category: EQUIPMENT, code: '', name: group.name, sortOrder: group.sortOrder, isActive: true, group }));
    return [...data, ...equipment];
  }, [data, groups.data]);
  const filtered = useMemo(() => rows?.filter((l) => categoryFilter.has(l.category)), [rows, categoryFilter]);
  const valuesOf = (category: ListKey) => inOrder((rows ?? []).filter((r) => r.category === category));
  const saveOrder = (category: ListKey, ids: number[]) => {
    const onSuccess = () => setOrdering(false);
    if (category === EQUIPMENT) categoryOrder.mutate(ids, { onSuccess });
    else lookupOrder.mutate({ category, ids }, { onSuccess });
  };
  const orderError = lookupOrder.error ?? categoryOrder.error;
  const openNew = (category: ListKey) => { createLookup.reset(); addCategory.reset(); setCreateCategory(category); };
  const create = ({ category, ...dto }: LookupForm) => {
    // What was just added is always in sight, whatever the filter was.
    const onSuccess = () => { setCreateCategory(null); if (!categoryFilter.has(category)) setCategoryFilter(new Set([...categoryFilter, category])); };
    if (category === EQUIPMENT) addCategory.mutate(dto.name, { onSuccess });
    else createLookup.mutate({ category, ...dto }, { onSuccess });
  };
  const createError = createLookup.error ?? addCategory.error;

  const columns: ColumnDef<LookupRow>[] = [
    {
      id: 'actions',
      size: 96,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => {
        const { group, category } = row.original;
        if (group || category === EQUIPMENT) return group && <CategoryActions category={group} categories={groups.data ?? []} types={types} />;
        const item: LookupValue = { ...row.original, category };
        return (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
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
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button icon={<ArrowSortRegular />} disabled={!data || !groups.data} onClick={() => { lookupOrder.reset(); categoryOrder.reset(); setOrdering(true); }}>
              Change order
            </Button>
            <Button appearance="primary" icon={<AddRegular />} onClick={() => openNew(firstFilteredCategory)}>
              New Lookup Value
            </Button>
          </div>
        }
      />
      <MessageBar style={{ marginBottom: 16 }}>
        <MessageBarBody>
          Hiding a value removes it from new selections but keeps it, so existing records still display it. New values can be added to any
          list. A value's code is fixed once it is created; you can rename or reorder it at any time. Values the app depends on cannot be
          hidden. The built-in values of the Request Type and Lodging Request Status lists drive workflow (amendments, completion), so a
          value you add behaves like a plain label. Equipment categories hold item types: one that is in use is removed only by choosing where they go.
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
            const value = d.optionValue as ListKey | undefined;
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

      {groups.isError && !groups.data && <MessageBar intent="error"><MessageBarBody>Couldn't load the equipment categories.</MessageBarBody></MessageBar>}

      {filtered && (
        <DataTable
          data={filtered}
          columns={columns}
          getRowId={(item) => `${item.category}-${item.id}`}
          initialSorting={[{ id: 'category', desc: false }, { id: 'sortOrder', desc: false }]}
          gridId="lookups" exportFileName="lookups.csv"
          columnOrder={['actions', 'category', 'name', 'code', 'sortOrder', 'status']}
        />
      )}

      {ordering && (
        <OrderDialog
          lists={CATEGORIES.map((key) => ({ key, label: LOOKUP_CATEGORY_LABELS[key] }))}
          initialList={firstFilteredCategory}
          valuesOf={valuesOf}
          isSaving={lookupOrder.isPending || categoryOrder.isPending}
          errorMessage={orderError ? getErrorMessage(orderError) : null}
          onSave={saveOrder}
          onClose={() => setOrdering(false)}
        />
      )}
      {createCategory && (
        <LookupFormDialog
          editing={null}
          newCategory={createCategory}
          endOf={(category) => nextOrder(valuesOf(category))}
          open
          onOpenChange={(open) => !open && setCreateCategory(null)}
          isSubmitting={createLookup.isPending || addCategory.isPending}
          errorMessage={createError ? getErrorMessage(createError) : null}
          onSubmit={create}
        />
      )}
      {editing && (
        <LookupFormDialog
          editing={editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          isSubmitting={updateLookup.isPending}
          errorMessage={updateLookup.isError ? getErrorMessage(updateLookup.error) : null}
          onSubmit={(dto) => updateLookup.mutate({ id: editing.id, dto: { ...dto, category: editing.category } }, { onSuccess: () => setEditing(null) })}
        />
      )}
    </div>
  );
}
