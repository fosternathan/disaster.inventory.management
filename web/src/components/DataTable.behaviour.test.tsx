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

  it('does not make rows draggable without a reorder handler', () => {
    render(<Table />)

    expect(screen.getAllByRole('row', { hidden: true }).slice(1).every((r) => r.getAttribute('draggable') !== 'true')).toBe(true)
  })
})
