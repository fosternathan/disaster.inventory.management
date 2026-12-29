import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))

import { LodgingCard } from './LodgingCard'

const show = (saved: { enabled: boolean; apiUrl: string; keySet: boolean }) => {
  api.get.mockResolvedValue({ data: saved })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><LodgingCard /></FluentProvider></QueryClientProvider>)
}
const button = (name: string) => screen.getByRole('button', { name })

// Scenarios 220 and 221 in docs/test-scenarios.md.
describe('Hotels from Lodging Management setting', () => {
  beforeEach(() => { for (const call of [api.get, api.put, api.post]) call.mockReset() })
  afterEach(() => cleanup())

  it('is turned on with an address, and tested only once saved', async () => {
    show({ enabled: false, apiUrl: '', keySet: true })
    api.put.mockResolvedValue({ data: { enabled: true, apiUrl: 'https://lodging.example.org/api', keySet: true } })
    api.post.mockResolvedValue({ data: { ok: true, message: 'Connected.' } })
    fireEvent.click(await screen.findByRole('switch', { name: /Offer Lodging Management hotels/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /API address/ }), { target: { value: 'https://lodging.example.org' } })
    expect(button('Test connection')).toBeDisabled()

    fireEvent.click(button('Save hotel source'))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/settings/lodging', { enabled: true, apiUrl: 'https://lodging.example.org' }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: /API address/ })).toHaveValue('https://lodging.example.org/api'))
    await waitFor(() => expect(button('Test connection')).toBeEnabled())

    fireEvent.click(button('Test connection'))
    expect(await screen.findByText('Connected.')).toBeInTheDocument()
    expect(api.post).toHaveBeenCalledWith('/settings/lodging/test')
  })

  it('says when the key is missing and shows why a test failed', async () => {
    show({ enabled: true, apiUrl: 'https://lodging.example.org/api', keySet: false })
    api.post.mockResolvedValue({ data: { ok: false, message: 'The key is not set.' } })
    expect(await screen.findByText(/This app has no key yet/)).toBeInTheDocument()
    fireEvent.click(button('Test connection'))
    expect(await screen.findByText('The key is not set.')).toBeInTheDocument()
  })
})
