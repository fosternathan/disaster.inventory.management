import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CountSessionDetail, InventoryItem, Location } from '../../api/types'

const mocks = vi.hoisted(() => ({
  noteChange: vi.fn(),
  canEditEquipment: true,
  all: false,
  warehouse: true,
  access: undefined as undefined | { inventory: boolean },
  dr: { id: 7, drNumber: '466-22', name: 'Tornado', status: 'Open' } as unknown,
  inventory: [] as unknown[],
  locations: [] as unknown[],
  vendors: [] as unknown[],
  counts: [] as unknown[],
  detail: undefined as unknown,
  save: vi.fn(),
  move: vi.fn(),
  setActive: vi.fn(),
  scan: vi.fn(),
  complete: vi.fn(),
  printed: vi.fn(),
  start: vi.fn(),
  hidden: [] as string[],
  role: undefined as string | undefined,
  places: [] as unknown[],
  lastInventoryFilter: undefined as unknown,
  fetchCase: vi.fn(),
  lookupCase: vi.fn(),
}))

const mutation = (fn: ReturnType<typeof vi.fn>) => ({ mutate: fn, reset: vi.fn(), isPending: false, isError: false, error: null })
const query = (data: unknown) => ({ data, isLoading: false, isError: false, dataUpdatedAt: 0, isFetching: false })

vi.mock('../../app/useMyScreens', () => ({ useCanSeeScreen: () => (path: string) => !mocks.hidden.includes(path) }))
// The on-site confirmations have their own tests.
vi.mock('../missing/ConfirmationsNotice', () => ({ ConfirmationsNotice: () => null }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ canEditEquipment: mocks.canEditEquipment, isAdmin: true, canEdit: true, user: mocks.role ? { role: mocks.role } : undefined }) }))
vi.mock('../disaster-responses/disasterResponses.api', () => ({
  useDrAccess: () => ({ data: mocks.access }),
  useDisasterResponses: () => ({ data: [{ id: 7, drNumber: '466-22', name: 'Tornado' }, { id: 99, drNumber: '999-99', name: 'Other' }] }),
}))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: mocks.dr, options: [mocks.dr], select: vi.fn(), canViewAll: mocks.all, allSelected: mocks.all, selectAll: vi.fn() }) }))
vi.mock('../cases/cases.api', () => ({
  fetchCase: (...args: unknown[]) => mocks.fetchCase(...args),
  lookupCase: (...args: unknown[]) => mocks.lookupCase(...args),
  useCandidates: () => ({ data: [], isLoading: false }),
  useSetContents: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
  useSetCaseSize: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null }),
}))
vi.mock('./accessories.api', () => ({
  useAccessories: () => ['Mouse', 'Power Supply'],
  useAddAccessory: () => ({ mutateAsync: vi.fn(async (n: string) => n), isPending: false, isError: false, error: null }),
}))
vi.mock('./equipment.api', () => ({
  useItemTypes: () => query([{ id: 1, name: 'LT-E5470', description: 'Laptop: Dell E5470', isCase: false, itemGroupId: 1, itemGroupName: 'Laptops', containerName: null, prefix: 'E547', nameRequiredForIssue: false, isActive: true, validCaseTypeIds: [], defaultAccessories: 'Mouse, Cable Lock' },
    { id: 3, name: 'CELL-VS', description: 'Phone', isCase: false, itemGroupId: 2, itemGroupName: 'Phones', containerName: null, prefix: 'VZN', nameRequiredForIssue: false, isActive: true, validCaseTypeIds: [], defaultAccessories: 'Car Charger' },
    { id: 2, name: 'CASE-VZN', description: 'Phone case', isCase: true, itemGroupId: 1, itemGroupName: 'Misc', containerName: null, prefix: 'VZN', nameRequiredForIssue: false, isActive: true, validCaseTypeIds: [], lengthInches: 20, widthInches: 16, heightInches: 8 }]),
  useLocations: () => query(mocks.locations),
  useWarehouseAccess: () => query({ allowed: mocks.warehouse }),
  useVendors: () => query(mocks.vendors),
  useAllDrsInventory: () => query(mocks.inventory),
  useItemPlaces: () => query([{ code: 'HQ', name: 'Headquarters', drNumber: '466-22', atUtc: '2026-12-01T10:00:00Z', by: 'lead@example.org', untilUtc: '2026-12-02T10:00:00Z', then: 'Issued' }]),
  useItemDrs: () => query([
    { drNumber: '466-22', atUtc: '2026-12-01T10:00:00.1234567', by: 'lead@example.org', untilUtc: null, untilBy: '', ended: '' },
    { drNumber: '301-26', atUtc: '2025-12-01T10:00:00Z', by: 'old@example.org', untilUtc: '2026-01-01T10:00:00Z', untilBy: 'lfc@example.org', ended: 'Back at the warehouse' },
  ]),
  useItemMaintenance: () => query([
    { noteId: null, problem: 'Hinge is loose', atUtc: '2026-12-03T10:00:00Z', by: 'packer@example.org', drNumber: '466-22', endedAtUtc: null, endedBy: '', ended: '' },
    { noteId: 4, problem: 'Screen is cracked.', atUtc: '2026-12-01T10:00:00Z', by: 'lead@example.org', drNumber: '466-22', endedAtUtc: null, endedBy: '', ended: '' },
    { noteId: 3, problem: 'Battery is flat', atUtc: '2026-11-01T10:00:00Z', by: 'lead@example.org', drNumber: '466-22', endedAtUtc: '2026-11-02T10:00:00Z', endedBy: 'fixer@example.org', ended: 'Fixed', done: 'New battery' },
  ]),
  useItemIssues: () => query([{ person: 'Drew Kim', memberNumber: '1004', function: 'DST', issuedAt: 'Headquarters', issuedAtUtc: '2026-12-01T10:00:00Z', issuedBy: 'lead@example.org', returnedAtUtc: '2026-12-02T10:00:00Z', returnedBy: 'desk@example.org', drNumber: '466-22', accessories: 'Mouse', comments: 'Return: scuffed lid' }]),
  useItemNotes: () => query([{ id: 4, text: 'Screen is cracked.', isMaintenance: true, createdAtUtc: '2026-12-01T10:00:00Z', createdBy: 'lead@example.org', resolvedAtUtc: null, resolvedBy: '', drNumber: '466-22', resolution: '' }]),
  useItemNoteChange: () => mutation(mocks.noteChange),
  useItemHistory: () => query([{ atUtc: '2026-12-01T10:00:00Z', by: 'lead@example.org', what: 'Issued', details: 'To Alex Rivera at HQ', drNumber: '466-22' }]),
  useInventory: (_: unknown, filter: unknown) => { mocks.lastInventoryFilter = filter; return query(mocks.inventory) },
  useSaveInventoryItem: () => mutation(mocks.save),
  useMoveInventoryItem: () => mutation(mocks.move),
  useSetInventoryItemActive: () => mutation(mocks.setActive),
  useSaveLocation: () => mutation(mocks.save),
  useDeleteLocation: () => mutation(vi.fn()),
  useCounts: () => query(mocks.counts),
  useCountSheetPlaces: () => query(mocks.places),
  downloadAnyCountSheet: (id: number) => { mocks.printed(id); return Promise.resolve() },
  useCount: () => ({ data: mocks.detail }),
  useStartCount: () => mutation(mocks.start),
  useScan: () => mutation(mocks.scan),
  useCompleteCount: () => mutation(mocks.complete),
  useCountReview: () => ({ data: { missing: [{ itemId: 3, number: 'GONE-1', description: 'Phone', why: 'Not scanned' }], found: [{ itemId: 4, number: 'BACK-1', description: 'Radio', why: 'Was missing' }], leftAlone: [] } }),
}))
vi.mock('../../app/PreferencesContext', () => ({ usePreferences: () => ({ get: () => undefined, set: vi.fn(), remove: vi.fn() }) }))

import { InventoryPage } from './InventoryPage'
import { LocationsPage } from './LocationsPage'
import { CountsPage } from './CountsPage'

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={webLightTheme}><MemoryRouter>{ui}</MemoryRouter></FluentProvider>)

const item = (over: Partial<InventoryItem> = {}): InventoryItem => ({
  id: 1, disasterResponseId: 7, itemNumber: 'E547-0001', assetNumber: '', serialNumber: 'SN1', description: 'Laptop', itemTypeId: 1, itemTypeName: 'LT-E5470',
  isCase: false, manufacturer: '', modelNumber: '', parentCaseId: null, parentCaseNumber: null, status: 'InStock', locationId: 1, locationName: 'HQ',
  vendorId: null, vendorName: null, purchasePrice: null, receivedVia: '', dateInStockUtc: null, isActive: true, childCount: 0,
  createdAtUtc: '', createdBy: '', modifiedAtUtc: '', modifiedBy: '', rowVersion: 'AAA=', ...over,
})
const loc = (over: Partial<Location> = {}): Location => ({
  id: 1, disasterResponseId: 7, code: 'HQ', name: 'Headquarters', addressLine1: '', addressLine2: '', city: 'Mayfield', state: 'KY', zipCode: '', parentLocationId: null,
  parentName: null, isSite: true, isLogisticsCenter: false, dateOpened: null, dateClosed: null, notes: '', itemCount: 4, ...over,
})

beforeEach(() => {
  mocks.canEditEquipment = true
  mocks.warehouse = true
  mocks.dr = { id: 7, drNumber: '466-22', name: 'Tornado', status: 'Open' }
  mocks.inventory = [item(), item({ id: 2, itemNumber: 'VZN-0101', status: 'Issued', locationId: null, locationName: null }), item({ id: 3, itemNumber: 'PKD-1', parentCaseId: 9, parentCaseNumber: 'CASE-1' })]
  mocks.locations = [loc(), loc({ id: 2, code: 'LFC', name: 'Logistics Fulfillment Center', disasterResponseId: null, isLogisticsCenter: true })]
  mocks.vendors = []
  mocks.counts = []
  mocks.detail = undefined
  mocks.hidden = []
  mocks.all = false
  mocks.role = undefined
  mocks.places = []
  vi.clearAllMocks()
})
afterEach(cleanup)

describe('InventoryPage', () => {
  it('lists the items with their status and offers move only for loose items in stock', () => {
    wrap(<InventoryPage />)
    expect(screen.getByText('E547-0001')).toBeInTheDocument()
    expect(screen.getAllByText('In stock').length).toBeGreaterThan(0)
    for (const [number, movable] of [['E547-0001', true], ['VZN-0101', false], ['PKD-1', false]] as const) {
      fireEvent.click(screen.getByRole('button', { name: `More for ${number}`, hidden: true }))
      expect(screen.queryAllByRole('menuitem', { name: `Move ${number}`, hidden: true })).toHaveLength(movable ? 1 : 0)
    }
  })

  it('passes the search text to the query, and asks for retired equipment only on its tab', async () => {
    const user = userEvent.setup()
    wrap(<InventoryPage />)
    await user.type(screen.getByPlaceholderText(/Item, serial/), 'SN1')
    await user.click(screen.getByRole('tab', { name: /^Retired/ }))
    expect(mocks.lastInventoryFilter).toEqual({ status: undefined, q: 'SN1', includeInactive: true })
  })

  it('is read only for a viewer', () => {
    mocks.canEditEquipment = false
    wrap(<InventoryPage />)
    expect(screen.queryByRole('button', { name: 'New item' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'More for E547-0001' })).not.toBeInTheDocument()
  })

  it('opens the new item form and keeps Save disabled until there is a number, a type and a location', async () => {
    const user = userEvent.setup()
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'New item' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(within(dialog).getByRole('button', { name: 'Save', hidden: true })).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/^Item number/), 'NEW-1')
    expect(within(dialog).getByRole('button', { name: 'Save', hidden: true })).toBeDisabled()
  })

  // Scenario 321 in docs/test-scenarios.md.
  it('starts a new item with the accessories of its type, which can be changed', async () => {
    const user = userEvent.setup()
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'New item' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    const tick = (name: string) => within(dialog).queryByRole('checkbox', { name, hidden: true })
    const choose = async (label: RegExp, option: RegExp) => {
      await user.click(within(dialog).getByRole('combobox', { name: label, hidden: true }))
      await user.click(await screen.findByRole('option', { name: option, hidden: true }))
    }
    await user.click(tick('Power Supply')!)
    await choose(/^Type/, /LT-E5470/)
    expect(tick('Mouse')).toBeChecked()
    expect(tick('Cable Lock')).toBeChecked()
    // Another type brings its own instead; what was ticked by hand stays.
    await choose(/^Type/, /CELL-VS/)
    expect(tick('Mouse')).not.toBeChecked()
    expect(tick('Car Charger')).toBeChecked()
    expect(tick('Power Supply')).toBeChecked()
    await choose(/^Type/, /LT-E5470/)
    await user.click(tick('Mouse')!)
    await user.type(within(dialog).getByLabelText(/^Item number/), 'NEW-1')
    await choose(/^Location/, /Headquarters/)
    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))
    expect(mocks.save.mock.calls[0][0].dto).toMatchObject({ itemNumber: 'NEW-1', itemTypeId: 1, accessories: 'Power Supply, Cable Lock' })
  })

  // Scenario 324 in docs/test-scenarios.md.
  it('leaves an existing item its own accessories, and offers the usual ones', async () => {
    const user = userEvent.setup()
    mocks.inventory = [item({ accessories: 'Power Supply' })]
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'Edit E547-0001' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(within(dialog).getByRole('checkbox', { name: 'Mouse', hidden: true })).not.toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Tick the usual ones for LT-E5470', hidden: true }))
    expect(within(dialog).queryByRole('button', { name: /Tick the usual ones/, hidden: true })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))
    expect(mocks.save.mock.calls[0][0].dto.accessories).toBe('Mouse, Power Supply, Cable Lock')
  })

  it('retires an item from its More menu', async () => {
    const user = userEvent.setup()
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'More for E547-0001' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Retire E547-0001' }))
    expect(mocks.setActive).toHaveBeenCalledWith({ drId: 7, id: 1, active: false })
  })

  it('shows a lock instead of Edit and Retire for an item in a warehouse the role may not change', () => {
    mocks.inventory = [item({ id: 5, itemNumber: 'WH-0001', canModify: false })]
    wrap(<InventoryPage />)
    expect(screen.queryByRole('button', { name: 'Edit WH-0001' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retire WH-0001' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('WH-0001 is in a warehouse')).toBeInTheDocument()
  })

  it('shows which DR each location is on, and All DRs for the national warehouse', () => {
    mocks.locations = [loc({ drNumber: '466-22' }), loc({ id: 2, code: 'LFC', name: 'Logistics Fulfillment Center', isLogisticsCenter: true, disasterResponseId: null, drNumber: null })]
    wrap(<LocationsPage />)
    expect(screen.getByRole('columnheader', { name: /^DR/ })).toBeInTheDocument()
    expect(screen.getByText('466-22')).toBeInTheDocument()
    expect(screen.getByText('All DRs')).toBeInTheDocument()
  })

  it('lets an admin change rows from the All DRs view, each in its own DR', async () => {
    const user = userEvent.setup()
    mocks.all = true
    mocks.access = { inventory: false }
    mocks.inventory = [item({ disasterResponseId: 8 })]
    wrap(<InventoryPage />)
    expect(screen.getByText(/Showing every Disaster Response/)).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /^DR/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit E547-0001' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'More for E547-0001' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Retire E547-0001' }))
    expect(mocks.setActive).toHaveBeenCalledWith({ drId: 8, id: 1, active: false })
    mocks.all = false
    mocks.access = undefined
  })

  it('leaves the DR blank for equipment back at the warehouse in the All DRs view', () => { // scenario 218
    mocks.all = true
    mocks.inventory = [item({ inWarehouse: true })]
    wrap(<InventoryPage />)
    expect(screen.getByRole('columnheader', { name: /^DR/ })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: '466-22' })).not.toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Warehouse' })).not.toBeInTheDocument()
    mocks.all = false
  })

  it('asks which DR a new item is for in the All DRs view', async () => {
    const user = userEvent.setup()
    mocks.all = true
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'New item' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(within(dialog).getByLabelText(/^Disaster Response/)).toBeInTheDocument()
    mocks.all = false
  })

  it('shows an item\'s history to the roles that see every DR', async () => {
    const user = userEvent.setup()
    mocks.all = true
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'E547-0001' }))
    expect(await screen.findByText('To Alex Rivera at HQ')).toBeInTheDocument()
    mocks.all = false
  })

  it('shows other roles the details of an item without its history', async () => { // scenario 313
    const user = userEvent.setup()
    mocks.canEditEquipment = false
    mocks.inventory = [item({ purchasePrice: 1250, vendorName: 'Dell Direct' })]
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'E547-0001' }))
    const details = await screen.findByRole('region', { name: 'Details' })
    expect(details).toHaveTextContent('Dell Direct')
    expect(details).not.toHaveTextContent('Purchase price')
    expect(screen.queryByRole('region', { name: 'History' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  })

  // Scenarios 310 and 311.
  it('groups the equipment on tabs that say how much each holds', async () => {
    const user = userEvent.setup()
    mocks.inventory = [
      item({ id: 1, itemNumber: 'LOOSE' }), item({ id: 9, itemNumber: 'BOX', isCase: true, childCount: 1 }),
      item({ id: 2, itemNumber: 'PACKED', parentCaseId: 9, parentCaseNumber: 'BOX', maintenanceNote: 'Cracked' }), item({ id: 3, itemNumber: 'OLD', isActive: false }),
    ]
    wrap(<InventoryPage />)
    const listed = () => ['LOOSE', 'BOX', 'PACKED', 'OLD'].filter((n) => screen.queryByRole('button', { name: n }))
    expect(listed()).toEqual(['LOOSE', 'BOX', 'PACKED'])
    await user.click(screen.getByRole('tab', { name: 'Items (2)' }))
    expect(listed()).toEqual(['LOOSE', 'PACKED'])
    await user.click(screen.getByRole('tab', { name: 'Cases (1)' }))
    expect(listed()).toEqual(['BOX'])
    await user.click(screen.getByRole('tab', { name: 'Needs maintenance (1)' }))
    expect(listed()).toEqual(['PACKED'])
    await user.click(screen.getByRole('tab', { name: 'Retired' }))
    expect(listed()).toEqual(['OLD'])
    expect(screen.getByRole('tab', { name: 'Retired (1)' })).toBeInTheDocument()
  })

  // Scenario 312.
  it('shows the details of an item beside its history, and edits it from there', async () => {
    const user = userEvent.setup()
    mocks.role = 'DrUser'
    mocks.inventory = [item({ manufacturer: 'Dell', modelNumber: 'E5470', vendorName: 'Dell Direct', purchasePrice: 1250, accessories: 'Mouse' })]
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'E547-0001' }))
    const details = await screen.findByRole('region', { name: 'Details' })
    for (const text of ['Dell', 'E5470', 'Dell Direct', '$1,250.00', 'Mouse', 'SN1', 'HQ', '466-22']) expect(details).toHaveTextContent(text)
    expect(details).not.toHaveTextContent('In case')
    expect(within(screen.getByRole('region', { name: 'History' })).getByText('To Alex Rivera at HQ')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByText('Edit item')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Details' })).not.toBeInTheDocument()
  })

  it('leaves the columns the details cover out of the list to start with', () => { // scenario 314
    wrap(<InventoryPage />)
    expect(screen.queryByRole('columnheader', { name: /^Vendor/ })).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /^Serial/ })).toBeInTheDocument()
    expect(screen.getByDisplayValue('10 of 13 columns shown')).toBeInTheDocument()
  })

  it('stays read only for a viewer in the All DRs view', () => {
    mocks.all = true
    mocks.canEditEquipment = false
    wrap(<InventoryPage />)
    expect(screen.queryByRole('button', { name: 'New item' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit E547-0001' })).not.toBeInTheDocument()
    mocks.all = false
  })

  it('hides the change buttons for a DR user without the Inventory permission on this DR', () => {
    mocks.access = { inventory: false }
    wrap(<InventoryPage />)
    expect(screen.queryByRole('button', { name: 'New item' })).not.toBeInTheDocument()
    mocks.access = undefined
  })

  it('lets an admin edit the national warehouse as well as the DR locations', () => {
    mocks.locations = [loc({ drNumber: '466-22' }), loc({ id: 2, code: 'LFC', name: 'Logistics Fulfillment Center', isLogisticsCenter: true, disasterResponseId: null, drNumber: null })]
    wrap(<LocationsPage />)
    expect(screen.getByRole('button', { name: 'Edit Logistics Fulfillment Center' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Headquarters' })).toBeInTheDocument()
  })

  it('hides warehouse details and the national location actions without warehouse access', () => {
    mocks.warehouse = false
    wrap(<LocationsPage />)
    expect(screen.queryByRole('columnheader', { name: /^Warehouse/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Logistics center')).not.toBeInTheDocument()
    expect(screen.getByText('National location')).toBeInTheDocument()
  })

  it('shows a Warehouse column and offers the warehouse mark only on a location that is not on a DR', async () => {
    const user = userEvent.setup()
    mocks.locations = [loc({ drNumber: '466-22' }), loc({ id: 2, code: 'LFC', name: 'Logistics Fulfillment Center', isLogisticsCenter: true, disasterResponseId: null, drNumber: null })]
    wrap(<LocationsPage />)
    expect(screen.getByRole('columnheader', { name: /^Warehouse/ })).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New national location / warehouse' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit Headquarters' }))
    expect(screen.queryByRole('checkbox', { name: /This is where inventory is stored/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel', hidden: true }))

    await user.click(screen.getByRole('button', { name: 'Edit Logistics Fulfillment Center' }))
    expect(await screen.findByRole('checkbox', { name: /This is where inventory is stored/, hidden: true })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Cancel', hidden: true }))

    await user.click(screen.getByRole('button', { name: 'New location', hidden: true }))
    expect(screen.queryByRole('checkbox', { name: /This is where inventory is stored/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Not on a DR/, hidden: true }))
    expect(screen.getByRole('checkbox', { name: /This is where inventory is stored/, hidden: true })).not.toBeChecked()
  })

  it('tells the user when there is no Disaster Response', () => {
    mocks.dr = null
    wrap(<InventoryPage />)
    expect(screen.getByText(/No Disaster Response is selected/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New item' })).not.toBeInTheDocument()
  })
})

describe('LocationsPage', () => {
  it('lists locations, lets an admin edit the national center and validates the code length', async () => {
    const user = userEvent.setup()
    wrap(<LocationsPage />)
    expect(screen.getByText('Logistics Fulfillment Center')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Edit Logistics/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'New location', hidden: true }))
    const dialog = await screen.findByRole('dialog', {}, { timeout: 5000 })
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(within(dialog).getByLabelText(/^Code/), 'SHELTER')
    await user.type(within(dialog).getByLabelText(/^Name/), 'Shelter')
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ id: undefined, dto: expect.objectContaining({ code: 'SHELTER', name: 'Shelter' }) }), expect.anything())
  })

  it('refuses a closed date before the opened date', async () => {
    const user = userEvent.setup()
    wrap(<LocationsPage />)
    await user.click(screen.getByRole('button', { name: 'Edit Headquarters' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Opened'), { target: { value: '2026-05-02' } })
    fireEvent.change(within(dialog).getByLabelText('Closed'), { target: { value: '2026-05-01' } })
    expect(within(dialog).getByText('Cannot be before the opened date.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})

describe('InventoryPage cases', () => {
  it('offers no retiring of national equipment to a DR user', () => {
    mocks.inventory = [item({ canRetire: false })]
    wrap(<InventoryPage />)
    expect(screen.getByLabelText('E547-0001 is national equipment')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit E547-0001' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retire E547-0001' })).not.toBeInTheDocument()
  })

  const box = { id: 9, itemNumber: 'VZN-C01', description: 'Verizon case', status: 'InStock', locationName: 'HQ', isSealed: true, items: [] }

  // Scenarios 270 and 271.
  it('colors cases by their seal, and anything that needs maintenance, and says the same in words', () => {
    mocks.inventory = [
      item({ id: 1, itemNumber: 'PLAIN' }), item({ id: 2, itemNumber: 'BROKEN', maintenanceNote: 'Cracked' }),
      item({ id: 3, itemNumber: 'SHUT', isCase: true, isSealed: true }), item({ id: 4, itemNumber: 'OPEN', isCase: true }),
      item({ id: 5, itemNumber: 'BAD-CASE', isCase: true, isSealed: true, maintenanceNote: 'Latch' }),
    ]
    wrap(<InventoryPage />)
    const look = (number: string) => {
      const row = screen.getAllByRole('row').find((r) => within(r).queryByText(number))!
      return { background: getComputedStyle(row).backgroundColor, weight: getComputedStyle(row).fontWeight }
    }
    const [plain, broken, shut, open, badCase] = ['PLAIN', 'BROKEN', 'SHUT', 'OPEN', 'BAD-CASE'].map(look)
    expect(new Set([plain, broken, shut, open].map((l) => l.background)).size).toBe(4)
    expect(badCase.background).toBe(broken.background)
    expect([shut, open, badCase].map((l) => l.weight)).toEqual(Array(3).fill(shut.weight))
    expect([plain, broken].map((l) => l.weight)).not.toContain(shut.weight)

    expect(screen.getByRole('cell', { name: 'Sealed' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Not sealed' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Needs maintenance' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Sealed, Needs maintenance' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Row colors' })).toHaveTextContent('Case, sealedCase, not sealedItem or case that needs maintenance')
  })

  // Scenario 257.
  it('defines a new case with the dimensions of its type, changed for this one, and then opens it', async () => {
    mocks.locations = [loc({ id: 1, name: 'HQ' })]
    mocks.fetchCase.mockResolvedValue({ ...box, itemNumber: 'NEW-C1', isSealed: false })
    mocks.save.mockImplementation((_: unknown, o: { onSuccess: (i: unknown) => void }) => o.onSuccess({ id: 77, disasterResponseId: 7, itemNumber: 'NEW-C1' }))
    const user = userEvent.setup()
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'New case' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await user.type(within(dialog).getByLabelText(/^Item number/), 'NEW-C1')
    expect(within(dialog).queryByLabelText('Length (inches)')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('combobox', { name: /^Case type/, hidden: true }))
    expect(screen.queryByRole('option', { name: /LT-E5470/, hidden: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: /CASE-VZN/, hidden: true }))
    expect(within(dialog).getByLabelText('Length (inches)')).toHaveValue(20)
    await user.clear(within(dialog).getByLabelText('Height (inches)'))
    await user.click(within(dialog).getByRole('combobox', { name: /^Location/, hidden: true }))
    await user.click(screen.getByRole('option', { name: /HQ/, hidden: true }))
    expect(within(dialog).getByRole('button', { name: 'Save', hidden: true })).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Height (inches)'), '9.5')
    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.save.mock.calls[0][0].dto).toMatchObject({ itemNumber: 'NEW-C1', itemTypeId: 2, locationId: 1, caseSize: { lengthInches: 20, widthInches: 16, heightInches: 9.5 } })
    expect(mocks.fetchCase).toHaveBeenCalledWith(7, 77)
    expect(await screen.findByText('Case NEW-C1')).toBeInTheDocument()
    mocks.save.mockReset()
  })

  it('opens a case from its row, and by scanning its number', async () => {
    mocks.inventory = [item({ id: 9, itemNumber: 'VZN-C01', isCase: true })]
    mocks.fetchCase.mockResolvedValue(box)
    mocks.lookupCase.mockResolvedValue(null)
    const user = userEvent.setup()
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'Open case VZN-C01' }))
    expect(mocks.fetchCase).toHaveBeenCalledWith(7, 9)
    expect(await screen.findByText(/Seal: Sealed/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close', hidden: true }))

    await user.type(screen.getByLabelText('Scan a case to open'), 'NOPE{Enter}')
    expect(mocks.lookupCase).toHaveBeenCalledWith(7, 'NOPE')
    expect(await screen.findByText('No case has the number NOPE.')).toBeInTheDocument()
  })
})

describe('CountsPage', () => {
  const detail = (completed: string | null): CountSessionDetail => ({
    session: { id: 5, locationId: 1, locationName: 'HQ', name: 'Weekly', startedAtUtc: '2026-01-01T00:00:00Z', completedAtUtc: completed, expectedCount: 3, foundCount: 1, notFoundCount: 0, unexpectedCount: 1 },
    lines: [{ id: 1, itemId: 1, itemNumber: 'E547-0001', description: 'Laptop', scannedNumber: 'E547-0001', outcome: 'Found' }, { id: 2, itemId: null, itemNumber: null, description: null, scannedNumber: 'XYZ', outcome: 'Unexpected' }],
  })

  beforeEach(() => {
    mocks.counts = [{ id: 5, locationId: 1, locationName: 'HQ', name: 'Weekly', startedAtUtc: '2026-01-01T00:00:00Z', completedAtUtc: null, expectedCount: 3, foundCount: 1, notFoundCount: 0, unexpectedCount: 1 }]
  })

  it('opens a count, scans a number with Enter and finishes it', async () => {
    const user = userEvent.setup()
    mocks.detail = detail(null)
    wrap(<CountsPage />)
    await user.click(screen.getByRole('button', { name: 'Open Weekly' }))
    expect(screen.getByText(/expected 3, found 1, not found 0, unexpected 1/)).toBeInTheDocument()
    expect(screen.getAllByText('Unexpected').length).toBeGreaterThan(0)

    await user.type(screen.getByLabelText(/Scan or type/), 'E547-0002{Enter}')
    expect(mocks.scan).toHaveBeenCalledWith('E547-0002', expect.anything())

    // Scenario 182: what does not match is shown before anything changes.
    await user.click(screen.getByRole('button', { name: 'Finish count' }))
    expect(screen.getByText('GONE-1 Phone – Not scanned')).toBeInTheDocument()
    expect(screen.getByText('BACK-1 Radio – Was missing')).toBeInTheDocument()
    expect(mocks.complete).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Update the inventory and finish' }))
    expect(mocks.complete).toHaveBeenCalled()
  })

  it('shows a finished count without the scan box or the finish button', async () => {
    const user = userEvent.setup()
    mocks.detail = detail('2026-01-01T01:00:00Z')
    wrap(<CountsPage />)
    await user.click(screen.getByRole('button', { name: 'Open Weekly' }))
    expect(screen.getByText(/This count is finished/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Scan or type/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finish count' })).not.toBeInTheDocument()
  })

  it('starts a count of a chosen location', async () => {
    const user = userEvent.setup()
    wrap(<CountsPage />)
    await user.click(screen.getByRole('button', { name: 'New count' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Start' })).toBeDisabled()
  })
})

// Scenario 183: a location can be put on other DRs.
describe('sharing with other DRs', () => {
  it('offers the other DRs on a new location and sends what is picked', async () => {
    const user = userEvent.setup()
    mocks.canEditEquipment = true
    wrap(<LocationsPage />)
    await user.click(screen.getByRole('button', { name: 'New location' }))
    await user.type(screen.getByRole('textbox', { name: /^Code/ }), 'AB')
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Annex')
    await user.click(screen.getByRole('combobox', { name: /Also on these DRs/ }))
    await user.click(screen.getByRole('menuitemcheckbox', { name: '999-99 Other' }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ dto: expect.objectContaining({ alsoOnDrIds: [99] }) }), expect.anything())
  })
})

// Scenario 189: the item's record shows where it has been and takes notes.
describe('item record', () => {
  it('has tabs for places and notes, adds a maintenance note and marks one fixed', async () => {
    const user = userEvent.setup()
    mocks.canEditEquipment = true
    mocks.all = true
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'E547-0001' }))
    await user.click(await screen.findByRole('tab', { name: 'Locations' }, { timeout: 5000 }))
    expect(screen.getByText('HQ – Headquarters')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Notes' }))
    await user.type(screen.getByRole('textbox', { name: 'New note' }), 'Lost its charger')
    await user.click(screen.getByRole('checkbox', { name: 'It needs maintenance' }))
    await user.click(screen.getByRole('button', { name: 'Add note' }))
    expect(mocks.noteChange).toHaveBeenCalledWith({ text: 'Lost its charger', isMaintenance: true }, expect.anything())
    await user.click(screen.getByRole('button', { name: 'Mark fixed' }))
    await user.click(screen.getByRole('button', { name: 'Save as fixed' }))
    expect(mocks.noteChange).toHaveBeenCalledWith({ fixed: 4, done: '' })
    mocks.all = false
  })
})

// Scenarios 240 to 245: each history has its own tab.
describe('item histories', () => {
  const open = async (tab: string) => {
    const user = userEvent.setup()
    mocks.all = true
    wrap(<InventoryPage />)
    await user.click(screen.getByRole('button', { name: 'E547-0001' }))
    await user.click(await screen.findByRole('tab', { name: tab }, { timeout: 5000 }))
    return user
  }

  it('says when it was at a location, who put it there and what came next', async () => {
    await open('Locations')
    expect(screen.getByText(/^From .* by lead@example.org$/)).toBeInTheDocument()
    expect(screen.getByText(/^Until .*, then issued$/)).toBeInTheDocument()
  })

  it('lists each Disaster Response and how its time there ended', async () => {
    await open('Disaster Responses')
    expect(screen.getByText('DR 466-22')).toBeInTheDocument()
    expect(screen.getByText('On it now')).toBeInTheDocument()
    // A time the API sent without a zone is UTC.
    expect(screen.getByText(`From ${new Date('2026-12-01T10:00:00Z').toLocaleString()} by lead@example.org`)).toBeInTheDocument()
    expect(screen.getByText(/by lfc@example.org\. Back at the warehouse$/)).toBeInTheDocument()
  })

  it('lists problems with who fixed them, takes a new one and marks either kind fixed', async () => {
    const user = await open('Maintenance')
    expect(screen.getByText(/^Fixed .* by fixer@example.org$/)).toBeInTheDocument()
    expect(screen.getByText('What was done: New battery')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Mark fixed' })).toHaveLength(2)
    // Nothing is marked until it is saved, and what was done goes with it (scenario 256).
    await user.click(screen.getAllByRole('button', { name: 'Mark fixed' })[0])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mocks.noteChange).not.toHaveBeenCalled()
    await user.click(screen.getAllByRole('button', { name: 'Mark fixed' })[0])
    await user.type(screen.getByRole('textbox', { name: 'What was done' }), ' Tightened it ')
    await user.click(screen.getByRole('button', { name: 'Save as fixed' }))
    expect(mocks.noteChange).toHaveBeenCalledWith({ fixed: null, done: 'Tightened it' })
    await user.click(screen.getAllByRole('button', { name: 'Mark fixed' })[0])
    await user.click(screen.getAllByRole('button', { name: 'Save as fixed' })[1])
    expect(mocks.noteChange).toHaveBeenCalledWith({ fixed: 4, done: '' })
    await user.type(screen.getByRole('textbox', { name: 'New problem' }), 'Fan is loud')
    await user.click(screen.getByRole('button', { name: 'Add problem' }))
    expect(mocks.noteChange).toHaveBeenCalledWith({ text: 'Fan is loud', isMaintenance: true }, expect.anything())
  })

  it('shows the maintenance history without buttons to someone who cannot edit', async () => {
    mocks.canEditEquipment = false
    await open('Maintenance')
    expect(screen.getByText('Battery is flat')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark fixed' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'New problem' })).not.toBeInTheDocument()
  })

  it('shows who had it, what went with it and the return', async () => {
    await open('Issues and returns')
    expect(screen.getByText('Drew Kim')).toBeInTheDocument()
    expect(screen.getByText('With: Mouse')).toBeInTheDocument()
    expect(screen.getByText('Return: scuffed lid')).toBeInTheDocument()
    expect(screen.getByText(/^Returned .* by desk@example.org$/)).toBeInTheDocument()
  })
})

// Scenario 202 in docs/test-scenarios.md.
describe.each([['Inventory', InventoryPage], ['Locations', LocationsPage]])('Counting from the %s screen', (_, Page) => {
  it('offers the count sheet and a new count, and opens the count it starts', async () => {
    mocks.start.mockImplementation((_dto, options) => options.onSuccess({ session: { id: 4 } }))
    mocks.detail = { session: { id: 4, name: 'Count of Headquarters', locationName: 'Headquarters', completedAtUtc: null, expectedCount: 4, foundCount: 0, notFoundCount: 0, unexpectedCount: 0 }, lines: [] }
    wrap(<Page />)
    expect(screen.getByRole('button', { name: 'Print count sheet' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New count' }))
    fireEvent.click(screen.getByRole('combobox', { name: /Location to count/ }))
    fireEvent.click(screen.getByRole('option', { name: /Headquarters \(4\)/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(mocks.start).toHaveBeenCalledWith({ locationId: 1 }, expect.anything())
    expect(await screen.findByLabelText(/Scan or type/, {}, { timeout: 5000 })).toBeInTheDocument()
  })

  it('leaves out what the reader may not do', () => {
    mocks.canEditEquipment = false
    wrap(<Page />)
    expect(screen.getByRole('button', { name: 'Print count sheet' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New count' })).not.toBeInTheDocument()
    cleanup()

    mocks.hidden = ['/counts']
    wrap(<Page />)
    expect(screen.queryByRole('button', { name: 'Print count sheet' })).not.toBeInTheDocument()
    cleanup()

    mocks.hidden = []
    mocks.all = true
    wrap(<Page />)
    expect(screen.queryByRole('button', { name: 'Print count sheet' })).not.toBeInTheDocument()
  })

  // Scenario 204 in docs/test-scenarios.md.
  it.each(['Admin', 'Logistics'])('lets %s print for a warehouse, also while every DR is showing', async (role) => {
    mocks.role = role
    mocks.all = true
    mocks.places = [{ id: 30, code: 'LFC', name: 'Logistics Fulfillment Center', drNumber: null, itemCount: 10 }]
    wrap(<Page />)
    expect(screen.queryByRole('button', { name: 'New count' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Print count sheet' }))
    fireEvent.click(screen.getByRole('combobox', { name: /Location to count/ }))
    fireEvent.click(screen.getByRole('option', { name: /Fulfillment Center \(10\) · Not on a DR/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }))
    expect(mocks.printed).toHaveBeenCalledWith(30)
  })
})
