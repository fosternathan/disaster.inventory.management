import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))

import { ReportsPage } from './ReportsPage'

describe('Reports', () => {
  afterEach(cleanup)

  it('shows the dashboard and switches between reports', async () => {
    api.get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('dashboard')
      ? { byStatus: [{ name: 'InStock', count: 5 }], byLocation: [{ name: 'Headquarters', count: 4 }], staffOnSite: 3, itemsOut: 2, shipmentsOnTheWay: 1 }
      : url.endsWith('cases') ? { title: 'Case listing', columns: ['Case'], rows: [['CASE-9']] } : { title: 'Inventory', columns: ['Item'], rows: [['LT-1']] } }))
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter><ReportsPage /></MemoryRouter></FluentProvider></QueryClientProvider>)

    expect(await screen.findByRole('group', { name: 'In stock' })).toHaveTextContent('5')
    expect(screen.getByRole('group', { name: 'Headquarters' })).toHaveTextContent('4')
    expect(await screen.findByText('LT-1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('combobox', { name: 'Report' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Case listing' }))
    expect(await screen.findByText('CASE-9')).toBeInTheDocument()
  })
})
