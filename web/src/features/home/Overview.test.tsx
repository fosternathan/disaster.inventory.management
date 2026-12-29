import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), select: vi.fn(), save: vi.fn(), role: 'Admin', current: null as unknown }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: mocks.role === 'Admin', user: { role: mocks.role, drOnly: mocks.role === 'DrUser' } }) }))
vi.mock('../equipment/equipment.api', () => ({
  useItemTypes: () => ({ data: [{ id: 3, name: 'Laptop', dashboardColor: '#0f6cbd', restockBelow: 5 }] }),
  useSetItemTypeDashboard: () => ({ mutate: mocks.save, reset: vi.fn() }),
}))
vi.mock('../../api/client', () => ({ apiClient: { get: mocks.get } }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ select: mocks.select, current: mocks.current }) }))

import { Overview } from './Overview'

// Scenario 173 in docs/test-scenarios.md.
describe('Overview', () => {
  afterEach(cleanup)

  it('shows each Disaster Response and warehouse, and opens a DR', async () => {
    mocks.get.mockResolvedValue({ data: {
      disasterResponses: [{ id: 7, drNumber: '466-22', name: 'Tornado', status: 'Open', items: 12, inStock: 9, issued: 3, onTheWay: 1, missing: 0, staffOnSite: 5, types: [{ itemTypeId: 3, name: 'Laptop', color: '#0f6cbd', inStock: 2, restockBelow: 5, restock: true }] }],
      warehouses: [{ id: 2, name: 'Fulfillment Center', city: 'Austin', state: 'TX', inStock: 40, cases: 6, outbound: 1, tiles: [{ itemGroupId: 1, name: 'Laptops', inStock: 40, issued: null, color: '#107c10', below: null }] }],
    } })
    render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><Overview /></MemoryRouter></FluentProvider></QueryClientProvider>)

    expect(await screen.findByRole('group', { name: 'DR 466-22' })).toHaveTextContent('Equipment12')
    expect(screen.getByRole('group', { name: 'Fulfillment Center' })).toHaveTextContent('Items in stock40')
    // Scenario 211: a warehouse has tiles too, with nothing about issued.
    expect(screen.getByRole('list', { name: 'Equipment tiles of Fulfillment Center' })).toHaveTextContent(/^40in stockLaptopsAmple$/)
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

  it('says so when no Disaster Response is open', async () => {
    mocks.get.mockReset().mockResolvedValue({ data: { disasterResponses: [], warehouses: [] } })
    render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><Overview /></MemoryRouter></FluentProvider></QueryClientProvider>)
    expect(await screen.findByText('No Disaster Response is open.')).toBeInTheDocument()
  })

  // Scenario 212
  it("shows a DR user the DR in the header only, with nothing to pick", async () => {
    const dr = { status: 'Open', items: 1, inStock: 1, issued: 0, onTheWay: 0, missing: 0, staffOnSite: 0, types: [], tiles: [] }
    mocks.role = 'DrUser'
    mocks.get.mockReset().mockResolvedValue({ data: { warehouses: [], disasterResponses: [{ ...dr, id: 7, drNumber: '466-22', name: 'Tornado' }, { ...dr, id: 8, drNumber: '512-26', name: 'Wildfire' }] } })
    const show = () => render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><Overview /></MemoryRouter></FluentProvider></QueryClientProvider>)
    mocks.current = { id: 8 }
    show()
    expect(await screen.findByRole('group', { name: 'DR 512-26' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'DR 466-22' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Show' })).not.toBeInTheDocument()
    cleanup()
    mocks.current = { id: 9 } // a closed one is not on the dashboard
    show()
    expect(await screen.findByText('Your Disaster Response is closed.')).toBeInTheDocument()
    mocks.role = 'Admin'
    mocks.current = null
  })

  // Scenarios 206 and 209 in docs/test-scenarios.md.
  it('shows every DR with its tiles, narrows to one DR and refreshes by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const dr = { status: 'Open', items: 1, inStock: 1, issued: 0, onTheWay: 0, missing: 0, staffOnSite: 0, types: [] }
    mocks.get.mockReset().mockResolvedValue({ data: { warehouses: [], disasterResponses: [
      { ...dr, id: 7, drNumber: '466-22', name: 'Tornado', tiles: [{ itemGroupId: 1, name: 'Laptops', inStock: 4, issued: 2, color: '#d13438', below: 5 }] },
      { ...dr, id: 8, drNumber: '512-26', name: 'Wildfire', tiles: [{ itemGroupId: 1, name: 'Laptops', inStock: 40, issued: 0, color: '#107c10', below: null }] },
    ] } })
    render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><Overview /></MemoryRouter></FluentProvider></QueryClientProvider>)

    expect(await screen.findByRole('list', { name: 'Equipment tiles of DR 466-22' })).toHaveTextContent('4in stockLaptops2 issuedBelow 5')
    expect(screen.getByRole('list', { name: 'Equipment tiles of DR 512-26' })).toHaveTextContent('Ample')
    fireEvent.click(screen.getByRole('combobox', { name: 'Show' }))
    fireEvent.click(screen.getByRole('option', { name: '512-26 Wildfire' }))
    expect(screen.queryByRole('group', { name: 'DR 466-22' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'DR 512-26' })).toBeInTheDocument()

    expect(mocks.get).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(31_000)
    expect(mocks.get).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})
