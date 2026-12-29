import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))

import { StockTiles } from './StockTiles'
import { StockTilesCard } from './StockTilesCard'
import { readableOn } from './tileColor'

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}>{ui}</FluentProvider></QueryClientProvider>)

afterEach(cleanup)

// Scenario 206 in docs/test-scenarios.md.
describe('StockTiles', () => {
  it('says how stock stands in words as well as colour', () => {
    wrap(<StockTiles label="Tiles" tiles={[
      { itemGroupId: 1, name: 'Laptops', inStock: 2, issued: 1, color: '#d13438', below: 5 },
      { itemGroupId: 2, name: 'Printers', inStock: 9, issued: 0, color: '#107c10', below: null },
      { itemGroupId: 3, name: 'Tablets', inStock: 0, issued: 0, color: '', below: null },
    ]} />)
    expect(screen.getAllByRole('listitem').map((t) => t.textContent)).toEqual([
      '2in stockLaptops1 issuedBelow 5', '9in stockPrinters0 issuedAmple', '0in stockTablets0 issued',
    ])
  })

  it('puts dark text on a light colour and light text on a dark one', () => {
    expect(['#ffb900', '#107c10', '#ffffff', '#000000'].map(readableOn)).toEqual(['#000000', '#ffffff', '#000000', '#ffffff'])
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
