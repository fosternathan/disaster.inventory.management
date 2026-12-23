import { useState } from 'react';
import type { Column, FilterFn, RowData } from '@tanstack/react-table';
import {
  Button,
  Input,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Radio,
  RadioGroup,
  Text,
} from '@fluentui/react-components';
import { FilterFilled, FilterRegular } from '@fluentui/react-icons';

// Module augmentation so columnDef.meta.filterVariant is typed everywhere DataTable is used.
declare module '@tanstack/react-table' {
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Which advanced-filter panel renderColumnFilter opens for this column. Defaults to 'text'. */
    filterVariant?: 'text' | 'date' | 'number' | 'boolean';
  }
}

/** Inclusive from/to range over an ISO ("YYYY-MM-DD") date string column. Pair with meta: { filterVariant: 'date' }. A single-date filter sets from === to. */
export const dateRangeFilter: FilterFn<unknown> = (row, columnId, filterValue) => {
  const [from, to] = (filterValue as [string, string] | undefined) ?? ['', ''];
  if (!from && !to) return true;
  const value = row.getValue<string>(columnId);
  if (!value) return false;
  if (from && value < from) return false;
  if (to && value > to) return false;
  return true;
};

/** Any/Yes/No over a boolean column. Pair with meta: { filterVariant: 'boolean' }. */
export const booleanFilter: FilterFn<unknown> = (row, columnId, filterValue) => {
  if (filterValue !== 'true' && filterValue !== 'false') return true;
  return String(row.getValue(columnId)) === filterValue;
};

const panelStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 220 };
const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

function ClearButton({ onClear }: { onClear: () => void }) {
  return (
    <Button appearance="transparent" size="small" style={{ alignSelf: 'flex-start' }} onClick={onClear}>
      Clear filter
    </Button>
  );
}

function DateFilterPanel<TData extends RowData>({ column }: { column: Column<TData, unknown> }) {
  const [currentFrom, currentTo] = (column.getFilterValue() as [string, string] | undefined) ?? ['', ''];
  const [mode, setMode] = useState<'on' | 'range'>(currentFrom && currentFrom === currentTo ? 'on' : 'range');

  return (
    <div style={panelStyle}>
      <RadioGroup value={mode} onChange={(_, data) => setMode(data.value as 'on' | 'range')}>
        <Radio value="on" label="On this date" />
        <Radio value="range" label="Date range" />
      </RadioGroup>
      {mode === 'on' ? (
        <Input type="date" value={currentFrom && currentFrom === currentTo ? currentFrom : ''} onChange={(_, data) => column.setFilterValue(data.value ? [data.value, data.value] : undefined)} />
      ) : (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Input type="date" aria-label="From" value={currentFrom} onChange={(_, data) => column.setFilterValue([data.value, currentTo])} />
          <Text>to</Text>
          <Input type="date" aria-label="To" value={currentTo} onChange={(_, data) => column.setFilterValue([currentFrom, data.value])} />
        </div>
      )}
      <ClearButton onClear={() => column.setFilterValue(undefined)} />
    </div>
  );
}

function NumberFilterPanel<TData extends RowData>({ column }: { column: Column<TData, unknown> }) {
  const [currentMin, currentMax] = (column.getFilterValue() as [number | undefined, number | undefined] | undefined) ?? [undefined, undefined];
  const [mode, setMode] = useState<'exact' | 'range'>(currentMin !== undefined && currentMin === currentMax ? 'exact' : 'range');
  const toNumber = (value: string) => (value === '' ? undefined : Number(value));

  return (
    <div style={panelStyle}>
      <RadioGroup value={mode} onChange={(_, data) => setMode(data.value as 'exact' | 'range')}>
        <Radio value="exact" label="Exact value" />
        <Radio value="range" label="Range" />
      </RadioGroup>
      {mode === 'exact' ? (
        <Input
          type="number"
          value={currentMin !== undefined && currentMin === currentMax ? String(currentMin) : ''}
          onChange={(_, data) => {
            const value = toNumber(data.value);
            column.setFilterValue(value === undefined ? undefined : [value, value]);
          }}
        />
      ) : (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Input type="number" placeholder="Min" aria-label="Min" value={currentMin === undefined ? '' : String(currentMin)} onChange={(_, data) => column.setFilterValue([toNumber(data.value), currentMax])} />
          <Text>to</Text>
          <Input type="number" placeholder="Max" aria-label="Max" value={currentMax === undefined ? '' : String(currentMax)} onChange={(_, data) => column.setFilterValue([currentMin, toNumber(data.value)])} />
        </div>
      )}
      <ClearButton onClear={() => column.setFilterValue(undefined)} />
    </div>
  );
}

function BooleanFilterPanel<TData extends RowData>({ column }: { column: Column<TData, unknown> }) {
  const value = (column.getFilterValue() as string | undefined) ?? 'any';
  return (
    <div style={panelStyle}>
      <RadioGroup value={value} onChange={(_, data) => column.setFilterValue(data.value === 'any' ? undefined : data.value)}>
        <Radio value="any" label="Any" />
        <Radio value="true" label="Yes" />
        <Radio value="false" label="No" />
      </RadioGroup>
    </div>
  );
}

function TextFilterPanel<TData extends RowData>({ column }: { column: Column<TData, unknown> }) {
  return (
    <div style={panelStyle}>
      <Input
        autoFocus
        placeholder="Contains..."
        value={(column.getFilterValue() ?? '') as string}
        onChange={(_, data) => column.setFilterValue(data.value || undefined)}
      />
      <ClearButton onClear={() => column.setFilterValue(undefined)} />
    </div>
  );
}

function isFilterActive(variant: string, value: unknown): boolean {
  if (variant === 'date' || variant === 'number') {
    const [a, b] = (value as [unknown, unknown] | undefined) ?? [undefined, undefined];
    return a !== undefined && a !== '' || b !== undefined && b !== '';
  }
  if (variant === 'boolean') return value === 'true' || value === 'false';
  return typeof value === 'string' && value.length > 0;
}

/**
 * The one column-filter control every grid (DataTable-backed or hand-rolled, e.g. Contracts)
 * must use, so filter UI stays identical everywhere — see the grid-standard skill.
 * Renders a small filter-icon button in the header; clicking it opens an advanced-filter
 * popover whose contents depend on column.columnDef.meta.filterVariant (text/date/number/boolean).
 * The icon fills in when that column currently has an active filter.
 */
export function renderColumnFilter<TData extends RowData>(column: Column<TData, unknown>) {
  const label = typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id;
  const variant = column.columnDef.meta?.filterVariant ?? 'text';
  const active = isFilterActive(variant, column.getFilterValue());

  return (
    <Popover withArrow positioning="below-start">
      <PopoverTrigger disableButtonEnhancement>
        <Button
          appearance="subtle"
          size="small"
          icon={active ? <FilterFilled /> : <FilterRegular />}
          aria-label={`Filter ${label}`}
          onClick={stop}
        />
      </PopoverTrigger>
      <PopoverSurface onClick={stop}>
        {variant === 'date' && <DateFilterPanel column={column} />}
        {variant === 'number' && <NumberFilterPanel column={column} />}
        {variant === 'boolean' && <BooleanFilterPanel column={column} />}
        {variant === 'text' && <TextFilterPanel column={column} />}
      </PopoverSurface>
    </Popover>
  );
}
