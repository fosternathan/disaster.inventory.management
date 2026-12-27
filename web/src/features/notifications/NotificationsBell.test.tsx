import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), select: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: { get: mocks.get, post: mocks.post } }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ select: mocks.select }) }))

import { NotificationsBell } from './NotificationsBell'

// Scenario 190 in docs/test-scenarios.md.
describe('NotificationsBell', () => {
  afterEach(cleanup)

  it('shows how many are unread, lists them, and marks them read on opening one', async () => {
    mocks.get.mockResolvedValue({ data: { unread: 1, items: [{ id: 5, drNumber: '466-22', disasterResponseId: 7, title: 'A shipment is on the way', body: 'See its cases.', link: '/shipping-receiving', createdAtUtc: '2026-12-01T00:00:00Z', unread: true }] } })
    mocks.post.mockResolvedValue({})
    render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter><NotificationsBell /></MemoryRouter></FluentProvider></QueryClientProvider>)

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Go to A shipment is on the way' }))

    expect(mocks.select).toHaveBeenCalledWith(7)
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/notifications/read', { upToId: 5 }))
  })
})
