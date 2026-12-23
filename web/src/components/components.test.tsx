import { act, cleanup, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { ColumnDef, Row } from '@tanstack/react-table'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataTable } from './DataTable'
import { booleanFilter, dateRangeFilter } from './columnFilters'
import { downloadCsv } from './downloadCsv'
import { EntityLink } from './EntityLink'
import { PageHeader } from './PageHeader'
import { useIsMobile } from '../app/useIsMobile'

afterEach(() => cleanup())

describe('downloadCsv', () => {
  let blob: Blob | undefined
  let click: ReturnType<typeof vi.spyOn> | undefined

  beforeEach(() => {
    blob = undefined
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return 'blob:test' })
    URL.revokeObjectURL = vi.fn()
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  it('quotes every value, escapes quotes, and names the file', async () => {
    downloadCsv('clients.csv', ['Name', 'Notes'], [['Smith, Alex', 'Said "hi"'], ['Jones', null]])

    expect((click?.mock.contexts[0] as HTMLAnchorElement | undefined)?.download).toBe('clients.csv')
    // UTF-8 BOM so Excel reads accented names correctly (Blob.text() strips it when decoding, so check the bytes).
    expect(Array.from(new Uint8Array(await blob!.arrayBuffer())).slice(0, 3)).toEqual([0xef, 0xbb, 0xbf])
    expect(await blob!.text()).toBe('"Name","Notes"\r\n"Smith, Alex","Said ""hi"""\r\n"Jones",""')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
  })

  it.each(['=SUM(A1)', '+1', '-1', '@cmd', '\t=1+1', '\r=1+1'])('neutralizes spreadsheet formula injection in %j', async (value) => {
    downloadCsv('x.csv', ['V'], [[value]])

    expect(await blob!.text()).toContain(`"'${value}"`)
  })
})

describe('column filter functions', () => {
  const row = (value: unknown) => ({ getValue: () => value }) as unknown as Row<unknown>

  it.each([
    ['2026-11-05', ['2026-11-01', '2026-11-10'], true],
    ['2026-11-01', ['2026-11-01', '2026-11-01'], true],
    ['2026-10-31', ['2026-11-01', ''], false],
    ['2026-11-11', ['', '2026-11-10'], false],
    ['', ['2026-11-01', ''], false],
    ['2026-11-05', ['', ''], true],
  ])('dateRangeFilter(%s, %j) → %s', (value, range, expected) => {
    expect(dateRangeFilter(row(value), 'col', range, () => {})).toBe(expected)
  })

  it.each([
    [true, 'true', true],
    [false, 'true', false],
    [false, 'false', true],
    [true, undefined, true],
  ])('booleanFilter(%s, %s) → %s', (value, filter, expected) => {
    expect(booleanFilter(row(value), 'col', filter, () => {})).toBe(expected)
  })
})

type Person = { id: number; name: string; city: string }
const PEOPLE: Person[] = [
  { id: 1, name: 'Beth', city: 'Tampa' },
  { id: 2, name: 'Alex', city: 'Orlando' },
  { id: 3, name: 'Cara', city: 'Tampa' },
]
const COLUMNS: ColumnDef<Person>[] = [
  { id: 'actions', header: '', size: 56, enableSorting: false, enableColumnFilter: false, enableHiding: false, cell: ({ row }) => <button>Open {row.original.name}</button> },
  { id: 'name', accessorKey: 'name', header: 'Name' },
  { id: 'city', accessorKey: 'city', header: 'City' },
]

describe('DataTable (grid standard)', () => {
  const renderTable = () => {
    const user = userEvent.setup()
    render(
      <FluentProvider theme={webLightTheme}>
        <DataTable columns={COLUMNS} data={PEOPLE} getRowId={(p) => String(p.id)} initialSorting={[{ id: 'name', desc: false }]} exportFileName="people.csv" />
      </FluentProvider>,
    )
    return user
  }
  const names = () => screen.getAllByRole('row', { hidden: true }).slice(1).map((r) => within(r).getAllByRole('cell', { hidden: true })[1].textContent)

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:test')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  it('with fitToColumnSizes the table is at least as wide as its columns (px) instead of squeezing them', () => {
    const sized: ColumnDef<Person>[] = [
      { id: 'name', accessorKey: 'name', header: 'Name', size: 300 },
      { id: 'city', accessorKey: 'city', header: 'City', size: 500 },
    ]
    const widthOf = (fit: boolean) => {
      const { container, unmount } = render(
        <FluentProvider theme={webLightTheme}>
          <DataTable columns={sized} data={PEOPLE} getRowId={(p) => String(p.id)} initialSorting={[]} exportFileName="p.csv" fitToColumnSizes={fit} />
        </FluentProvider>,
      )
      const width = (container.querySelector('[role="table"], table') as HTMLElement).style.minWidth
      unmount()
      return width
    }
    expect(widthOf(true)).toBe('800px')
    expect(widthOf(false)).toBe('144px')
  })

  it('applies the initial sort and toggles on header click', async () => {
    const user = renderTable()
    expect(names()).toEqual(['Alex', 'Beth', 'Cara'])

    await user.click(screen.getByRole('columnheader', { name: /Name/ }))

    expect(names()).toEqual(['Cara', 'Beth', 'Alex'])
  })

  it('filters with the per-column text filter', async () => {
    const user = renderTable()

    await user.click(screen.getByRole('button', { name: 'Filter City' }))
    await user.type(await screen.findByPlaceholderText('Contains...'), 'tam')

    expect(names()).toEqual(['Beth', 'Cara'])
  })

  it('lists only hideable columns and hides one', async () => {
    const user = renderTable()
    const columns = screen.getByRole('combobox')
    expect(columns).toHaveDisplayValue('2 of 2 columns shown')

    await user.click(columns)
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'City', hidden: true }))

    expect(columns).toHaveDisplayValue('1 of 2 columns shown')
    expect(screen.queryByRole('columnheader', { name: /City/, hidden: true })).not.toBeInTheDocument()
  })

  it('puts the actions column first and gives every column a resize handle except actions', () => {
    renderTable()

    const headers = screen.getAllByRole('columnheader')
    expect(headers[0]).toHaveTextContent('')
    expect(screen.getByLabelText('Resize Name')).toBeInTheDocument()
    expect(screen.getByLabelText('Resize City')).toBeInTheDocument()
  })

  it('exports visible columns (never actions) in the current order', async () => {
    const user = renderTable()
    const click = vi.mocked(HTMLAnchorElement.prototype.click)
    let csv = ''
    vi.mocked(URL.createObjectURL).mockImplementation((b) => { void (b as Blob).text().then((t) => { csv = t }); return 'blob:test' })

    await user.click(screen.getByRole('button', { name: /Export CSV/ }))
    await vi.waitFor(() => expect(csv).not.toBe(''))

    expect(click).toHaveBeenCalled()
    expect(csv).toBe('"Name","City"\r\n"Alex","Orlando"\r\n"Beth","Tampa"\r\n"Cara","Tampa"')
  })
})

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="state">{JSON.stringify(location.state)}</span>
}

describe('EntityLink', () => {
  it('navigates to the related screen with edit id, breadcrumb label and search', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/clients']}>
        <Routes>
          <Route path="/clients" element={<EntityLink to="/inventory" editId={4} search="123-26" fromLabel="Clients">123-26C-Smith-01</EntityLink>} />
          <Route path="/inventory" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    )

    await user.click(screen.getByText('123-26C-Smith-01'))

    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({ editId: 4, fromLabel: 'Clients', search: '123-26' })
  })

  it('renders a dash when there is nothing to link', () => {
    render(<MemoryRouter><EntityLink to="/x" fromLabel="Y">{null}</EntityLink></MemoryRouter>)

    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('PageHeader', () => {
  const renderAt = (state: unknown) => render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={['/home', { pathname: '/clients', state }]} initialIndex={1}>
        <Routes>
          <Route path="/clients" element={<PageHeader title="Clients" actions={<button>New Client</button>} />} />
          <Route path="/home" element={<span>Home page</span>} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )

  it('shows the title and actions without a breadcrumb on normal navigation', () => {
    renderAt(null)

    expect(screen.getByText('Clients')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New Client' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Home' })).not.toBeInTheDocument()
  })

  it('can label the current breadcrumb item differently from the title', () => {
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter initialEntries={[{ pathname: '/r', state: { fromLabel: 'Accrual Report' } }]}>
          <Routes>
            <Route path="/r" element={<PageHeader title="Accrual Report" breadcrumbLabel="Power BI" />} />
          </Routes>
        </MemoryRouter>
      </FluentProvider>,
    )

    expect(screen.getByRole('button', { name: 'Accrual Report' })).toBeInTheDocument()
    expect(screen.getByText('Power BI')).toBeInTheDocument()
  })

  it('shows a breadcrumb back to where the user came from', async () => {
    const user = userEvent.setup()
    renderAt({ fromLabel: 'Home' })

    await user.click(screen.getByRole('button', { name: 'Home' }))

    expect(screen.getByText('Home page')).toBeInTheDocument()
  })
})

describe('useIsMobile', () => {
  it('tracks the mobile media query', () => {
    let listener: ((e: MediaQueryListEvent) => void) | undefined
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => { listener = l },
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia

    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(false)

    act(() => listener!({ matches: true } as MediaQueryListEvent))
    expect(result.current).toBe(true)
  })
})
