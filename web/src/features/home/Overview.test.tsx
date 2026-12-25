import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), select: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: { get: mocks.get } }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ select: mocks.select }) }))

import { Overview } from './Overview'

// Scenario 173 in docs/test-scenarios.md.
describe('Overview', () => {
  afterEach(cleanup)

  it('shows each Disaster Response and warehouse, and opens a DR', async () => {
    mocks.get.mockResolvedValue({ data: {
      disasterResponses: [{ id: 7, drNumber: '466-22', name: 'Tornado', status: 'Open', items: 12, inStock: 9, issued: 3, onTheWay: 1, missing: 0, staffOnSite: 5 }],
      warehouses: [{ id: 2, name: 'Fulfillment Center', city: 'Austin', state: 'TX', inStock: 40, cases: 6, outbound: 1 }],
    } })
    render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><Overview /></MemoryRouter></FluentProvider></QueryClientProvider>)

    expect(await screen.findByRole('group', { name: 'DR 466-22' })).toHaveTextContent('Equipment12')
    expect(screen.getByRole('group', { name: 'Fulfillment Center' })).toHaveTextContent('Items in stock40')
    fireEvent.click(screen.getByRole('button', { name: 'Open the inventory of DR 466-22' }))
    expect(mocks.select).toHaveBeenCalledWith(7)
  })
})
