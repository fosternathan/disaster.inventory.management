import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() }))
const auth = vi.hoisted(() => ({ canEditEquipment: true }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))

import { HotelsPage, SitRepsPage, StaffPage, VehiclesPage } from './StaffingPages'

const data: Record<string, unknown> = {
  roster: [{ id: 1, firstName: 'Alex', lastName: 'Rivera', memberNumber: '1001', groupCode: 'DST', activityCode: '', positionCode: '', hotelId: 4, vehicleId: null, itemsOut: 2 }],
  'roster/options': { groups: [{ code: 'DST', name: 'Technology' }], activities: [], positions: [], classes: [], categories: [] },
  hotels: [{ id: 4, name: 'Comfort Inn', city: 'Mayfield', guests: 1 }],
  vehicles: [{ id: 6, make: 'Ford', model: 'Transit', plateNumber: 'ORG-1', hasGasCard: true, isRedCross: false, drivers: '' }],
  sitreps: [{ id: 8, reportDate: '2026-12-01', summary: 'Opened.', createdBy: 'x' }],
}
const wrap = (page: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter>{page}</MemoryRouter></FluentProvider></QueryClientProvider>)

describe('Staffing screens', () => {
  beforeEach(() => {
    auth.canEditEquipment = true
    api.get.mockReset().mockImplementation((url: string) => Promise.resolve({ data: data[url.replace('/disaster-responses/7/', '')] }))
    for (const call of [api.put, api.post, api.delete]) call.mockReset().mockResolvedValue({ data: {} })
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('shows each person with their hotel and adds someone new', async () => {
    wrap(<StaffPage />)
    expect(await screen.findByText('Rivera, Alex')).toBeInTheDocument()
    expect(await screen.findByText('Comfort Inn')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New person' }))
    fireEvent.change(screen.getByRole('textbox', { name: /^First name/ }), { target: { value: 'Sam' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Last name/ }), { target: { value: 'Stone' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true }))
    await waitFor(() => expect(api.post.mock.calls[0]).toEqual(['/disaster-responses/7/roster', expect.objectContaining({ firstName: 'Sam', lastName: 'Stone', hotelId: null })]))
  })

  it('edits and deletes a hotel', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    wrap(<HotelsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Comfort Inn' }))
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/disaster-responses/7/hotels/4'))
    fireEvent.click(screen.getByRole('button', { name: 'Edit Comfort Inn' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true }))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/disaster-responses/7/hotels/4', expect.objectContaining({ name: 'Comfort Inn' })))
  })

  it('lists vehicles and reports, read only for someone who cannot edit', async () => {
    auth.canEditEquipment = false
    wrap(<VehiclesPage />)
    expect(await screen.findByText('ORG-1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New vehicle' })).not.toBeInTheDocument()
    cleanup()
    wrap(<SitRepsPage />)
    expect(await screen.findByText('Opened.')).toBeInTheDocument()
  })
})
