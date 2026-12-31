import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))

import { StockTiles } from './StockTiles'
import { StockTilesCard } from './StockTilesCard'

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}>{ui}</FluentProvider></QueryClientProvider>)

afterEach(cleanup)

// Scenario 206 in docs/test-scenarios.md.
describe('StockTiles', () => {
  it('says how stock stands in words as well as color', () => {
    wrap(<StockTiles label="Tiles" tiles={[
      { itemGroupId: 1, name: 'Laptops', inStock: 2, issued: 1, color: '#d13438', below: 5 },
      { itemGroupId: 2, name: 'Printers', inStock: 9, issued: 0, color: '#107c10', below: null },
      { itemGroupId: 3, name: 'Tablets', inStock: 0, issued: 0, color: '#d13438', below: 1 },
    ]} />)
    expect(screen.getAllByRole('listitem').map((t) => t.textContent)).toEqual([
      '2in stockLaptops1 issuedBelow 5', '9in stockPrinters0 issuedAmple', '0in stockTablets0 issuedOut of stock',
    ])
  })
})

// Scenario 208 in docs/test-scenarios.md.
describe('StockTilesCard', () => {
  beforeEach(() => {
    api.get.mockReset().mockResolvedValue({ data: [{ id: 4, name: 'Laptops', showOnDashboard: true, showOnSitrep: false, levels: [{ below: 10, color: '#ffb900' }] }] })
    api.put.mockReset().mockResolvedValue({})
  })

  it('saves where a tile shows and its levels', async () => {
    wrap(<StockTilesCard />)
    const row = within(await screen.findByRole('group', { name: 'Laptops' }))
    expect(row.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(row.getByRole('checkbox', { name: 'SitRep' }))
    fireEvent.click(row.getByRole('button', { name: 'Add a level' }))
    expect(row.getByRole('button', { name: 'Add a level' })).toBeDisabled() // two at most
    expect(row.getByRole('button', { name: 'Save' })).toBeDisabled() // the new level has no number yet
    fireEvent.change(row.getByRole('spinbutton', { name: 'Level 2: fewer than' }), { target: { value: '10' } })
    expect(row.getByRole('button', { name: 'Save' })).toBeDisabled() // the same as the first
    fireEvent.change(row.getByRole('spinbutton', { name: 'Level 2: fewer than' }), { target: { value: '3' } })
    fireEvent.click(row.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/item-groups/4/tile', {
      showOnDashboard: true, showOnSitrep: true, levels: [{ below: 10, color: '#ffb900' }, { below: 3, color: '#d13438' }],
    }))
    expect(await row.findByText('Saved.')).toBeInTheDocument()
  })

  it('shows why a save was refused', async () => {
    api.put.mockRejectedValue(new Error('x'))
    wrap(<StockTilesCard />)
    const row = within(await screen.findByRole('group', { name: 'Laptops' }))
    fireEvent.click(row.getByRole('button', { name: 'Remove level 1' }))
    fireEvent.click(row.getByRole('button', { name: 'Save' }))
    expect(await row.findByText('Something went wrong.')).toBeInTheDocument()
  })
})

// Scenarios 290 to 293 in docs/test-scenarios.md.
describe('Equipment categories', () => {
  const group = (id: number, name: string) => ({ id, name, showOnDashboard: false, showOnSitrep: false, levels: [] })
  const type = (id: number, name: string, description: string, itemGroupId: number, itemGroupName: string) => ({ id, name, description, itemGroupId, itemGroupName })
  const row = async (name: string) => within(await screen.findByRole('group', { name }))

  beforeEach(() => {
    api.get.mockReset().mockImplementation(async (url: string) => ({
      data: url === '/item-types'
        ? [type(1, 'PROJ', 'Projector', 5, 'Projectors'), type(2, 'BAR', 'Barcode Scanner', 6, 'Misc'), type(3, 'USB', 'USB Stick', 6, 'Misc')]
        : [group(4, 'Drones'), group(6, 'Misc'), group(5, 'Projectors')],
    }))
    api.post.mockReset().mockResolvedValue({ data: group(9, 'Radars') })
    api.delete.mockReset().mockResolvedValue({})
  })

  it('adds a category', async () => {
    wrap(<StockTilesCard />)
    expect(screen.getByRole('button', { name: 'Add category' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'New category' }), { target: { value: ' Radars ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add category' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/item-groups', { name: 'Radars' }))
    expect(await screen.findByText(/^Added Radars/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'New category' })).toHaveValue('')
  })

  it('shows what is in a category and adds item types found by name', async () => {
    wrap(<StockTilesCard />)
    fireEvent.click(await (await row('Projectors')).findByRole('button', { name: 'Items (1)' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(within(dialog.getByRole('list', { name: 'In Projectors' })).getByText(/PROJ/)).toBeInTheDocument()
    expect(dialog.getAllByRole('checkbox')).toHaveLength(2) // not what is in it already
    fireEvent.click(dialog.getByRole('checkbox', { name: /BAR.*now in Misc/ }))
    fireEvent.change(dialog.getByRole('textbox', { name: 'Find an item type to add' }), { target: { value: 'usb' } })
    expect(dialog.getByRole('checkbox', { name: /BAR/ })).toBeChecked() // what is ticked stays in sight
    fireEvent.click(dialog.getByRole('checkbox', { name: /USB/ }))
    fireEvent.click(dialog.getByRole('button', { name: 'Add 2 item types' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/item-groups/5/item-types', { itemTypeIds: [2, 3] }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('removes an empty category once confirmed', async () => {
    wrap(<StockTilesCard />)
    await (await row('Drones')).findByRole('button', { name: 'Items (0)' })
    fireEvent.click((await row('Drones')).getByRole('button', { name: 'Remove Drones' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.queryByRole('combobox')).not.toBeInTheDocument()
    expect(api.delete).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/item-groups/4', { params: {} }))
  })

  it('asks where the item types of a category in use go', async () => {
    wrap(<StockTilesCard />)
    await (await row('Misc')).findByRole('button', { name: 'Items (2)' })
    fireEvent.click((await row('Misc')).getByRole('button', { name: 'Remove Misc' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/2 item types will move/)).toHaveTextContent('No equipment is deleted.')
    expect(dialog.getByRole('button', { name: 'Remove' })).toBeDisabled()
    fireEvent.click(dialog.getByRole('combobox'))
    expect(screen.queryByRole('option', { name: 'Misc', hidden: true })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('option', { name: 'Projectors', hidden: true }))
    fireEvent.click(dialog.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/item-groups/6', { params: { moveTo: 5 } }))
  })
})
