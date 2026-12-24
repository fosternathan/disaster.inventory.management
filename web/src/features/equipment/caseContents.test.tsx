import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '../../components/DataTable'

const mocks = vi.hoisted(() => ({ save: vi.fn() }))
const type = (id: number, name: string, isCase: boolean, validCaseTypeIds: number[] = []) => ({ id, name, description: `${name} thing`, isCase, isActive: true, validCaseTypeIds })
vi.mock('./equipment.api', () => ({
  useItemTypes: () => ({ data: [type(1, 'CASE-BOX', true), type(2, 'CASE-VZN', true), type(3, 'CASE-WEBCAM', true), type(4, 'CELL-VS', false, [2]), type(5, 'BAR', false)], isLoading: false, isError: false }),
  useSetItemTypeCases: () => ({ mutate: mocks.save, isPending: false, isError: false, error: null }),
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
    expect(screen.getByText('Any case')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit the cases for BAR' }))
    expect(screen.queryByRole('checkbox', { name: /CASE-BOX/, hidden: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /CASE-WEBCAM/, hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.save.mock.calls[0][0]).toEqual({ id: 5, caseTypeIds: [3] })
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
