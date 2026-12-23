import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const post = vi.hoisted(() => vi.fn())
vi.mock('../api/client', () => ({ apiClient: { post } }))

import { OfflineStatus } from './OfflineStatus'
import { enqueueAction, enqueueReceive, getQueue } from './offlineStore'

const entry = { drId: 7, shipmentId: 1, caseId: 11, caseNumber: 'CPK-C01', receivedItemIds: [101], note: '' }
const wrap = () => render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><OfflineStatus /></FluentProvider></QueryClientProvider>)

beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('OfflineStatus', () => {
  it('shows nothing while online with nothing waiting', () => {
    wrap()
    expect(screen.queryByText(/offline|receipt/i)).toBeNull()
  })

  it('says it is offline and lists the receipts waiting, without sending them', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    enqueueReceive(entry)
    wrap()
    expect(screen.getByText("You're offline.")).toBeInTheDocument()
    expect(screen.getByText(/1 receipt waiting to send: CPK-C01/)).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  it('sends the waiting receipts when the connection returns and says so', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    post.mockResolvedValue({})
    enqueueReceive(entry)
    wrap()
    online.mockReturnValue(true)
    act(() => { window.dispatchEvent(new Event('online')) })

    await waitFor(() => expect(post).toHaveBeenCalledWith('/disaster-responses/7/shipments/1/cases/11/receive', { receivedItemIds: [101], note: '' }))
    expect(await screen.findByText(/1 saved receipt was sent/)).toBeInTheDocument()
    expect(getQueue()).toEqual([])
    await userEvent.setup().click(screen.getByRole('button', { name: 'OK' }))
    expect(screen.queryByText(/saved receipt/)).toBeNull()
  })

  it('shows a refused receipt with the reason until it is dismissed', async () => {
    post.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 409, data: 'This case has not been shipped.' } }))
    enqueueReceive(entry)
    wrap()
    expect(await screen.findByText('Case CPK-C01 was not received.')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('Case CPK-C01 was not received.')).toBeNull()
  })

  it('sends a queued issue and return to their own endpoints, and names one that was refused', async () => {
    post.mockResolvedValueOnce({}).mockRejectedValue(Object.assign(new Error('x'), { response: { status: 409, data: 'LT-0001 is not in stock.' } }))
    enqueueAction({ kind: 'return', drId: 7, label: 'VZN-0101', issueIds: [40], locationId: 1 })
    enqueueAction({ kind: 'issue', drId: 7, label: 'LT-0001', itemIds: [1], locationId: 1, groupCode: 'Logistics', activityCode: 'Supply', positionCode: 'Manager', requestId: 'r-1' })
    wrap()
    expect(await screen.findByText('The issue of LT-0001 was not saved.')).toBeInTheDocument()
    expect(post).toHaveBeenNthCalledWith(1, '/disaster-responses/7/issues/return', { issueIds: [40], locationId: 1, comments: undefined })
    expect(post).toHaveBeenNthCalledWith(2, '/disaster-responses/7/issues', expect.objectContaining({ itemIds: [1], groupCode: 'Logistics', activityCode: 'Supply', positionCode: 'Manager', requestId: 'r-1' }))
  })

  it('emails the document after a queued issue, and says so if only the email failed', async () => {
    post.mockResolvedValueOnce({ data: [{ id: 12 }] }).mockRejectedValue(new Error('smtp'))
    enqueueAction({ kind: 'issue', drId: 7, label: 'LT-0001', itemIds: [1], locationId: 1, groupCode: 'Logistics', requestId: 'r-2', emailDocument: true })
    wrap()
    expect(await screen.findByText(/LT-0001 was issued, but the document could not be emailed/)).toBeInTheDocument()
    expect(post).toHaveBeenNthCalledWith(2, '/disaster-responses/7/issues/12/document/email', null, expect.anything())
    expect(screen.queryByText(/was not saved/)).toBeNull()
  })
})
