import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), select: vi.fn(), save: vi.fn() }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: true }) }))
vi.mock('../equipment/equipment.api', () => ({
  useItemTypes: () => ({ data: [{ id: 3, name: 'Laptop', dashboardColor: '#0f6cbd', restockBelow: 5 }] }),
  useSetItemTypeDashboard: () => ({ mutate: mocks.save, reset: vi.fn() }),
}))
vi.mock('../../api/client', () => ({ apiClient: { get: mocks.get } }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ select: mocks.select }) }))

import { Overview } from './Overview'

// Scenario 173 in docs/test-scenarios.md.
describe('Overview', () => {
  afterEach(cleanup)

  it('shows each Disaster Response and warehouse, and opens a DR', async () => {
    mocks.get.mockResolvedValue({ data: {
      disasterResponses: [{ id: 7, drNumber: '466-22', name: 'Tornado', status: 'Open', items: 12, inStock: 9, issued: 3, onTheWay: 1, missing: 0, staffOnSite: 5, types: [{ itemTypeId: 3, name: 'Laptop', color: '#0f6cbd', inStock: 2, restockBelow: 5, restock: true }] }],
      warehouses: [{ id: 2, name: 'Fulfillment Center', city: 'Austin', state: 'TX', inStock: 40, cases: 6, outbound: 1 }],
    } })
    render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><Overview /></MemoryRouter></FluentProvider></QueryClientProvider>)

    expect(await screen.findByRole('group', { name: 'DR 466-22' })).toHaveTextContent('Equipment12')
    expect(screen.getByRole('group', { name: 'Fulfillment Center' })).toHaveTextContent('Items in stock40')
    fireEvent.click(screen.getByRole('button', { name: 'Open the inventory of DR 466-22' }))
    expect(mocks.select).toHaveBeenCalledWith(7)
    // Scenario 185: watched types show with a restock warning, and an Admin sets their colour and level.
    expect(screen.getByRole('list', { name: 'Watched equipment of DR 466-22' })).toHaveTextContent('LaptopRestock: below 52')
    fireEvent.click(screen.getByRole('button', { name: 'Item colours and restock levels' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Item type' }))
    fireEvent.click(screen.getByRole('option', { name: 'Laptop' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(mocks.save).toHaveBeenCalledWith({ id: 3, color: '#0f6cbd', restockBelow: 5 })
  })
})
