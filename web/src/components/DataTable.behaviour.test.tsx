import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import type { ColumnDef } from '@tanstack/react-table'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DataTable } from './DataTable'

afterEach(() => cleanup())

type Item = { id: number; name: string; city: string }
const ITEMS: Item[] = [
  { id: 1, name: 'Beth', city: 'Tampa' },
  { id: 2, name: 'Alex', city: 'Orlando' },
  { id: 3, name: 'Cara', city: 'Tampa' },
]
const COLUMNS: ColumnDef<Item>[] = [
  { id: 'name', accessorKey: 'name', header: 'Name' },
  { id: 'city', accessorKey: 'city', header: 'City' },
]

const names = () => screen.getAllByRole('row', { hidden: true }).slice(1).map((r) => within(r).getAllByRole('cell', { hidden: true })[0].textContent)

function Table(props: Partial<React.ComponentProps<typeof DataTable<Item>>>) {
  return (
    <FluentProvider theme={webLightTheme}>
      <DataTable columns={COLUMNS} data={ITEMS} getRowId={(i) => String(i.id)} initialSorting={[]} exportFileName="items.csv" {...props} />
    </FluentProvider>
  )
}

describe('DataTable behaviour', () => {
  it('keeps the given column order and drops requested columns that do not exist', () => {
    render(<Table columnOrder={['city', 'missing', 'name']} />)

    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers[0]).toContain('City')
    expect(headers[1]).toContain('Name')
    expect(headers).toHaveLength(2)
  })

  it('reverses the data columns when asked', () => {
    render(<Table reverseColumns />)

    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers[0]).toContain('City')
  })

  it('reports whether any column filter is set, and clears them when the reset key changes', async () => {
    const user = userEvent.setup()
    const onActive = vi.fn()
    const { rerender } = render(<Table onColumnFiltersActive={onActive} resetFiltersKey={0} />)
    expect(onActive).toHaveBeenLastCalledWith(false)

    await user.click(screen.getByRole('button', { name: 'Filter City' }))
    await user.type(await screen.findByPlaceholderText('Contains...'), 'orl')
    expect(names()).toEqual(['Alex'])
    expect(onActive).toHaveBeenLastCalledWith(true)

    rerender(<Table onColumnFiltersActive={onActive} resetFiltersKey={1} />)

    await waitFor(() => expect(names()).toEqual(['Beth', 'Alex', 'Cara']))
    expect(onActive).toHaveBeenLastCalledWith(false)
  })

  it('shows when the data was last refreshed only for a polling query', () => {
    const { rerender } = render(<Table />)
    expect(screen.queryByText(/Last refreshed|Refreshing/)).toBeNull()

    rerender(<Table updatedAt={Date.now()} isRefreshing={false} />)

    expect(screen.getByText(/Last refreshed/)).toBeTruthy()
  })

  it('reorders rows by dragging one onto another, and never onto itself', () => {
    const onRowReorder = vi.fn()
    render(<Table onRowReorder={onRowReorder} />)
    const rows = screen.getAllByRole('row', { hidden: true }).slice(1)
    const data = { effectAllowed: '', setData: vi.fn() }

    fireEvent.dragStart(rows[0], { dataTransfer: data })
    fireEvent.dragOver(rows[2], { dataTransfer: data })
    fireEvent.drop(rows[2], { dataTransfer: data })
    expect(onRowReorder).toHaveBeenCalledWith('1', '3')

    onRowReorder.mockClear()
    fireEvent.dragStart(rows[1], { dataTransfer: data })
    fireEvent.drop(rows[1], { dataTransfer: data })
    expect(onRowReorder).not.toHaveBeenCalled()
  })

  describe('when the page redraws, with its columns built again', () => {
    const onOpen = vi.fn()
    function Page({ data = ITEMS, note = 'first' }: { data?: Item[]; note?: string }) {
      return <Table data={data} columns={[...COLUMNS, { id: 'actions', header: '', cell: ({ row }) => <button aria-label={`Open ${row.original.name}`} onClick={() => onOpen(note)}>{note}</button> }]} />
    }

    it('keeps the buttons in its rows, so the focus and a click under way are not lost', () => {
      onOpen.mockClear()
      const { rerender } = render(<Page />)
      const button = screen.getByRole('button', { name: 'Open Beth' })
      button.focus()
      fireEvent.mouseDown(button)

      rerender(<Page />)

      expect(button).toBeInTheDocument()
      expect(button).toHaveFocus()
      fireEvent.mouseUp(button)
      fireEvent.click(button)
      expect(onOpen).toHaveBeenCalledTimes(1)
    })

    it('shows what the page and the data now say, and acts on it', async () => {
      const user = userEvent.setup()
      onOpen.mockClear()
      const { rerender } = render(<Page />)

      rerender(<Page note="second" data={[{ ...ITEMS[0], name: 'Bethany' }, ITEMS[1]]} />)

      expect(screen.queryByRole('button', { name: 'Open Cara' })).toBeNull()
      const button = screen.getByRole('button', { name: 'Open Bethany' })
      expect(button).toHaveTextContent('second')
      await user.click(button)
      expect(onOpen).toHaveBeenCalledWith('second')
    })
  })

  it('keeps each button with its own row when the rows are sorted, and updates one that shows what is open', async () => {
    const user = userEvent.setup()
    const opened = vi.fn()
    type Node = Item & { inside?: Node[] }
    const nodes: Node[] = [{ ...ITEMS[0], inside: [{ id: 9, name: 'Inner', city: 'Tampa' }] }, ITEMS[1]]
    const columns: ColumnDef<Node>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name' },
      {
        id: 'actions', header: '',
        cell: ({ row }) => <><button onClick={() => opened(row.original.id)}>{`Open ${row.original.name}`}</button>{row.getCanExpand() && <button aria-expanded={row.getIsExpanded()} onClick={row.getToggleExpandedHandler()}>Inside</button>}</>,
      },
    ]
    render(<FluentProvider theme={webLightTheme}><DataTable columns={columns} data={nodes} getRowId={(i) => String(i.id)} getSubRows={(n) => n.inside} initialSorting={[]} exportFileName="n.csv" /></FluentProvider>)
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('button', { name: 'Inside' }))
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Open Inner' })).toBeNull()

    await user.click(screen.getByRole('columnheader', { name: /Name/ }))
    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]).getByRole('button', { name: 'Open Alex' })).toBeInTheDocument()
    await user.click(within(rows[0]).getByRole('button', { name: 'Open Alex' }))
    expect(opened).toHaveBeenCalledWith(2)
  })

  it('does not make rows draggable without a reorder handler', () => {
    render(<Table />)

    expect(screen.getAllByRole('row', { hidden: true }).slice(1).every((r) => r.getAttribute('draggable') !== 'true')).toBe(true)
  })
})
