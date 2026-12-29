import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  canEditEquipment: true,
  role: 'DrUser',
  national: vi.fn(),
  issuing: true,
  offline: false,
  items: [] as unknown[] | undefined,
  records: [] as unknown[] | undefined,
  loadRecords: undefined as undefined | (() => Promise<{ data?: unknown[] }>),
  issue: vi.fn(),
  giveBack: vi.fn(),
  addStaff: vi.fn(),
  sendEmail: vi.fn(),
  download: vi.fn(),
  email: 'a@example.org',
}))

const mutation = (fn: ReturnType<typeof vi.fn>) => ({ mutate: fn, isPending: false, isError: false, error: null })
const query = (data: unknown) => ({ data, isLoading: false, isError: false, dataUpdatedAt: 0, isFetching: false, refetch: async () => ({ data }) })

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ canEditEquipment: mocks.canEditEquipment, user: { role: mocks.role } }) }))
vi.mock('../disaster-responses/disasterResponses.api', () => ({ useDrAccess: () => ({ data: { issuing: mocks.issuing } }) }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))
vi.mock('../equipment/equipment.api', () => ({
  useInventory: () => query(mocks.offline ? undefined : mocks.items),
  useLocations: () => query(mocks.offline ? undefined : [{ id: 1, code: 'HQ', name: 'Headquarters', isLogisticsCenter: false, dateClosed: null }, ...(mocks.role === 'DrUser' ? [] : [{ id: 2, code: 'LFC', name: 'Warehouse', isLogisticsCenter: true, dateClosed: null }])]),
  useItemTypes: () => query(mocks.offline ? undefined : [{ id: 5, name: 'CELL-VS', nameRequiredForIssue: true }, { id: 6, name: 'LT-E5470', nameRequiredForIssue: false }]),
}))
vi.mock('./issue.api', () => ({
  useIssues: () => ({ ...query(mocks.offline ? undefined : mocks.records), ...(mocks.loadRecords && { refetch: mocks.loadRecords }) }),
  useGap: () => query(mocks.offline ? undefined : {
    groups: [{ code: 'DST', name: 'Technology' }, { code: 'MC', name: 'Mass Care' }],
    activities: [{ code: 'Comms', name: 'Communications' }, { code: 'Feeding', name: 'Feeding' }],
    positions: [{ code: 'Chief', name: 'Chief' }, { code: 'Associate', name: 'Service Associate' }],
    combinations: [{ group: 'DST', activity: null, position: 'Chief' }, { group: 'DST', activity: 'Comms', position: 'Associate' }, { group: 'MC', activity: 'Feeding', position: 'Associate' }],
  }),
  useStaff: () => query(mocks.offline ? undefined : [{ id: 3, firstName: 'Alex', lastName: 'Rivera', memberNumber: '100200', email: mocks.email, phone: '555-0100' }]),
  useAddStaff: () => mutation(mocks.addStaff),
  useIssueItems: () => mutation(mocks.issue),
  useReturnItems: () => mutation(mocks.giveBack),
  useMoveToNational: () => mutation(mocks.national),
  useEmailDocument: () => mutation(mocks.sendEmail),
  downloadDocument: mocks.download,
}))

import { getQueue } from '../../offline/offlineStore'
import { IssueReturnPage } from './IssueReturnPage'

const wrap = () => render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><IssueReturnPage /></MemoryRouter></FluentProvider></QueryClientProvider>)

const item = (over: object) => ({ id: 1, itemNumber: 'LT-0001', serialNumber: 'SN-1', assetNumber: '', description: 'Laptop', itemTypeId: 6, isCase: false, parentCaseId: null, status: 'InStock', isActive: true, canModify: true, ...over })
const record = (over: object) => ({ id: 40, itemId: 9, itemNumber: 'VZN-0101', description: 'Smartphone', itemType: 'CELL-VS', serialNumber: 'SN-9', staffId: 3, staffName: 'Alex Rivera', memberNumber: '100200', locationId: 1, locationName: 'Headquarters', activityCode: 'Comms', groupCode: 'DST', positionCode: 'Associate', issuedAtUtc: '2026-12-10T00:00:00Z', issuedBy: 'x', returnedAtUtc: null, returnedBy: '', accessories: 'Charger', comments: '', ...over })

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  Object.assign(mocks, { role: 'DrUser', canEditEquipment: true, issuing: true, offline: false, email: 'a@example.org', loadRecords: undefined })
  mocks.download.mockResolvedValue(undefined)
  mocks.items = [item({}), item({ id: 2, itemNumber: 'PH-0001', serialNumber: 'SN-2', description: 'Phone', itemTypeId: 5 })]
  mocks.records = [record({}), record({ id: 41, itemNumber: 'LT-0009', returnedAtUtc: '2026-12-12T00:00:00Z' })]
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const scanInto = async (user: ReturnType<typeof userEvent.setup>, label: string, text: string) => {
  await user.type(screen.getByLabelText(label), `${text}{Enter}`)
}
const pick = async (user: ReturnType<typeof userEvent.setup>, label: RegExp, option: RegExp) => {
  await user.click(screen.getByRole('combobox', { name: label }))
  await user.click(await screen.findByRole('option', { name: option }))
}
const pickGap = async (user: ReturnType<typeof userEvent.setup>) => {
  await pick(user, /Group/, /Technology/)
  await pick(user, /Activity/, /Communications/)
}
const ITEM_FIELD = 'Scan or type an item, serial or asset number'

describe('IssueReturnPage', () => {
  it('lets the center move issued equipment to national control, and not a DR user', async () => {
    wrap()
    expect(screen.queryByRole('button', { name: 'Move VZN-0101 to national control' })).not.toBeInTheDocument()
    cleanup()
    mocks.role = 'Logistics'
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Move VZN-0101 to national control' }))
    await user.click(screen.getByRole('button', { name: 'Move it', hidden: true }))

    expect(mocks.national.mock.calls[0][0]).toEqual({ issueIds: [40], locationId: 2 })
  })

  it('shows what is out now, and returned items only in the history', async () => {
    const user = userEvent.setup()
    wrap()
    expect(screen.getByText('VZN-0101')).toBeInTheDocument()
    expect(screen.queryByText('LT-0009')).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'All history' }))
    expect(screen.getByText('LT-0009')).toBeInTheDocument()
  })

  it('hides issue and return without the issuing permission', () => {
    mocks.issuing = false
    wrap()
    expect(screen.queryByRole('button', { name: 'Issue equipment' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Return VZN-0101' })).toBeNull()
  })

  it('needs a named person for a type that requires one, then sends the issue', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await scanInto(user, ITEM_FIELD, 'SN-2')
    expect(screen.getByText('PH-0001 must be issued to a named person.')).toBeInTheDocument()
    await pick(user, /Location/, /Headquarters/)
    await pickGap(user)
    expect(screen.getByRole('button', { name: 'Issue' })).toBeDisabled()
    await pick(user, /Person/, /Rivera, Alex/)
    await user.click(screen.getByRole('button', { name: 'Issue' }))
    expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({ itemIds: [2], staffId: 3, locationId: 1, groupCode: 'DST', activityCode: 'Comms', positionCode: 'Associate' }), expect.anything())
  })

  it.each([
    ['NOPE', 'There is no item with the number NOPE in this Disaster Response.'],
    ['VZN-0101', /VZN-0101 is already assigned: issued to Alex Rivera \(100200\) at Headquarters/],
    ['LT-0007', 'LT-0007 is on a shipment that has not been received, so it cannot be issued.'],
  ])('looks up %s and says why it cannot be issued', async (number, message) => {
    const user = userEvent.setup()
    mocks.items = [...mocks.items!, item({ id: 7, itemNumber: 'LT-0007', serialNumber: 'SN-7', status: 'InTransit' })]
    wrap()
    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await scanInto(user, ITEM_FIELD, number)
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull()
  })

  it('confirms an item that is free to issue', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await scanInto(user, ITEM_FIELD, 'SN-1')
    expect(await screen.findByText('LT-0001 Laptop: in stock and not assigned to anyone.')).toBeInTheDocument()
  })

  it('fills group, activity and position from what the person last had, and narrows activity by group', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await pick(user, /Person/, /Rivera, Alex/)
    expect(screen.getByRole('combobox', { name: /Group/ })).toHaveValue('Technology')
    expect(screen.getByRole('combobox', { name: /Position/ })).toHaveValue('Service Associate')
    await pick(user, /Group/, /Mass Care/)
    expect(screen.getByRole('combobox', { name: /Activity/ })).toHaveValue('')
    await user.click(screen.getByRole('combobox', { name: /Activity/ }))
    expect(screen.getByRole('option', { name: 'Feeding' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Communications' })).toBeNull()
  })

  it('finds what one person has by member number and returns it', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'Return equipment' }))
    await scanInto(user, 'Scan an item, or type a name or member number', '100200')
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('checkbox', { name: /VZN-0101/ })).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Return 1 item' }))
    expect(mocks.giveBack).toHaveBeenCalledWith({ issueIds: [40], locationId: 1, comments: '' }, expect.anything())
  })

  // Scenario 230 in docs/test-scenarios.md.
  describe('looking for something to return before what is out has loaded', () => {
    let loaded: (result: { data?: unknown[] }) => void
    const FIND = 'Scan an item, or type a name or member number'
    const look = async (saved?: unknown[]) => {
      const user = userEvent.setup()
      if (saved) {
        mocks.records = saved
        wrap()
        cleanup()
      }
      mocks.records = undefined
      const load = vi.fn(() => new Promise<{ data?: unknown[] }>((resolve) => { loaded = resolve }))
      mocks.loadRecords = load
      const page = wrap()
      await user.click(screen.getByRole('button', { name: 'Return equipment' }))
      await scanInto(user, FIND, 'VZN-0101')
      return { user, load, arrive: (records: unknown[]) => {
        mocks.records = records
        page.rerender(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><IssueReturnPage /></MemoryRouter></FluentProvider></QueryClientProvider>)
        loaded({ data: records })
      } }
    }

    it('waits for the list, then lists the item', async () => {
      const { user, load, arrive } = await look()
      expect(screen.getByText('Checking VZN-0101…')).toBeInTheDocument()
      expect(screen.queryByText(/Nothing is out for/)).toBeNull()
      await scanInto(user, FIND, 'VZN-0101')
      expect(load).toHaveBeenCalledTimes(1)

      arrive([record({})])

      expect(await screen.findByRole('checkbox', { name: /VZN-0101/ })).toBeChecked()
      expect(screen.queryByText(/Checking/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Return 1 item' })).toBeEnabled()
    })

    it('says nothing is out once the list says so', async () => {
      const { arrive } = await look()
      arrive([])
      expect(await screen.findByText('Nothing is out for VZN-0101.')).toBeInTheDocument()
    })

    it('says the list did not load, rather than that nothing is out', async () => {
      await look()
      loaded({ data: undefined })
      expect(await screen.findByText(/VZN-0101 could not be checked, because the list of what is out did not load/)).toBeInTheDocument()
      expect(screen.queryByText(/Nothing is out for/)).toBeNull()
    })

    it('does not trust a copy saved earlier that lacks the item', async () => {
      const { arrive } = await look([])
      expect(screen.getByText('Checking VZN-0101…')).toBeInTheDocument()
      arrive([record({})])
      expect(await screen.findByRole('checkbox', { name: /VZN-0101/ })).toBeChecked()
    })

    it('with no signal and nothing saved, says it could not be checked', async () => {
      const user = userEvent.setup()
      mocks.offline = true
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      onTestFinished(() => online.mockRestore())
      wrap()
      await user.click(screen.getByRole('button', { name: 'Return equipment' }))
      await scanInto(user, FIND, 'VZN-0101')
      expect(await screen.findByText(/VZN-0101 could not be checked/)).toBeInTheDocument()
    })
  })

  it('with no signal, works from the saved copy and queues the issue and the return', async () => {
    const user = userEvent.setup()
    wrap().unmount() // saves the lists on this device
    mocks.offline = true
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    wrap()
    expect(localStorage.getItem('dims.offline.issue.v1.7')).not.toContain('a@example.org')

    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await scanInto(user, ITEM_FIELD, 'LT-0001')
    await pick(user, /Location/, /Headquarters/)
    await pickGap(user)
    await user.click(screen.getByRole('button', { name: 'Issue' }))
    await user.click(await screen.findByRole('button', { name: 'Return VZN-0101' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Return 1 item' }))

    expect(mocks.issue).not.toHaveBeenCalled()
    expect(mocks.giveBack).not.toHaveBeenCalled()
    expect(getQueue()).toMatchObject([{ kind: 'issue', itemIds: [1] }, { kind: 'return', issueIds: [40] }])
    await waitFor(() => expect(screen.getByText('Waiting to send')).toBeInTheDocument())
  })

  it('emails the issue document when asked, showing the address, and offers it afterwards', async () => {
    const user = userEvent.setup()
    mocks.issue.mockImplementation((_dto, options) => options.onSuccess([record({ id: 77, staffEmail: 'a@example.org' })]))
    wrap()
    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await scanInto(user, ITEM_FIELD, 'LT-0001')
    await pick(user, /Location/, /Headquarters/)
    await pickGap(user)
    await pick(user, /Person/, /Rivera, Alex/)
    await user.click(screen.getByRole('checkbox', { name: 'Email the issue document to a@example.org' }))
    await user.click(screen.getByRole('button', { name: 'Issue' }))
    expect(mocks.sendEmail).toHaveBeenCalledWith(77)
    await user.click(screen.getByRole('button', { name: 'Download document' }))
    expect(mocks.download).toHaveBeenCalledWith(7, 77)
    expect(screen.getByRole('button', { name: 'Email to a@example.org' })).toBeEnabled()
  })

  it('turns email off for a person with no address', async () => {
    const user = userEvent.setup()
    mocks.email = ''
    mocks.records = [record({ staffEmail: '' })]
    wrap()
    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await pick(user, /Person/, /Rivera, Alex/)
    expect(screen.getByRole('checkbox', { name: 'Email the issue document (no email address on file)' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Issue document for VZN-0101' }))
    expect(await screen.findByRole('button', { name: 'Email document' })).toBeDisabled()
    expect(screen.getByText('No email address is on file for this person.')).toBeInTheDocument()
  })

  it('offers each item its own accessories as ticks, and sends the ones left ticked', async () => {
    const user = userEvent.setup()
    mocks.items = [item({ accessories: 'Mouse, Cable Lock' })]
    wrap()
    await user.click(screen.getByRole('button', { name: 'Issue equipment' }))
    await scanInto(user, ITEM_FIELD, 'LT-0001')
    const group = await screen.findByRole('group', { name: 'Accessories for LT-0001' })
    expect(within(group).getByRole('checkbox', { name: 'Mouse' })).toBeChecked()
    await user.click(within(group).getByRole('checkbox', { name: 'Cable Lock' }))
    await pick(user, /Location/, /Headquarters/)
    await pickGap(user)
    await user.click(screen.getByRole('button', { name: 'Issue' }))
    expect(mocks.issue).toHaveBeenCalledWith(expect.objectContaining({ itemAccessories: { 1: ['Mouse'] } }), expect.anything())
  })
})
