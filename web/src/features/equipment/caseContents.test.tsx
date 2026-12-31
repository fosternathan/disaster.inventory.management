import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '../../components/DataTable'

const mocks = vi.hoisted(() => ({ save: vi.fn(), size: vi.fn(), accessories: vi.fn() }))
const type = (id: number, name: string, isCase: boolean, validCaseTypeIds: number[] = [], size?: number[]) => ({
  id, name, description: `${name} thing`, isCase, isActive: true, validCaseTypeIds, lengthInches: size?.[0] ?? null, widthInches: size?.[1] ?? null, heightInches: size?.[2] ?? null,
})
vi.mock('./equipment.api', () => ({
  useItemTypes: () => ({
    data: [type(1, 'CASE-BOX', true), type(2, 'CASE-VZN', true, [], [12, 9, 4]), type(3, 'CASE-WEBCAM', true, [], [5, 5, 5]), type(4, 'CELL-VS', false, [2]), { ...type(5, 'BAR', false), defaultAccessories: 'Battery, Holster' }],
    isLoading: false, isError: false,
  }),
  useSetItemTypeSize: () => ({ mutateAsync: mocks.size, isPending: false, error: null }),
  useSetItemTypeCases: () => ({ mutateAsync: mocks.save, isPending: false, error: null }),
  useSetItemTypeAccessories: () => ({ mutate: mocks.accessories, isPending: false, isError: false, error: null }),
}))
vi.mock('./accessories.api', () => ({
  useAccessories: () => ['Mouse', 'Battery'],
  useAddAccessory: () => ({ mutateAsync: vi.fn(async (n: string) => n), isPending: false, isError: false, error: null }),
}))
vi.mock('../../app/PreferencesContext', () => ({ usePreferences: () => ({ get: () => undefined, set: vi.fn(), remove: vi.fn() }) }))

import { CaseContentsPage } from './CaseContentsPage'

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={webLightTheme}><MemoryRouter>{ui}</MemoryRouter></FluentProvider>)
beforeEach(() => { vi.clearAllMocks(); localStorage.clear() })
afterEach(cleanup)

describe('CaseContentsPage', () => {
  it('shows where each item type ships and saves a change, without offering the box', async () => {
    const user = userEvent.setup()
    wrap(<CaseContentsPage />)
    expect(screen.getAllByText('Any case').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Edit the size and cases for BAR' }))
    expect(screen.queryByRole('checkbox', { name: /CASE-BOX/, hidden: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /CASE-WEBCAM/, hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.save.mock.calls[0][0]).toEqual({ id: 5, caseTypeIds: [3] })
  })

  // Scenario 268.
  it('lists items and cases on their own tabs', async () => {
    const user = userEvent.setup()
    wrap(<CaseContentsPage />)
    expect(screen.getByRole('button', { name: 'Edit the size and cases for BAR' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit the size and cases for CASE-VZN' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Cases' }))
    expect(screen.getByRole('button', { name: 'Edit the size and cases for CASE-VZN' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit the size and cases for BAR' })).not.toBeInTheDocument()
  })

  it('marks which cases are big enough for the size typed, and ticks them', async () => {
    const user = userEvent.setup()
    wrap(<CaseContentsPage />)
    await user.click(screen.getByRole('button', { name: 'Edit the size and cases for BAR' }))
    const box = (label: RegExp) => screen.getByLabelText(label)
    await user.type(box(/Length/), '10')
    expect(screen.getByText(/Give all three measurements, or none/)).toBeInTheDocument()
    await user.type(box(/Width/), '6')
    await user.type(box(/Height/), '3')
    expect(screen.getByRole('checkbox', { name: /CASE-VZN.*big enough/, hidden: true })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /CASE-WEBCAM.*too small/, hidden: true })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tick the 1 big enough', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.size).toHaveBeenCalledWith({ id: 5, lengthInches: 10, widthInches: 6, heightInches: 3, capacity: null })
    expect(mocks.save).toHaveBeenCalledWith({ id: 5, caseTypeIds: [2] })
  })

  // Scenario 296 in docs/test-scenarios.md.
  it('lists the default accessories of each type and changes them', async () => {
    const user = userEvent.setup()
    wrap(<CaseContentsPage />)
    expect(screen.getByText('Battery, Holster')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Default accessories for BAR' }))
    // One that is not on the shared list is there too.
    expect(screen.getByRole('checkbox', { name: 'Holster', hidden: true })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: 'Battery', hidden: true }))
    // Clicking a name changes that tick, not the first one.
    await user.click(screen.getByText('Mouse'))
    await user.type(screen.getByLabelText(/Other accessories/), 'USB Cable, ')
    await user.click(screen.getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.accessories.mock.calls[0][0]).toEqual({ id: 5, accessories: ['Mouse', 'Holster', 'USB Cable'] })
  })
})

interface Row { id: number; name: string; inside?: Row[] }
const columns: ColumnDef<Row>[] = [{
  id: 'name', accessorFn: (r) => r.name, header: 'Name',
  cell: ({ row }) => <span>{row.getCanExpand() && <button onClick={row.getToggleExpandedHandler()}>toggle</button>}{row.original.name}</span>,
}]

describe('DataTable nested rows', () => {
  it('shows what is in a case under it, and hides it when closed', async () => {
    const user = userEvent.setup()
    wrap(<DataTable columns={columns} data={[{ id: 1, name: 'BOX-0001', inside: [{ id: 2, name: 'BAR-0001' }] }]} getSubRows={(r: Row) => r.inside}
      getRowId={(r) => String(r.id)} initialSorting={[]} exportFileName="x.csv" />)
    expect(screen.getByText('BAR-0001')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'toggle' }))
    expect(screen.queryByText('BAR-0001')).not.toBeInTheDocument()
  })
})
