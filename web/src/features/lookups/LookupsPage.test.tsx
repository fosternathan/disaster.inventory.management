import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isAdmin: true,
  hide: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  lookupOrder: vi.fn(),
  categoryOrder: vi.fn(),
  addCategory: vi.fn(),
  addItemTypes: vi.fn(),
  removeCategory: vi.fn(),
  rows: [
    { id: 1, category: 'ShippingCarrier', code: 'FedEx', name: 'FedEx', sortOrder: 10, isActive: true },
    { id: 2, category: 'ShippingCarrier', code: 'Ups', name: 'UPS', sortOrder: 20, isActive: false },
    { id: 3, category: 'SimCarrier', code: 'Verizon', name: 'Verizon', sortOrder: 10, isActive: true },
  ],
}))

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: mocks.isAdmin, canEdit: true }) }))
vi.mock('./lookups.api', () => ({
  useLookups: () => ({ data: mocks.rows, isLoading: false, isError: false }),
  useCreateLookup: () => ({ mutate: mocks.create, reset: vi.fn(), isPending: false, isError: false, error: null }),
  useSetLookupOrder: () => ({ mutate: mocks.lookupOrder, reset: vi.fn(), isPending: false, error: null }),
  useUpdateLookup: () => ({ mutate: mocks.update, isPending: false, isError: false, error: null }),
  useHideLookup: () => ({ mutate: mocks.hide, isPending: false, isError: false, error: null }),
}))

vi.mock('../equipment/equipment.api', () => ({
  useItemTypes: () => ({ data: [{ id: 7, name: 'PROJ', description: 'Projector', itemGroupId: 1, itemGroupName: 'Projectors' }] }),
}))
vi.mock('../stock-tiles/stockTiles.api', () => ({
  // The same id as a lookup value: they are different tables.
  useItemGroupTiles: () => ({ data: [{ id: 1, name: 'Projectors', sortOrder: 10 }, { id: 2, name: 'Drones', sortOrder: 20 }] }),
  useSetCategoryOrder: () => ({ mutate: mocks.categoryOrder, reset: vi.fn(), isPending: false, error: null }),
  useAddCategory: () => ({ mutate: mocks.addCategory, reset: vi.fn(), error: null }),
  useAddItemTypes: () => ({ mutate: mocks.addItemTypes, error: null }),
  useRemoveCategory: () => ({ mutate: mocks.removeCategory, error: null }),
}))

import { LookupsPage } from './LookupsPage'

afterEach(cleanup)

const renderPage = () =>
  render(
    <MemoryRouter>
      <FluentProvider theme={webLightTheme}>
        <LookupsPage />
      </FluentProvider>
    </MemoryRouter>,
  )

describe('LookupsPage', () => {
  it('is admin only', () => {
    mocks.isAdmin = false
    renderPage()
    expect(screen.getByText(/Only administrators/)).toBeInTheDocument()
    mocks.isAdmin = true
  })

  it('lists active and hidden values', () => {
    renderPage()
    expect(screen.getAllByText('Verizon').length).toBeGreaterThan(0)
    expect(screen.getByText('Hidden')).toBeInTheDocument()
  })

  it('hides (soft deletes) an active value and offers to restore a hidden one', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Hide FedEx from new selections' }))
    expect(mocks.hide).toHaveBeenCalledWith(1)
    await user.click(screen.getByRole('button', { name: 'Restore UPS' }))
    expect(mocks.update).toHaveBeenCalledWith({ id: 2, dto: { category: 'ShippingCarrier', name: 'UPS', sortOrder: 20, isActive: true } })
  })

  it('cannot delete a value the app depends on, but can still rename it', async () => {
    const user = userEvent.setup()
    mocks.rows.push({ id: 4, category: 'ReturnMethod', code: 'Manual', name: 'Manually shipped', sortOrder: 30, isActive: true, isRequired: true } as (typeof mocks.rows)[number])
    mocks.hide.mockClear()
    renderPage()

    const remove = screen.getByRole('button', { name: 'Manually shipped is used by the app and cannot be deleted' })
    await user.click(remove)
    expect(mocks.hide).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Edit Manually shipped' }))
    expect(await screen.findByLabelText('Active (used by the app, cannot be hidden)')).toBeDisabled()
    await user.clear(screen.getByLabelText(/^Name/))
    await user.type(screen.getByLabelText(/^Name/), 'Staff')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(mocks.update).toHaveBeenCalledWith(
      { id: 4, dto: { category: 'ReturnMethod', name: 'Staff', sortOrder: 30, isActive: true } },
      expect.anything(),
    )
    mocks.rows.pop()
  })

  it('adds a new shipping carrier', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Lookup Value' }))
    expect(await screen.findByText('New Shipping Carrier', { selector: 'h2, [role=heading]' })).toBeInTheDocument()
    await user.type(await screen.findByLabelText(/^Name/), 'DHL')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.create).toHaveBeenCalledWith({ category: 'ShippingCarrier', name: 'DHL', sortOrder: 30, isActive: true }, expect.anything())
  })

  it('adds a value to any lookup, with an optional code', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Lookup Value' }))
    await user.click(await screen.findByRole('combobox', { name: /^Lookup/ }))
    await user.click(await screen.findByRole('option', { name: 'SIM Carrier' }))
    expect(await screen.findByText('New SIM Carrier', { selector: 'h2, [role=heading]' })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Name/), 'T-Mobile')
    await user.type(screen.getByLabelText(/^Code/), 'TMO')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.create).toHaveBeenCalledWith(
      { category: 'SimCarrier', name: 'T-Mobile', sortOrder: 20, isActive: true, code: 'TMO' },
      expect.anything(),
    )
  })

  // Scenario 296 in docs/test-scenarios/lookups.md.
  it('adds an equipment category, asking only for its name', async () => {
    const user = userEvent.setup()
    mocks.create.mockClear()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Lookup Value' }))
    await user.click(await screen.findByRole('combobox', { name: /^Lookup/ }))
    await user.click(await screen.findByRole('option', { name: 'Equipment Category' }))
    expect(screen.queryByLabelText(/^Code/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^Sort Order/, { selector: '[role=dialog] input' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Name/), 'Radars')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.addCategory).toHaveBeenCalledWith('Radars', expect.anything())
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('puts item types in an equipment category and removes it', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.getAllByText('Equipment Category')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Items in Drones' }))
    await user.click(await screen.findByRole('checkbox', { name: /PROJ.*now in Projectors/ }))
    await user.click(screen.getByRole('button', { name: 'Add 1 item type' }))
    expect(mocks.addItemTypes).toHaveBeenCalledWith({ id: 2, itemTypeIds: [7] }, expect.anything())
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(await screen.findByRole('button', { name: 'Remove Drones' }))
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(mocks.removeCategory).toHaveBeenCalledWith({ id: 2, moveTo: null }, expect.anything())
  })

  // Scenario 297 in docs/test-scenarios/lookups.md.
  it('puts any list in order, hidden values too, with the arrows or A to Z', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Change order' }))
    const names = () => within(screen.getByRole('list', { name: 'Values in order' })).getAllByRole('listitem').map((l) => l.textContent)
    expect(names()).toEqual(['FedEx', 'UPS (hidden)'])
    expect(screen.getByRole('button', { name: 'Save order' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Move UPS up' }))
    await user.click(screen.getByRole('button', { name: 'Save order' }))
    expect(mocks.lookupOrder).toHaveBeenCalledWith({ category: 'ShippingCarrier', ids: [2, 1] }, expect.anything())

    await user.click(screen.getByRole('combobox', { name: 'Lookup' }))
    await user.click(await screen.findByRole('option', { name: 'Equipment Category' }))
    expect(names()).toEqual(['Projectors', 'Drones'])
    await user.click(screen.getByRole('button', { name: 'Sort A to Z' }))
    expect(names()).toEqual(['Drones', 'Projectors'])
    await user.click(screen.getByRole('button', { name: 'Save order' }))
    expect(mocks.categoryOrder).toHaveBeenCalledWith([2, 1], expect.anything())
  })

  it('puts a value where it is dropped', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Change order' }))
    const [first, second] = within(screen.getByRole('list', { name: 'Values in order' })).getAllByRole('listitem')
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
    fireEvent.dragStart(first, { dataTransfer })
    fireEvent.dragOver(second, { dataTransfer })
    fireEvent.drop(second, { dataTransfer })
    expect(within(screen.getByRole('list', { name: 'Values in order' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['UPS (hidden)', 'FedEx'])
  })
})
