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
    expect(screen.queryByRole('button', { name: /Expect shipment/ })).toBeNull()
  })

  it('opens the case for a scanned tracking number and receives it with an item left out', async () => {
    mocks.find.mockResolvedValue({ shipmentId: 1, shipmentCaseId: 11, isReceived: false })
    const user = userEvent.setup()
    wrap(<ShippingPage />)

    await user.type(screen.getByLabelText('Scan a tracking number to receive'), '794600000022{Enter}')

    expect(mocks.find).toHaveBeenCalledWith(7, '794600000022')
    await screen.findByRole('button', { name: 'Receive case CPK-C01', hidden: true })
    await user.click(screen.getByLabelText('CPK-0002 – Router'))
    expect(screen.getByText('1 item will be marked missing.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Receive case CPK-C01', hidden: true }))

    expect(mocks.receive).toHaveBeenCalledWith({ caseId: 11, receivedItemIds: [101], note: '' }, expect.anything())
  })

  it('does not offer Receive when the role cannot receive at the destination, and says why', async () => {
    mocks.detail = { ...detail(), shipment: shipment({ toName: 'Logistics Fulfillment Center', canReceive: false }) }
    mocks.find.mockResolvedValue({ shipmentId: 1, shipmentCaseId: 11, isReceived: false })
    const user = userEvent.setup()
    wrap(<ShippingPage />)

    await user.type(screen.getByLabelText('Scan a tracking number to receive'), '794600000022{Enter}')

    expect(await screen.findByText(/Your role cannot receive this shipment/, undefined, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Receive', hidden: true })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Receive case CPK-C01', hidden: true })).not.toBeInTheDocument()
  })

  it('keeps a receipt on the device when there is no signal and shows the case as waiting to send', async () => {
    mocks.find.mockResolvedValue({ shipmentId: 1, shipmentCaseId: 11, isReceived: false })
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    localStorage.clear()
    const user = userEvent.setup()
    wrap(<ShippingPage />)

    await user.type(screen.getByLabelText('Scan a tracking number to receive'), '794600000022{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Receive case CPK-C01', hidden: true }))

    expect(mocks.receive).not.toHaveBeenCalled()
    expect(await screen.findByText('Saved, waiting to send')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('dims.offline.queue.v1')!)).toMatchObject([{ drId: 7, shipmentId: 1, caseId: 11, receivedItemIds: [101, 102], status: 'pending' }])
    offline.mockRestore()
  })

  it('queues the receipt when the request fails because the network dropped', async () => {
    mocks.find.mockResolvedValue({ shipmentId: 1, shipmentCaseId: 11, isReceived: false })
    mocks.receive.mockImplementationOnce((_body: unknown, opts: { onError: (e: unknown) => void }) => opts.onError(new Error('Network Error')))
    localStorage.clear()
    const user = userEvent.setup()
    wrap(<ShippingPage />)

    await user.type(screen.getByLabelText('Scan a tracking number to receive'), '794600000022{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Receive case CPK-C01', hidden: true }))

    expect(await screen.findByText('Saved, waiting to send')).toBeInTheDocument()
  })

  it('says so when a scanned tracking number matches nothing', async () => {
    mocks.find.mockResolvedValue(null)
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.type(screen.getByLabelText('Scan a tracking number to receive'), 'NOPE{Enter}')
    expect(await screen.findByText('No case on a shipment has tracking number NOPE.')).toBeInTheDocument()
  })

  it('ships or cancels a shipment that is still being packed', async () => {
    mocks.detail = detail('Draft')
    mocks.shipments = [shipment({ status: 'Draft', isInbound: false, shippedAtUtc: null })]
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getByRole('button', { name: /Open shipment/ }))

    // Nothing ships until the contents of each case have been checked.
    const ship = await screen.findByRole('button', { name: 'Ship' })
    expect(ship).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /CPK-0002/ }))
    expect(screen.getByText('CPK-0002 will be taken out of the case and stay in stock here.')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'I have checked what is in CPK-C01' }))
    fireEvent.change(screen.getByLabelText(/Ship date/), { target: { value: '2026-12-20' } })
    await user.click(ship)
    expect(mocks.ship).toHaveBeenCalledWith({ shipDate: '2026-12-20', cases: [{ caseId: 11, itemIds: [101], leftOutIds: [102] }] })
    await user.click(screen.getByRole('button', { name: 'Cancel shipment' }))
    expect(mocks.cancel).toHaveBeenCalledWith(1, expect.anything())
  })

  it('corrects a case tracking number', async () => {
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getAllByRole('button', { name: /Open shipment/ })[0])

    const input = await screen.findByLabelText('Tracking number')
    fireEvent.change(input, { target: { value: '794600000099' } })
    await user.click(screen.getByRole('button', { name: 'Save tracking' }))

    expect(mocks.setTracking).toHaveBeenCalledWith({ caseId: 11, trackingNumber: '794600000099', carrierCode: 'FedEx' })
  })

  it('sends a case in stock with its own tracking number', async () => {
    mocks.inventory = [{ id: 40, itemNumber: 'VZN-0001', description: 'Verizon case', isCase: true, parentCaseId: null, childCount: 7 }]
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getByRole('button', { name: /Send cases/ }))

    await user.click(screen.getByRole('combobox', { name: /From/ }))
    await user.click(await screen.findByRole('option', { name: /HQ – Headquarters/ }))
    await user.click(screen.getByRole('combobox', { name: /To/ }))
    await user.click(await screen.findByRole('option', { name: /LFC/ }))
    await user.click(await screen.findByLabelText(/VZN-0001/))
    fireEvent.change(screen.getAllByLabelText('Tracking number').at(-1)!, { target: { value: '794600009001' } })
    await user.click(screen.getByRole('button', { name: 'Create shipment' }))

    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0][0]).toEqual({
      fromLocationId: 1, toLocationId: 2, cases: [{ caseItemId: 40, trackingNumber: '794600009001', carrierCode: 'FedEx' }],
    })
  })

  it('expects a case from the LFC with its contents', async () => {
    const user = userEvent.setup()
    wrap(<ShippingPage />)
    await user.click(screen.getByRole('button', { name: /Expect shipment/ }))

    await user.click(screen.getByRole('combobox', { name: /Arriving at/ }))
    await user.click(await screen.findByRole('option', { name: /HQ/ }))
    fireEvent.change(screen.getByLabelText(/Case number/), { target: { value: 'WF-C01' } })
    await user.click(screen.getByRole('combobox', { name: /Case type/ }))
    await user.click(await screen.findByRole('option', { name: /CASE-VZN/ }))
    await user.click(screen.getByRole('combobox', { name: /Item type of what is inside/ }))
    await user.click(await screen.findByRole('option', { name: /CELL-VS/ }))
    fireEvent.change(screen.getByLabelText(/Items in the case/), { target: { value: 'WF-P01, SN-1\nWF-P02' } })
    await user.click(screen.getByRole('button', { name: 'Add shipment' }))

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
    await user.click(screen.getByRole('button', { name: 'Save date' }))
    expect(mocks.setShipDate).toHaveBeenCalledWith('2026-11-30')
  })

  it('sends a case from the center stock to a DR location', async () => {
    const user = userEvent.setup()
    mocks.role = 'Logistics'
    mocks.warehouse = [{ id: 300, locationId: 2, itemNumber: 'E548-C01', description: 'Verizon case', drNumber: '511-22', itemCount: 4 }]
    wrap(<ShippingPage />)
    await user.click(screen.getByRole('button', { name: 'Send cases' }))
    await user.click(screen.getByRole('combobox', { name: /From/ }))
    await user.click(screen.getByRole('option', { name: /Logistics Fulfillment Center/ }))
    await user.click(screen.getByRole('combobox', { name: /To/ }))
    expect(screen.queryByRole('option', { name: /Logistics Fulfillment Center/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: /Headquarters/ }))
    await user.click(screen.getByRole('checkbox', { name: /E548-C01.*last on DR 511-22/ }))
    await user.click(screen.getByRole('button', { name: 'Create shipment' }))
    expect(mocks.create).toHaveBeenCalledWith({ fromLocationId: 2, toLocationId: 1, cases: [{ caseItemId: 300, trackingNumber: '', carrierCode: 'FedEx' }] }, expect.anything())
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
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Send cases' }))
    await user.click(screen.getByRole('combobox', { name: /From/ }))
    expect(screen.queryByRole('option', { name: /Logistics Fulfillment Center/ })).not.toBeInTheDocument()
  })
})
