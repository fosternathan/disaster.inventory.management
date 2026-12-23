import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('../api/client', () => ({ apiClient: api }))

import { PreferencesProvider, usePreferences } from './PreferencesContext'

function Probe({ onReady }: { onReady: (p: ReturnType<typeof usePreferences>) => void }) {
  onReady(usePreferences())
  return <div>app</div>
}

function setup(saved: Record<string, string>) {
  api.get.mockResolvedValue({ data: saved })
  api.put.mockResolvedValue({})
  api.delete.mockResolvedValue({})
  let prefs!: ReturnType<typeof usePreferences>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PreferencesProvider><Probe onReady={(p) => { prefs = p }} /></PreferencesProvider>
    </QueryClientProvider>,
  )
  return () => prefs
}

describe('PreferencesProvider', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers() })

  it('holds the app back until the saved preferences load, then serves them parsed', async () => {
    const prefs = setup({ theme: '"dark"', navOpen: 'false' })
    expect(screen.queryByText('app')).not.toBeInTheDocument()
    await screen.findByText('app')
    expect(prefs().get('theme')).toBe('dark')
    expect(prefs().get('navOpen')).toBe(false)
    expect(prefs().get('grid:hotels')).toBeUndefined()
  })

  it('opens with defaults when the preferences cannot be loaded', async () => {
    api.get.mockRejectedValue(new Error('offline'))
    render(<QueryClientProvider client={new QueryClient()}><PreferencesProvider><div>app</div></PreferencesProvider></QueryClientProvider>)
    await screen.findByText('app')
  })

  it('remembers a change at once and saves it to the server once after a short pause', async () => {
    const prefs = setup({})
    await screen.findByText('app')
    vi.useFakeTimers()
    act(() => { prefs().set('theme', 'dark'); prefs().set('theme', 'light') })
    expect(prefs().get('theme')).toBe('light')
    expect(api.put).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(700) })
    expect(api.put).toHaveBeenCalledTimes(1)
    expect(api.put).toHaveBeenCalledWith('/me/preferences/theme', { value: '"light"' })
  })

  it('resets every preference on the server and forgets them locally', async () => {
    const prefs = setup({ theme: '"dark"', 'grid:hotels': '{}' })
    await screen.findByText('app')
    await act(async () => { await prefs().resetAll() })
    expect(api.delete).toHaveBeenCalledWith('/me/preferences')
    await waitFor(() => expect(prefs().get('theme')).toBeUndefined())
    expect(prefs().get('grid:hotels')).toBeUndefined()
  })
})
