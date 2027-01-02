import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { CaseContent, CaseDetail, ShipmentDetail } from '../../api/types'

const mocks = vi.hoisted(() => ({
  options: {} as object,
  role: 'Admin',
  lookup: vi.fn(),
  candidates: [] as unknown[] | undefined,
  loadCandidates: vi.fn(),
  setContents: vi.fn(),
  create: vi.fn(),
  ship: vi.fn(),
  print: vi.fn(async () => undefined),
  find: vi.fn(),
  newBox: vi.fn(),
  detail: undefined as unknown,
  receive: vi.fn(),
}))

vi.mock('../cases/caseOptions.api', async (original) => {
  const real = await original<typeof import('../cases/caseOptions.api')>()
  return { ...real, useCaseOptions: () => ({ ...real.DEFAULT_CASE_OPTIONS, ...mocks.options }) }
})
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { role: mocks.role } }) }))
vi.mock('../lookups/lookups.api', () => ({ useLookupCategory: () => ({ labelFor: (c: string) => c, optionsFor: () => [{ code: 'FedEx', name: 'FedEx' }] }) }))
vi.mock('../equipment/equipment.api', () => ({
  useLocations: () => ({ data: [
    { id: 1, code: 'HQ', name: 'Headquarters', isLogisticsCenter: false, dateClosed: null },
    { id: 2, code: 'LFC', name: 'Logistics Fulfillment Center', isLogisticsCenter: true, dateClosed: null },
  ] }),
}))
vi.mock('../cases/cases.api', () => ({
  lookupCase: (...args: unknown[]) => mocks.lookup(...args),
  useCases: () => ({ data: [] }),
  newBox: (...args: unknown[]) => mocks.newBox(...args),
  useCandidates: () => ({ data: mocks.candidates, isLoading: !mocks.candidates, refetch: mocks.loadCandidates }),
  useSetContents: () => ({ mutate: mocks.setContents, isPending: false, isError: false, error: null }),
}))
vi.mock('./shipping.api', () => ({
  useCreateShipment: () => ({ mutateAsync: mocks.create, isPending: false, isError: false, error: null }),
  useShip: () => ({ mutateAsync: mocks.ship, isPending: false, isError: false, error: null }),
  useWarehouseCases: () => ({ data: [{ id: 40, locationId: 2, itemNumber: 'LFC-C01' }] }),
  downloadPackingList: (...args: unknown[]) => mocks.print(...(args as [])),
  useOtherDrDestinations: (_: number, enabled: boolean) => ({ data: enabled ? [{ id: 90, code: 'STG', name: 'Other staging', drNumber: '999-99' }] : [] }),
  findByTracking: (...args: unknown[]) => mocks.find(...args),
  fetchShipmentDetail: async () => mocks.detail,
  receiveCase: (...args: unknown[]) => mocks.receive(...args),
}))

import { ReceiveWizard } from './ReceiveWizard'
import { SendWizard } from './SendWizard'

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}>{ui}</FluentProvider></QueryClientProvider>)

const item = (id: number, itemNumber: string): CaseContent => ({ id, itemNumber, description: 'Phone', serialNumber: `SN-${id}`, assetNumber: '', status: 'InStock', maintenanceNote: '' })
const box = (over: Partial<CaseDetail> = {}): CaseDetail => ({
  id: 40, itemNumber: 'VZN-C01', description: 'Verizon case', serialNumber: '', status: 'InStock', locationId: 1, locationName: 'Headquarters',
  atLogisticsCenter: false, isSealed: false, drNumber: '466-22', items: [item(101, 'P-1'), item(102, 'P-2')], ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.candidates = [item(103, 'P-3')]
  mocks.lookup.mockResolvedValue(box())
  mocks.setContents.mockImplementation((dto: { itemIds: number[] }, o: { onSuccess: (c: CaseDetail) => void }) => o.onSuccess(box({ items: dto.itemIds.map((id) => item(id, `P-${id - 100}`)) })))
  mocks.create.mockResolvedValue({ shipment: { id: 9 }, cases: [{ id: 11, caseItemId: 40 }] })
  mocks.ship.mockResolvedValue({})
})
afterEach(cleanup)

async function toContents(user: ReturnType<typeof userEvent.setup>) {
  wrap(<SendWizard drId={7} onClose={() => undefined} />)
  await user.click(screen.getByRole('combobox', { name: /From/, hidden: true }))
  await user.click(await screen.findByRole('option', { name: /HQ – Headquarters/, hidden: true }))
  await user.click(screen.getByRole('combobox', { name: /To/, hidden: true }))
  await user.click(await screen.findByRole('option', { name: /LFC/, hidden: true }))
  await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
  expect(screen.getByRole('button', { name: 'Next', hidden: true })).toBeDisabled()
  await user.type(screen.getByLabelText('Scan a case'), 'VZN-C01{Enter}')
  await screen.findByText(/Verizon case \(2 items\)/)
  await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
}
const confirm = () => screen.getByRole('button', { name: 'Confirm contents of VZN-C01', hidden: true })

describe('SendWizard', () => {
  // Scenario 187 in docs/test-scenarios.md.
  it("offers another DR's places once the shipment starts on this DR", async () => {
    const user = userEvent.setup()
    mocks.role = 'Admin'
    wrap(<SendWizard drId={7} onClose={() => undefined} />)
    await user.click(screen.getByRole('combobox', { name: /From/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /HQ – Headquarters/, hidden: true }))
    await user.click(screen.getByRole('combobox', { name: /To/, hidden: true }))
    expect(await screen.findByRole('option', { name: /DR 999-99 – Other staging/, hidden: true })).toBeInTheDocument()
  })

  it('needs every item scanned or removed, takes a scanned extra, then ships and prints', async () => {
    const user = userEvent.setup()
    await toContents(user)
    const scan = screen.getByLabelText('Scan each item in the case')
    expect(confirm()).toBeDisabled()

    await user.type(scan, 'SN-101{Enter}')
    await user.type(scan, 'NOPE{Enter}')
    expect(screen.getByText('NOPE is not in this case and cannot be added to it.')).toBeInTheDocument()
    await user.type(scan, 'P-3{Enter}')
    expect(confirm()).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Remove P-2', hidden: true }))
    fireEvent.change(screen.getByLabelText('Maintenance issue for P-1'), { target: { value: 'Cracked' } })
    await user.click(confirm())

    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101, 103], sealed: true, sealNumber: '', unfoundAreMissing: false, maintenance: { 101: 'Cracked', 103: '' } })
    await user.click(screen.getByRole('button', { name: 'Ship', hidden: true }))
    await user.click(await screen.findByRole('button', { name: 'Print packing list', hidden: true }))

    expect(mocks.create).toHaveBeenCalledWith({ fromLocationId: 1, toLocationId: 2, cases: [{ caseItemId: 40, trackingNumber: '', carrierCode: '' }] })
    expect(mocks.ship).toHaveBeenCalledWith(expect.objectContaining({ shipmentId: 9, cases: [{ caseId: 11, itemIds: [101, 103], leftOutIds: [] }] }))
    expect(mocks.print).toHaveBeenCalledWith(7, 9)
  })

  // Scenario 228 in docs/test-scenarios.md.
  describe('scanning a loose item before the list of what can be added has loaded', () => {
    let loaded: (result: { data?: CaseContent[] }) => void
    const contents = async () => {
      const user = userEvent.setup()
      mocks.candidates = undefined
      mocks.loadCandidates.mockImplementation(() => new Promise((resolve) => { loaded = resolve }))
      await toContents(user)
      const scan = screen.getByLabelText('Scan each item in the case')
      await user.type(scan, 'P-1{Enter}')
      await user.type(scan, 'P-2{Enter}')
      expect(confirm()).toBeEnabled()
      await user.type(scan, 'P-3{Enter}')
      return { user, scan }
    }

    it('waits for the list, then takes the item in', async () => {
      const { user, scan } = await contents()
      expect(screen.getByText('Checking P-3…')).toBeInTheDocument()
      expect(screen.queryByText(/cannot be added to it/)).toBeNull()
      expect(confirm()).toBeDisabled()
      await user.type(scan, 'P-3{Enter}')
      expect(mocks.loadCandidates).toHaveBeenCalledTimes(1)
      expect(mocks.loadCandidates).toHaveBeenCalledWith({ cancelRefetch: false })

      loaded({ data: [item(103, 'P-3')] })

      expect(await screen.findByText('P-3 was added to the case.')).toBeInTheDocument()
      expect(screen.queryByText('Checking P-3…')).toBeNull()
      await user.click(confirm())
      expect(mocks.setContents.mock.calls[0][0].itemIds).toEqual([101, 102, 103])
    })

    it('still refuses what cannot go in, once the list says so', async () => {
      await contents()
      loaded({ data: [] })
      expect(await screen.findByText('P-3 is not in this case and cannot be added to it.')).toBeInTheDocument()
      expect(confirm()).toBeEnabled()
    })

    it('says the list did not load, rather than refusing the item, and tries again on the next scan', async () => {
      const { user, scan } = await contents()
      loaded({ data: undefined })
      expect(await screen.findByText(/P-3 could not be checked, because the list of items did not load/)).toBeInTheDocument()

      await user.type(scan, 'P-3{Enter}')
      loaded({ data: [item(103, 'P-3')] })
      expect(await screen.findByText('P-3 was added to the case.')).toBeInTheDocument()
    })

    it('does not wait for a list that cannot load with no signal', async () => {
      const user = userEvent.setup()
      mocks.candidates = undefined
      await toContents(user)
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      onTestFinished(() => online.mockRestore())
      await user.type(screen.getByLabelText('Scan each item in the case'), 'P-3{Enter}')
      expect(await screen.findByText(/P-3 could not be checked/)).toBeInTheDocument()
      expect(mocks.loadCandidates).not.toHaveBeenCalled()
    })

    it('adds nothing to a case whose seal is then said to be unbroken', async () => {
      const { user } = await contents()
      await user.click(screen.getByLabelText('The seal on this case has not been broken'))
      loaded({ data: [item(103, 'P-3')] })
      await user.click(confirm())
      expect(mocks.setContents.mock.calls[0][0].itemIds).toEqual([101, 102])
    })
  })

  it('asks before packing fewer than the case holds, and says what stock is left', async () => {
    mocks.lookup.mockResolvedValue(box({ capacity: 6, spareCases: 0, items: [{ ...item(101, 'P-1'), typeName: 'CELL-VS' }] }))
    mocks.candidates = [{ ...item(103, 'P-3'), typeName: 'CELL-VS', loose: true }]
    const user = userEvent.setup()
    wrap(<SendWizard drId={7} onClose={() => undefined} />)
    await user.click(screen.getByRole('combobox', { name: /From/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /HQ – Headquarters/, hidden: true }))
    await user.click(screen.getByRole('combobox', { name: /To/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /LFC/, hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.type(screen.getByLabelText('Scan a case'), 'VZN-C01{Enter}')
    await screen.findByText(/Verizon case \(1 item/)
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.type(screen.getByLabelText('Scan each item in the case'), 'P-1{Enter}')
    await user.click(confirm())

    expect(screen.getByText('VZN-C01 holds 6 and has 1.')).toBeInTheDocument()
    expect(screen.getByText('1 more that could go in it is still here, with no other empty case of this kind to send it in.')).toBeInTheDocument()
    expect(mocks.setContents).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Pack it anyway', hidden: true }))
    expect(mocks.setContents).toHaveBeenCalled()
  })

  it('offers no unbroken seal for a cardboard box', async () => {
    mocks.lookup.mockResolvedValue(box({ isBox: true }))
    const user = userEvent.setup()
    await toContents(user)

    expect(screen.queryByLabelText('The seal on this case has not been broken')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Scan each item in the case')).toBeInTheDocument()
  })

  it('only asks for a confirmation when the seal has not been broken', async () => {
    const user = userEvent.setup()
    await toContents(user)
    await user.click(screen.getByLabelText('The seal on this case has not been broken'))

    expect(screen.queryByLabelText('Scan each item in the case')).not.toBeInTheDocument()
    await user.click(confirm())
    expect(mocks.setContents.mock.calls[0][0]).toMatchObject({ itemIds: [101, 102], sealed: true })
    // The seal it has stays, so no new one is recorded.
    expect(mocks.setContents.mock.calls[0][0]).not.toHaveProperty('sealNumber')
  })

  // Scenarios 272 and 276.
  it('asks for the number of the new seal, unless seals are not used', async () => {
    const user = userEvent.setup()
    await toContents(user)
    await user.type(screen.getByLabelText('Number of the new seal'), 'A-9')
    await user.click(screen.getByLabelText('The seal on this case has not been broken'))
    expect(screen.queryByLabelText('Number of the new seal')).not.toBeInTheDocument()
    cleanup()

    mocks.options = { useSeals: false }
    await toContents(user)
    expect(screen.queryByLabelText('Number of the new seal')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('The seal on this case has not been broken')).not.toBeInTheDocument()
    mocks.options = {}
  })

  it('packs a new box for things that have no case', async () => {
    mocks.newBox.mockResolvedValue(box({ id: 77, itemNumber: 'BOX-0002', description: 'Cardboard box', items: [] }))
    const user = userEvent.setup()
    wrap(<SendWizard drId={7} onClose={() => undefined} />)
    await user.click(screen.getByRole('combobox', { name: /From/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /HQ – Headquarters/, hidden: true }))
    await user.click(screen.getByRole('combobox', { name: /To/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /LFC/, hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Pack a new box', hidden: true }))

    expect(mocks.newBox).toHaveBeenCalledWith(7, 1)
    expect(await screen.findByText('BOX-0002 is ready. Write that number on the box.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.type(screen.getByLabelText('Scan each item in the case'), 'P-3{Enter}')
    await user.click(screen.getByRole('button', { name: 'Confirm contents of BOX-0002', hidden: true }))
    expect(mocks.setContents.mock.calls[0][0]).toMatchObject({ caseId: 77, itemIds: [103] })
  })

  it('refuses a case that is inside another, and suggests what is small enough to pack', async () => {
    const user = userEvent.setup()
    wrap(<SendWizard drId={7} onClose={() => undefined} />)
    await user.click(screen.getByRole('combobox', { name: /From/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /HQ – Headquarters/, hidden: true }))
    await user.click(screen.getByRole('combobox', { name: /To/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /LFC/, hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    mocks.lookup.mockResolvedValueOnce(box({ parentCaseNumber: 'BOX-0001' }))
    await user.type(screen.getByLabelText('Scan a case'), 'VZN-C01{Enter}')
    expect(await screen.findByText('Case VZN-C01 is inside BOX-0001. Send that one, or take it out first.')).toBeInTheDocument()

    mocks.candidates = [{ ...item(103, 'P-3'), sizeFits: true }, { ...item(104, 'P-4'), sizeFits: false }]
    await user.type(screen.getByLabelText('Scan a case'), 'VZN-C01{Enter}')
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    expect(screen.getByText('Small enough to go in: P-3.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Scan each item in the case'), 'P-4{Enter}')
    expect(screen.getByText(/looks too big for this case/)).toBeInTheDocument()
  })

  it('refuses a case that is not in stock where the shipment starts', async () => {
    mocks.lookup.mockResolvedValue(box({ locationId: 2 }))
    const user = userEvent.setup()
    wrap(<SendWizard drId={7} onClose={() => undefined} />)
    await user.click(screen.getByRole('combobox', { name: /From/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /HQ – Headquarters/, hidden: true }))
    await user.click(screen.getByRole('combobox', { name: /To/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: /LFC/, hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.type(screen.getByLabelText('Scan a case'), 'VZN-C01{Enter}')

    expect(await screen.findByText('Case VZN-C01 is not in stock at Headquarters.')).toBeInTheDocument()
  })
})

const onTheWay = (canReceive = true) => ({
  shipment: { id: 5, fromName: 'Logistics Fulfillment Center', toName: 'Headquarters', canReceive },
  cases: [
    { id: 11, caseItemNumber: 'CPK-C01', description: 'Kit', trackingNumber: 'T1', isShipped: true, isReceived: false, items: [{ itemId: 101 }] },
    { id: 12, caseItemNumber: 'CPK-C02', description: 'Kit', trackingNumber: 'T1', isShipped: true, isReceived: false, items: [] },
  ],
}) as unknown as ShipmentDetail

describe('ReceiveWizard', () => {
  beforeEach(() => {
    mocks.find.mockResolvedValue({ shipmentId: 5, shipmentCaseId: 11, isReceived: false })
    mocks.detail = onTheWay()
    mocks.receive.mockResolvedValue({})
  })

  it('takes every case on a scanned tracking number and receives them whole', async () => {
    const user = userEvent.setup()
    wrap(<ReceiveWizard drId={7} onClose={() => undefined} />)
    await user.type(screen.getByLabelText('Scan a tracking number or case'), 'T1{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Receive 2 cases', hidden: true }))

    await waitFor(() => expect(mocks.receive).toHaveBeenCalledTimes(2))
    expect(mocks.receive).toHaveBeenCalledWith(7, 5, { caseId: 11, receivedItemIds: [101], note: '' })
    expect(await screen.findByText('CPK-C02: Received')).toBeInTheDocument()
  })

  it('lists the cases of the shipment it was opened for', async () => {
    wrap(<ReceiveWizard drId={7} shipmentId={5} onClose={() => undefined} />)

    expect(await screen.findByRole('button', { name: 'Receive 2 cases', hidden: true })).toBeEnabled()
    expect(mocks.find).not.toHaveBeenCalled()
  })

  it('keeps the receipt on the device when the network drops', async () => {
    mocks.receive.mockRejectedValue(new Error('Network Error'))
    const user = userEvent.setup()
    wrap(<ReceiveWizard drId={7} onClose={() => undefined} />)
    await user.type(screen.getByLabelText('Scan a tracking number or case'), 'CPK-C01{Enter}')
    await user.click(await screen.findByRole('button', { name: 'Receive 1 case', hidden: true }))

    expect(await screen.findByText('CPK-C01: Saved, waiting to send')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('dims.offline.queue.v1')!)).toMatchObject([{ drId: 7, shipmentId: 5, caseId: 11, receivedItemIds: [101] }])
  })

  it('says why a case cannot be scanned in', async () => {
    mocks.detail = onTheWay(false)
    const user = userEvent.setup()
    wrap(<ReceiveWizard drId={7} onClose={() => undefined} />)
    await user.type(screen.getByLabelText('Scan a tracking number or case'), 'T1{Enter}')
    expect(await screen.findByText('Your role cannot receive what is going to Headquarters.')).toBeInTheDocument()
    mocks.find.mockResolvedValue(null)
    await user.type(screen.getByLabelText('Scan a tracking number or case'), 'NOPE{Enter}')
    expect(await screen.findByText('No case on the way has the number NOPE.')).toBeInTheDocument()
  })
})
