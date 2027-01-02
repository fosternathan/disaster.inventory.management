import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { useTerms } from '../app/brandingStore';
import {
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type Cell,
  type ColumnSizingState,
  type ColumnFiltersState,
  type VisibilityState,
  type ColumnDef,
  type RowData,
  type ExpandedState,
  type SortingState,
} from '@tanstack/react-table';
import { Button, Option, makeStyles, mergeClasses, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, TableSelectionCell, tokens } from '@fluentui/react-components';
import { ArrowDownloadRegular } from '@fluentui/react-icons';
import { downloadCsv } from './downloadCsv';
import { LastRefreshed } from './LastRefreshed';
import { renderColumnFilter } from './columnFilters';
import { useSavedGrid, useSaveGridPreferences } from './useGridPreferences';
import { Dropdown } from './Dropdown';

/** Optional `meta` on a column. `header` stays a plain string (used by the Columns list and CSV export). */
export interface DataTableColumnMeta {
  /** Shows the column's heading on two lines. */
  headerLines?: [string, string];
}

interface DataTableProps<TData extends RowData> {
  columns: ColumnDef<TData>[];
  data: TData[];
  getRowId: (originalRow: TData, index: number, parent?: { id: string }) => string;
  /** Rows shown nested under a row (the items in a case). Open to start with; a column's cell draws the toggle. */
  getSubRows?: (row: TData) => TData[] | undefined;
  initialSorting: SortingState;
  exportFileName: string;
  reverseColumns?: boolean;
  /** Makes the table at least as wide as its visible columns' sizes (px) and scroll sideways when the screen is narrower, instead of squeezing them to fit. */
  fitToColumnSizes?: boolean;
  columnOrder?: string[];
  /** Makes rows draggable; called with the dragged row's id and the id of the row it was dropped on. */
  onRowReorder?: (fromRowId: string, toRowId: string) => void;
  /** Stable name for this grid; when set, the user's sort, column widths, hidden columns and column filters are remembered (in the database) and restored. */
  gridId?: string;
  /** Columns hidden until the user picks their own; they stay in the Columns list. */
  initialHidden?: string[];
  /** When the grid's data last loaded (react-query's `dataUpdatedAt`); shows a "Last refreshed … ago" caption. */
  updatedAt?: number;
  /** True while the data is being re-fetched, so the caption says so. */
  isRefreshing?: boolean;
  /** Reports whether any column filter is set, so the screen's Reset button can show. */
  onColumnFiltersActive?: (active: boolean) => void;
  /** Changing this value clears every column filter (the screen's Reset button bumps it). */
  resetFiltersKey?: number;
  /** An extra class for a row, such as a background that says something about it. */
  rowClassName?: (row: TData) => string | undefined;
  /** Adds a tick box to each row, and one in the header for every row the column filters leave showing. Not exported. */
  selection?: {
    isSelected: (rowId: string) => boolean;
    set: (rows: TData[], selected: boolean) => void;
    label: (row: TData) => string;
  };
}

/** Shortest grid worth fitting into what is left of the window: its headings, a row or two and the scroll bar. With less room than this the page scrolls instead. */
const SHORTEST = 120;

/**
 * How tall the grid's box may be so that it ends inside the window. Its sideways scroll bar is at the bottom of the box, so a box that
 * runs past the window hides the bar. Undefined (the style's own height) in a dialog, or when the grid starts too low to fit.
 */
function useHeightThatFits() {
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || element.closest('[role="dialog"]')) return;
    const measure = () => {
      // Where the box starts with everything scrolled to the top.
      let top = element.getBoundingClientRect().top;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) top += parent.scrollTop;
      const room = Math.floor(window.innerHeight - top - 16);
      setHeight(room >= SHORTEST ? room : undefined);
    };
    measure();
    window.addEventListener('resize', measure);
    // A notice or filter appearing above moves the grid down.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (element.parentElement) observer?.observe(element.parentElement);
    return () => { window.removeEventListener('resize', measure); observer?.disconnect(); };
  }, []);
  return { box, height };
}

/**
 * A cell's content. Screens build their columns on every render, so each cell function is new each time; drawn as a component (as flexRender
 * does) React would take it for a different one and replace the cell's buttons, losing the keyboard focus and any click under way. Called as
 * a function, what it returns is updated in place. So a cell function cannot use hooks: put those in a component that it returns.
 */
function cellContent<TData extends RowData>(cell: Cell<TData, unknown>) {
  const draw = cell.column.columnDef.cell;
  return typeof draw === 'function' ? draw(cell.getContext()) : draw;
}

const useStyles = makeStyles({
  row: {
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  viewport: {
    maxHeight: 'calc(100vh - 280px)',
    overflowX: 'auto',
    overflowY: 'auto',
  },
  dropTarget: {
    boxShadow: `inset 0 2px 0 ${tokens.colorBrandStroke1}`,
  },
  headerCell: {
    backgroundColor: tokens.colorNeutralBackground1,
    position: 'sticky',
    top: 0,
    zIndex: 1,
  },
  resizeHandle: {
    cursor: 'col-resize',
    height: '100%',
    position: 'absolute',
    right: 0,
    top: 0,
    width: '6px',
  },
});

export function DataTable<TData extends RowData>({ columns, data, getRowId, initialSorting, exportFileName, reverseColumns = false, fitToColumnSizes = false, columnOrder: requestedColumnOrder, onRowReorder, gridId, updatedAt, isRefreshing, onColumnFiltersActive, resetFiltersKey, selection, getSubRows, rowClassName, initialHidden }: DataTableProps<TData>) {
  const styles = useStyles();
  const fit = useHeightThatFits();
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [dropRowId, setDropRowId] = useState<string | null>(null);
  const saved = useSavedGrid(gridId, columns.map((column) => String(column.id)));
  const [sorting, setSorting] = useState<SortingState>(saved.sorting ?? initialSorting);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(saved.columnFilters ?? []);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(() => {
    const actionsColumn = columns.find((column) => column.id === 'actions');
    return { actions: actionsColumn?.size ?? 56, ...saved.columnSizing };
  });
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(saved.columnVisibility ?? Object.fromEntries((initialHidden ?? []).map((id) => [id, false])));
  useEffect(() => onColumnFiltersActive?.(columnFilters.length > 0), [columnFilters, onColumnFiltersActive]);
  const seenResetKey = useRef(resetFiltersKey);
  useEffect(() => {
    if (seenResetKey.current === resetFiltersKey) return;
    seenResetKey.current = resetFiltersKey;
    setColumnFilters([]);
  }, [resetFiltersKey]);
  const startedWith = useRef({ sorting, columnSizing, columnVisibility, columnFilters });
  useSaveGridPreferences(gridId, { sorting, columnSizing, columnVisibility, columnFilters }, startedWith.current);
  const [columnOrder] = useState(() => {
    const columnIds = columns.map((column) => String(column.id));
    if (requestedColumnOrder) return requestedColumnOrder.filter((columnId) => columnIds.includes(columnId));
    const dataColumnIds = columnIds.filter((columnId) => columnId !== 'actions');
    if (reverseColumns) dataColumnIds.reverse();
    return columnIds.includes('actions') ? ['actions', ...dataColumnIds] : dataColumnIds;
  });
  const [expanded, setExpanded] = useState<ExpandedState>(true);
  const table = useReactTable({
    columns,
    data,
    // Only grids with nested rows do any expanding. Fresh data must not close what was open.
    ...(getSubRows ? { getSubRows, getExpandedRowModel: getExpandedRowModel(), onExpandedChange: setExpanded, autoResetExpanded: false } : {}),
    // A match inside a case keeps the case in the list.
    filterFromLeafRows: true,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getRowId,
    getSortedRowModel: getSortedRowModel(),
    columnResizeMode: 'onChange',
    defaultColumn: { minSize: 80, size: 160 },
    enableColumnResizing: true,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnSizingChange: setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    state: { columnFilters, columnOrder, columnSizing, columnVisibility, sorting, expanded },
  });
  const exportCsv = () => {
    const exportColumns = table.getVisibleLeafColumns().filter((column) => column.id !== 'actions');
    downloadCsv(
      exportFileName,
      exportColumns.map((column) => typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id),
      table.getSortedRowModel().flatRows.map((row) => exportColumns.map((column) => row.getValue(column.id) as string | number | null | undefined)),
    );
  };

  // Widths are proportional so the grid always fits its container instead of forcing a horizontal scroll bar.
  const totalWidth = table.getTotalSize() || 1;
  const columnWidth = (size: number) => `${(size / totalWidth) * 100}%`;

  const hideableColumns = table.getAllLeafColumns().filter((column) => column.getCanHide());
  const say = useTerms();
  const columnLabel = (column: (typeof hideableColumns)[number]) => typeof column.columnDef.header === 'string' ? say(column.columnDef.header) : column.id;
  const visibleColumnIds = hideableColumns.filter((column) => column.getIsVisible()).map((column) => column.id);

  const shownRows = table.getRowModel().rows;
  const selectedShown = selection ? shownRows.filter((row) => selection.isSelected(row.id)).length : 0;
  const allShown = selectedShown > 0 && selectedShown === shownRows.length;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <Dropdown
          multiselect
          placeholder="Columns"
          selectedOptions={visibleColumnIds}
          value={`${visibleColumnIds.length} of ${hideableColumns.length} columns shown`}
          onOptionSelect={(_, data) => {
            if (!data.optionValue) return;
            const column = table.getColumn(data.optionValue);
            column?.toggleVisibility(!column.getIsVisible());
          }}
          style={{ minWidth: 220 }}
        >
          {hideableColumns.map((column) => (
            <Option key={column.id} value={column.id} text={columnLabel(column)}>
              {columnLabel(column)}
            </Option>
          ))}
        </Dropdown>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {updatedAt ? <LastRefreshed updatedAt={updatedAt} isRefreshing={isRefreshing} /> : null}
          <Button appearance="secondary" icon={<ArrowDownloadRegular />} onClick={exportCsv}>
            Export CSV
          </Button>
        </div>
      </div>
      <div ref={fit.box} className={styles.viewport} style={fit.height === undefined ? undefined : { maxHeight: fit.height }}>
      <Table style={{ width: '100%', minWidth: fitToColumnSizes ? table.getTotalSize() : table.getVisibleLeafColumns().length * 72 }}>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow
              key={headerGroup.id}
              style={{ gridTemplateColumns: table.getVisibleLeafColumns().map((column) => `${column.getSize()}px`).join(' ') }}
            >
              {selection && (
                <TableSelectionCell
                  className={styles.headerCell}
                  style={{ width: 44 }}
                  checked={allShown ? true : selectedShown > 0 ? 'mixed' : false}
                  onClick={() => selection.set(shownRows.map((row) => row.original), !allShown)}
                  checkboxIndicator={{ 'aria-label': 'Select all rows shown' }}
                />
              )}
              {headerGroup.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const headerLines = (header.column.columnDef.meta as DataTableColumnMeta | undefined)?.headerLines;
                return (
                  <TableHeaderCell
                    key={header.id}
                    className={styles.headerCell}
                    colSpan={header.colSpan}
                    sortable={header.column.getCanSort()}
                    sortDirection={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                    onClick={header.column.getToggleSortingHandler()}
                    style={{ width: columnWidth(header.getSize()) }}
                  >
                    {header.isPlaceholder ? null : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {headerLines
                          ? <span style={{ whiteSpace: 'nowrap' }}>{headerLines[0]} <br />{headerLines[1]}</span>
                          : typeof header.column.columnDef.header === 'string' ? say(header.column.columnDef.header) : flexRender(header.column.columnDef.header, header.getContext())}
                        {sorted && <span aria-label={`Sorted ${sorted === 'asc' ? 'ascending' : 'descending'}`}>{sorted === 'asc' ? '^' : 'v'}</span>}
                        {header.column.getCanFilter() && renderColumnFilter(header.column)}
                      </div>
                    )}
                    {header.column.getCanResize() && (
                      <div
                        aria-label={`Resize ${typeof header.column.columnDef.header === 'string' ? header.column.columnDef.header : header.column.id}`}
                        className={styles.resizeHandle}
                        onClick={(event) => event.stopPropagation()}
                        onDoubleClick={(event) => {
                          event.stopPropagation();
                          header.column.resetSize();
                        }}
                        onMouseDown={header.getResizeHandler()}
                        onTouchStart={header.getResizeHandler()}
                      />
                    )}
                  </TableHeaderCell>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow
              key={row.id}
              className={mergeClasses(styles.row, rowClassName?.(row.original), onRowReorder && dropRowId === row.id && dragRowId !== row.id ? styles.dropTarget : undefined)}
              {...(onRowReorder
                ? {
                    draggable: true,
                    onDragStart: (event: DragEvent<HTMLDivElement>) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', row.id);
                      setDragRowId(row.id);
                    },
                    onDragOver: (event: DragEvent<HTMLDivElement>) => {
                      if (dragRowId === null) return;
                      event.preventDefault();
                      setDropRowId(row.id);
                    },
                    onDrop: (event: DragEvent<HTMLDivElement>) => {
                      event.preventDefault();
                      if (dragRowId !== null && dragRowId !== row.id) onRowReorder(dragRowId, row.id);
                      setDragRowId(null);
                      setDropRowId(null);
                    },
                    onDragEnd: () => {
                      setDragRowId(null);
                      setDropRowId(null);
                    },
                  }
                : {})}
              style={{ gridTemplateColumns: table.getVisibleLeafColumns().map((column) => `${column.getSize()}px`).join(' ') }}
            >
              {selection && (
                <TableSelectionCell
                  style={{ width: 44 }}
                  checked={selection.isSelected(row.id)}
                  onClick={() => selection.set([row.original], !selection.isSelected(row.id))}
                  checkboxIndicator={{ 'aria-label': `Select ${selection.label(row.original)}` }}
                />
              )}
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} style={{ width: columnWidth(cell.column.getSize()) }}>{cellContent(cell)}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>
    </>
  );
}
