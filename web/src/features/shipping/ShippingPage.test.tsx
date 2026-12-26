import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Shipment, ShipmentDetail } from '../../api/types'

const mocks = vi.hoisted(() => ({
  canEditEquipment: true,
  shipments: [] as unknown[],
  detail: undefined as unknown,
  inventory: [] as unknown[],
  find: vi.fn(),
  create: vi.fn(),
  ship: vi.fn(),
  receive: vi.fn(),
  cancel: vi.fn(),
  setTracking: vi.fn(),
  setShipDate: vi.fn(),
  role: 'Admin',
  warehouse: [] as unknown[],
}))

const mutation = (fn: ReturnType<typeof vi.fn>) => ({ mutate: fn, reset: vi.fn(), isPending: false, isError: false, error: null })
const query = (data: unknown) => ({ data, isLoading: false, isError: false, dataUpdatedAt: 0, isFetching: false })

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { role: mocks.role }, canEditEquipment: mocks.canEditEquipment, isAdmin: true, canEdit: true }) }))
vi.mock('../disaster-responses/disasterResponses.api', () => ({ useDrAccess: () => ({ data: undefined }) }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22', name: 'Tornado', status: 'Open' }, options: [], select: vi.fn() }) }))
vi.mock('../lookups/lookups.api', () => ({
  useLookupCategory: () => ({ options: [], codes: ['FedEx'], labelFor: (c: string) => c, optionsFor: () => [{ code: 'FedEx', name: 'FedEx' }, { code: 'Ups', name: 'UPS' }] }),
}))
vi.mock('../equipment/equipment.api', () => ({
  useLocations: () => query([
    { id: 1, code: 'HQ', name: 'Headquarters', isLogisticsCenter: false, dateClosed: null },
    { id: 2, code: 'LFC', name: 'Logistics Fulfillment Center', isLogisticsCenter: true, dateClosed: null },
  ]),
  useItemTypes: () => query([{ id: 5, name: 'CASE-VZN', description: 'Verizon case', isCase: true, isActive: true }, { id: 6, name: 'CELL-VS', description: 'Phone', isCase: false, isActive: true }]),
  useInventory: () => query(mocks.inventory),
}))
vi.mock('./shipping.api', () => ({
  useShipments: () => query(mocks.shipments),
  useAllDrsShipments: () => query(mocks.shipments),
  useShipment: () => ({ data: mocks.detail }),
  useCreateShipment: () => mutation(mocks.create),
  useSetTracking: () => mutation(mocks.setTracking),
  useShip: () => mutation(mocks.ship),
  useSetShipDate: () => mutation(mocks.setShipDate),
  useWarehouseCases: () => query(mocks.warehouse),
  useOtherDrDestinations: () => ({ data: [] }),
  useReceiveCase: () => mutation(mocks.receive),
  useCancelShipment: () => mutation(mocks.cancel),
  findByTracking: (...args: unknown[]) => mocks.find(...args),
  fetchShipmentDetail: vi.fn(async () => mocks.detail),
}))

import { ShippingPage } from './ShippingPage'

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter>{ui}</MemoryRouter></FluentProvider></QueryClientProvider>)

const shipment = (over: Partial<Shipment> = {}): Shipment => ({
  id: 1, fromLocationId: 2, fromName: 'Logistics Fulfillment Center', toLocationId: 1, toName: 'Headquarters', status: 'InTransit', isInbound: true,
  shippedAtUtc: '2026-12-01T00:00:00Z', receivedAtUtc: null, importFileName: '', caseCount: 2, receivedCaseCount: 1, itemCount: 6,
  trackingNumbers: '794600000022', createdAtUtc: '', createdBy: '', ...over,
})
const detail = (status: Shipment['status'] = 'InTransit'): ShipmentDetail => ({
  shipment: shipment({ status, ...(status === 'Draft' ? { shippedAtUtc: null } : {}) }),
  cases: [{
    id: 11, caseItemId: 100, caseItemNumber: 'CPK-C01', description: 'Cradlepoint Kit', trackingNumber: '794600000022', carrierCode: 'FedEx',
    isShipped: status !== 'Draft', isReceived: false, receivingNote: '',
    items: [{ id: 1, itemId: 101, itemNumber: 'CPK-0001', description: 'Router', isReceived: false }, { id: 2, itemId: 102, itemNumber: 'CPK-0002', description: 'Router', isReceived: false }],
  }],
})

beforeEach(() => {
  mocks.canEditEquipment = true
  mocks.shipments = [shipment(), shipment({ id: 2, status: 'Received', isInbound: false, toName: 'Logistics Fulfillment Center', fromName: 'Headquarters', trackingNumbers: '1Z999' })]
  mocks.detail = detail()
  mocks.inventory = []
  mocks.role = 'Admin'
  mocks.warehouse = []
  vi.clearAllMocks()
  localStorage.clear()
})
afterEach(cleanup)

describe('ShippingPage', () => {
  it('lists the shipments with direction, status and tracking numbers', () => {
    wrap(<ShippingPage />)
    expect(screen.getByText('794600000022')).toBeInTheDocument()
    expect(screen.getByText('In transit')).toBeInTheDocument()
    expect(screen.getAllByText('Received').length).toBeGreaterThan(0)
    expect(screen.getByText('Inbound')).toBeInTheDocument()
    expect(screen.getByText('Outbound')).toBeInTheDocument()
  })

  it('hides the send and expect actions from someone who cannot edit', () => {
    mocks.canEditEquipment = false
    wrap(<ShippingPage />)
    expect(screen.queryByRole('button', { name: /Send cases/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Expect shipment/, hidden: true })).toBeNull()
  })

  it('receives a case from its shipment without listing its items', async () => {
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getAllByRole('button', { name: /Open shipment/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Receive', hidden: true }))
    expect(screen.queryByLabelText('CPK-0002 – Router')).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Receive case CPK-C01', hidden: true }))

    expect(mocks.receive).toHaveBeenCalledWith({ caseId: 11, receivedItemIds: [101, 102], note: '' }, expect.anything())
  })

  it('offers Receive on a row with cases on the way, and not on a finished one or to someone who cannot edit', async () => {
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    expect(screen.getAllByRole('button', { name: /^Receive shipment from/ })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Receive shipment from Logistics Fulfillment Center' }))
    expect(await screen.findByRole('button', { name: 'Receive 1 case', hidden: true })).toBeInTheDocument()
    cleanup()

    mocks.canEditEquipment = false
    wrap(<ShippingPage />)
    expect(screen.queryByRole('button', { name: /^Receive shipment from/ })).toBeNull()
  })

  it('does not offer Receive when the role cannot receive at the destination, and says why', async () => {
    mocks.detail = { ...detail(), shipment: shipment({ toName: 'Logistics Fulfillment Center', canReceive: false }) }
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getAllByRole('button', { name: /Open shipment/ })[0])

    expect(await screen.findByText(/Your role cannot receive this shipment/, undefined, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Receive', hidden: true })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Receive case CPK-C01', hidden: true })).not.toBeInTheDocument()
  })

  it('keeps a receipt on the device when there is no signal and shows the case as waiting to send', async () => {
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    localStorage.clear()
    const user = userEvent.setup()
    wrap(<ShippingPage />)

    await user.click(screen.getAllByRole('button', { name: /Open shipment/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Receive', hidden: true }))
    await user.click(await screen.findByRole('button', { name: 'Receive case CPK-C01', hidden: true }))

    expect(mocks.receive).not.toHaveBeenCalled()
    expect(await screen.findByText('Saved, waiting to send')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('dims.offline.queue.v1')!)).toMatchObject([{ drId: 7, shipmentId: 1, caseId: 11, receivedItemIds: [101, 102], status: 'pending' }])
    offline.mockRestore()
  })

  it('queues the receipt when the request fails because the network dropped', async () => {
    mocks.receive.mockImplementationOnce((_body: unknown, opts: { onError: (e: unknown) => void }) => opts.onError(new Error('Network Error')))
    localStorage.clear()
    const user = userEvent.setup()
    wrap(<ShippingPage />)

    await user.click(screen.getAllByRole('button', { name: /Open shipment/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Receive', hidden: true }))
    await user.click(await screen.findByRole('button', { name: 'Receive case CPK-C01', hidden: true }))

    expect(await screen.findByText('Saved, waiting to send')).toBeInTheDocument()
  })

  it('cancels a shipment still being packed, which ships only through the check', async () => {
    mocks.detail = detail('Draft')
    mocks.shipments = [shipment({ status: 'Draft', isInbound: false, shippedAtUtc: null })]
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getByRole('button', { name: /Open shipment/ }))

    expect(await screen.findByRole('button', { name: 'Check and ship', hidden: true })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ship', hidden: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel shipment', hidden: true }))
    expect(mocks.cancel).toHaveBeenCalledWith(1, expect.anything())
  })

  it('corrects a case tracking number', async () => {
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getAllByRole('button', { name: /Open shipment/ })[0])

    const input = await screen.findByLabelText('Tracking number')
    fireEvent.change(input, { target: { value: '794600000099' } })
    await user.click(screen.getByRole('button', { name: 'Save tracking', hidden: true }))

    expect(mocks.setTracking).toHaveBeenCalledWith({ caseId: 11, trackingNumber: '794600000099', carrierCode: 'FedEx' })
  })

  it('expects a case from the LFC with its contents', async () => {
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getByRole('button', { name: /Expect shipment/, hidden: true }))

    await user.click(screen.getByRole('combobox', { name: /Arriving at/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /HQ/, hidden: true }))
    fireEvent.change(screen.getByLabelText(/Case number/), { target: { value: 'WF-C01' } })
    await user.click(screen.getByRole('combobox', { name: /Case type/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /CASE-VZN/, hidden: true }))
    await user.click(screen.getByRole('combobox', { name: /Item type of what is inside/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /CELL-VS/, hidden: true }))
    fireEvent.change(screen.getByLabelText(/Items in the case/), { target: { value: 'WF-P01, SN-1\nWF-P02' } })
    await user.click(screen.getByRole('button', { name: 'Add shipment', hidden: true }))

    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0][0]).toMatchObject({
      fromLocationId: 2, toLocationId: 1,
      expectedCases: [{ itemNumber: 'WF-C01', itemTypeId: 5, carrierCode: 'FedEx', items: [{ itemNumber: 'WF-P01', itemTypeId: 6, serialNumber: 'SN-1' }, { itemNumber: 'WF-P02', itemTypeId: 6 }] }],
    })
  })

  it('shows the ship date of a shipment and saves a correction', async () => {
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getAllByRole('button', { name: /Open shipment/ })[0])
    const date = await screen.findByLabelText('Ship date')
    expect(date).toHaveValue('2026-12-01')
    fireEvent.change(date, { target: { value: '2026-11-30' } })
    await user.click(screen.getByRole('button', { name: 'Save date', hidden: true }))
    expect(mocks.setShipDate).toHaveBeenCalledWith('2026-11-30')
  })

  it('does not let a DR user send from the center, or change a shipment it is packing', async () => {
    const user = userEvent.setup()
    mocks.role = 'DrUser'
    mocks.shipments = [shipment({ status: 'Draft', shippedAtUtc: null })]
    mocks.detail = { ...detail('Draft'), shipment: shipment({ status: 'Draft', shippedAtUtc: null, canSend: false }) }
    wrap(<ShippingPage />)
    await user.click(screen.getByRole('button', { name: /Open shipment/ }))
    expect(await screen.findByText(/is packing this shipment/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ship' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel shipment' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Send cases', hidden: true }))
    await user.click(screen.getByRole('combobox', { name: /From/, hidden: true }))
    expect(screen.queryByRole('option', { name: /Logistics Fulfillment Center/, hidden: true })).not.toBeInTheDocument()
  })
})
