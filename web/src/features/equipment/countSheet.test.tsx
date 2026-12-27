import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ canEditEquipment: false }) }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))

import { CountsPage } from './CountsPage'

describe('Count sheet', () => {
  afterEach(cleanup)

  // Scenario 198 in docs/test-scenarios.md.
  it('downloads the sheet for the chosen location, also for someone who cannot count', async () => {
    api.get.mockImplementation((url: string) => Promise.resolve({ headers: {}, data: url.includes('/sheet') ? new Blob(['%PDF'])
      : url.includes('/locations') ? [{ id: 3, code: 'CLOSET', name: 'Equipment closet', itemCount: 5, isLogisticsCenter: false, dateClosed: null }] : [] }))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter><CountsPage /></MemoryRouter></FluentProvider></QueryClientProvider>)

    expect(screen.queryByRole('button', { name: 'New count' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Print count sheet' }))
    fireEvent.click(await screen.findByRole('combobox', { name: /Location to count/ }))
    fireEvent.click(await screen.findByRole('option', { name: /Equipment closet/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }))
    await vi.waitFor(() => expect(api.get).toHaveBeenCalledWith('/disaster-responses/7/counts/sheet?locationId=3', { responseType: 'blob' }))
  })
})
