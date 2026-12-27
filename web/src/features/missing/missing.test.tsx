import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ found: vi.fn(), confirm: vi.fn(), waiting: [] as unknown[] }))

vi.mock('./missing.api', () => ({
  useMissingStock: () => ({ data: [{ id: 5, itemNumber: 'LT-9', description: 'Laptop', serialNumber: 'S9', itemTypeName: 'LT', disasterResponseId: 1, drNumber: '466-22', missingSinceUtc: '2026-12-01T00:00:00Z' }] }),
  useFoundPlaces: () => ({ data: [{ id: 3, code: 'DROHQ', name: 'Headquarters', drNumber: '123-23' }] }),
  useRecordFound: () => ({ mutate: mocks.found, isPending: false, isError: false }),
  useConfirmations: () => ({ data: mocks.waiting }),
  useConfirmItem: () => ({ mutate: mocks.confirm, isPending: false, isError: false }),
}))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7 } }) }))
vi.mock('../../components/DataTable', () => ({
  DataTable: ({ columns, data }: { columns: { id: string; cell?: (c: { row: { original: unknown } }) => React.ReactNode }[]; data: { id: number; itemNumber: string }[] }) => (
    <ul>{data.map((d) => <li key={d.id}>{d.itemNumber}{columns.find((c) => c.id === 'actions')!.cell!({ row: { original: d } })}</li>)}</ul>
  ),
}))

import { ConfirmationsNotice } from './ConfirmationsNotice'
import { MissingStockPage } from './MissingStockPage'

const wrap = (ui: React.ReactElement) => render(<MemoryRouter><FluentProvider theme={webLightTheme}>{ui}</FluentProvider></MemoryRouter>)
beforeEach(() => { vi.clearAllMocks(); mocks.waiting = [] })
afterEach(cleanup)

describe('MissingStockPage', () => {
  it('records where a missing item is', async () => {
    const user = userEvent.setup()
    wrap(<MissingStockPage />)
    await user.click(screen.getByRole('button', { name: 'Record where LT-9 is' }))
    await user.click(screen.getByRole('combobox', { name: 'Location', hidden: true }))
    await user.click(await screen.findByRole('option', { name: /DR 123-23/, hidden: true }))

    expect(screen.getByText(/It joins DR 123-23's inventory/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Record it there', hidden: true }))
    expect(mocks.found.mock.calls[0][0]).toEqual({ id: 5, locationId: 3 })
  })
})

describe('ConfirmationsNotice', () => {
  it('shows nothing when nothing is waiting', () => {
    wrap(<ConfirmationsNotice />)
    expect(screen.queryByText(/added/)).not.toBeInTheDocument()
  })

  it('asks whether each added item is at the site', async () => {
    mocks.waiting = [{ id: 4, itemNumber: 'FOUND-1', description: 'Scanner', itemTypeName: 'BAR', locationName: 'Headquarters' }]
    const user = userEvent.setup()
    wrap(<ConfirmationsNotice />)
    expect(screen.getByText('1 item was added')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'FOUND-1 is not here' }))
    await user.click(screen.getByRole('button', { name: 'FOUND-1 is here' }))

    expect(mocks.confirm.mock.calls.map((c) => c[0])).toEqual([{ id: 4, present: false }, { id: 4, present: true }])
  })
})
