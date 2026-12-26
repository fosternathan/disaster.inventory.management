import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({ apiClient: { get: vi.fn(async () => ({ data: { hidden: ['reports', 'disaster-responses'] } })) } }))

import { useCanSeeScreen } from './useMyScreens'

// Scenario 193 in docs/test-scenarios.md.
describe('useCanSeeScreen', () => {
  it('takes screens without View off the menu, and never Home', async () => {
    const client = new QueryClient()
    const { result } = renderHook(() => useCanSeeScreen(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
    await waitFor(() => expect(result.current('/reports')).toBe(false))
    expect(result.current('/dr-team')).toBe(false)
    expect(result.current('/inventory')).toBe(true)
    expect(result.current('/')).toBe(true)
  })
})
