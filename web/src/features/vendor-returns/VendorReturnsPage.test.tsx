import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ canEditEquipment: true, create: vi.fn(), tracking: vi.fn(), undo: vi.fn() }))

const mutation = (fn: ReturnType<typeof vi.fn>) => ({ mutate: fn, isPending: false, isError: false, error: null })
const query = (data: unknown) => ({ data, isLoading: false, isError: false, dataUpdatedAt: 0, isFetching: false })

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ canEditEquipment: mocks.canEditEquipment }) }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))
vi.mock('../equipment/equipment.api', () => ({
  useVendors: () => query([{ id: 2, companyName: 'Logistics National Headquarters' }]),
  useLocations: () => query([{ id: 1, code: 'HQ', name: 'Headquarters', isLogisticsCenter: false, dateClosed: null }]),
}))
vi.mock('./vendorReturns.api', () => ({
  useVendorReturns: () => query([{ id: 9, itemId: 4, itemNumber: 'OKI-0001', description: 'Printer', itemType: 'PRN-OKI', serialNumber: 'SN-1', vendorId: 2, vendorName: 'Logistics National Headquarters', returnedAtUtc: '2026-12-20T12:00:00Z', methodCode: 'Manual', trackingNumber: '', reason: '', caseNumber: '' }]),
  useReturnOptions: () => query({
    methods: [{ code: 'Manual', name: 'Manually shipped' }, { code: 'FedExOnline', name: 'FedEx Online' }],
    items: [
      { id: 11, itemNumber: 'RTV-C01', description: 'Laptops', serialNumber: '', vendorId: 2, isCase: true, contentCount: 2, blocker: '' },
      { id: 12, itemNumber: 'VZH5-C01', description: 'Hot spots', serialNumber: '', vendorId: 2, isCase: true, contentCount: 5, blocker: '1 of its items is issued, in transit or missing.' },
      { id: 13, itemNumber: 'OTHER-1', description: 'Another vendor', serialNumber: '', vendorId: 3, isCase: false, contentCount: 0, blocker: '' },
    ],
  }),
  useCreateReturn: () => mutation(mocks.create),
  useSetReturnTracking: () => mutation(mocks.tracking),
  useUndoReturn: () => mutation(mocks.undo),
}))

import { VendorReturnsPage } from './VendorReturnsPage'

const wrap = () => render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><VendorReturnsPage /></MemoryRouter></FluentProvider></QueryClientProvider>)
const pick = async (user: ReturnType<typeof userEvent.setup>, label: RegExp, option: RegExp) => {
  // The dialog's modalizer can leave its content aria-hidden for a moment (testing-standard).
  await user.click(await screen.findByRole('combobox', { name: label, hidden: true }))
  await user.click(await screen.findByRole('option', { name: option, hidden: true }))
}

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); mocks.canEditEquipment = true })
afterEach(() => cleanup())

describe('VendorReturnsPage', () => {
  it('returns a case to its vendor, needing a tracking number for FedEx Online', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Return to vendor' }))
    await pick(user, /Vendor/, /Logistics/)
    await pick(user, /going back/, /FedEx Online/)
    expect(screen.queryByText(/OTHER-1/)).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /VZH5-C01.*missing/, hidden: true })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /RTV-C01/, hidden: true }))
    const submit = screen.getByRole('button', { name: 'Return', hidden: true })
    expect(submit).toBeDisabled()
    await user.type(screen.getByLabelText('Tracking number for RTV-C01'), '7946')
    await user.click(submit)
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ vendorId: 2, methodCode: 'FedExOnline', lines: [{ itemId: 11, trackingNumber: '7946' }] })
  })

  it('saves a tracking number added later', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Tracking number for OKI-0001' }))
    await user.type(screen.getByLabelText('Tracking number'), '123')
    await user.click(screen.getByRole('button', { name: 'Save', hidden: true }))
    expect(mocks.tracking.mock.calls[0][0]).toEqual({ id: 9, trackingNumber: '123' })
  })

  it('undoes a return into a chosen location', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Undo return of OKI-0001' }))
    await pick(user, /Put it back/, /Headquarters/)
    await user.click(screen.getByRole('button', { name: 'Undo return', hidden: true }))
    expect(mocks.undo.mock.calls[0][0]).toEqual({ id: 9, locationId: 1 })
  })

  it('offers a viewer no actions', () => {
    mocks.canEditEquipment = false
    wrap()
    expect(screen.getByText('OKI-0001')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Return to vendor' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Undo return/ })).not.toBeInTheDocument()
  })
})
