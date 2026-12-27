import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ canEditEquipment: true }) }))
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

  // Scenario 179 in docs/test-scenarios.md.
  it('lists the equipment and staff dates and saves the notes', async () => {
    api.get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('dashboard')
      ? { byStatus: [], byLocation: [], staffOnSite: 0, itemsOut: 0, shipmentsOnTheWay: 0 }
      : url.endsWith('summary')
        ? { notes: 'Old note', equipment: { title: 'E', columns: ['Item'], rows: [['LT-9']] }, staff: { title: 'S', columns: ['Last name', 'Start date'], rows: [['Rivera', '2026-12-01']] } }
        : { title: 'Inventory', columns: ['Item'], rows: [] } }))
    api.put.mockResolvedValue({ data: {} })
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter><ReportsPage /></MemoryRouter></FluentProvider></QueryClientProvider>)

    fireEvent.click(screen.getByRole('combobox', { name: 'Report' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Equipment on hand, staff and notes' }))
    expect(await screen.findByText('LT-9')).toBeInTheDocument()
    expect(screen.getByText('2026-12-01')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), { target: { value: 'New note' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save notes' }))
    await vi.waitFor(() => expect(api.put).toHaveBeenCalledWith('/disaster-responses/7/reports/summary/notes', { notes: 'New note' }))
  })

  // Scenario 195 in docs/test-scenarios.md.
  it('draws the bars, narrows by date and downloads the PDF of what is showing', async () => {
    api.get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('dashboard')
      ? { byStatus: [], byLocation: [], staffOnSite: 0, itemsOut: 0, shipmentsOnTheWay: 0 }
      : url.includes('/pdf') ? new Blob(['%PDF'])
        : url.includes('history') ? { title: 'Issue and return history', description: 'Every issue.', chartTitle: 'Items by person', chart: [{ name: 'Rivera, Sam', count: 3 }], columns: ['Person'], rows: [['Rivera, Sam']] }
          : { title: 'Inventory', columns: ['Item'], rows: [] } }))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter><ReportsPage /></MemoryRouter></FluentProvider></QueryClientProvider>)

    fireEvent.click(screen.getByRole('combobox', { name: 'Report' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Issue and return history' }))
    expect(await screen.findByRole('group', { name: 'Rivera, Sam' })).toHaveTextContent('3')
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } })
    await vi.waitFor(() => expect(api.get).toHaveBeenCalledWith('/disaster-responses/7/reports/history?from=2026-12-01'))
    fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }))
    await vi.waitFor(() => expect(api.get).toHaveBeenCalledWith('/disaster-responses/7/reports/history/pdf?from=2026-12-01', { responseType: 'blob' }))
  })
})
