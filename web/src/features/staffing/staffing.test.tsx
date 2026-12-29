import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() }))
const auth = vi.hoisted(() => ({ canEditEquipment: true, isAdmin: true }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))

import { HotelsPage, SitRepsPage, StaffPage, VehiclesPage } from './StaffingPages'

const data: Record<string, unknown> = {
  roster: [{ id: 1, firstName: 'Alex', lastName: 'Rivera', memberNumber: '1001', groupCode: 'DST', activityCode: '', positionCode: '', hotelId: 4, vehicleId: null, itemsOut: 2 }],
  'roster/options': {
    groups: [{ code: 'DST', name: 'Technology' }, { code: 'Feed', name: 'Mass Care' }],
    activities: [{ code: 'Net', name: 'Networking' }, { code: 'Kit', name: 'Kitchens' }],
    positions: [{ code: 'Mgr', name: 'Manager' }, { code: 'Cook', name: 'Cook' }],
    combinations: [{ group: 'DST', activity: 'Net', position: 'Mgr' }, { group: 'Feed', activity: 'Kit', position: 'Cook' }],
    classes: [], categories: [],
  },
  hotels: [{ id: 4, name: 'Comfort Inn', city: 'Mayfield', guests: 1 }],
  vehicles: [{ id: 6, make: 'Ford', model: 'Transit', plateNumber: 'ORG-1', hasGasCard: true, isRedCross: false, drivers: '' }],
  'sitreps/tiles': [{ itemGroupId: 1, name: 'Laptops', inStock: 4, issued: 2, color: '#d13438', below: 5 }],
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
    fireEvent.click(screen.getByRole('checkbox', { name: /Can sign in to this DR/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true }))
    await waitFor(() => expect(api.post.mock.calls[0]).toEqual(['/disaster-responses/7/roster', expect.objectContaining({ firstName: 'Sam', lastName: 'Stone', hotelId: null, canSignIn: true })]))
  })

  // Scenario 171 in docs/test-scenarios.md.
  it('offers only the activities of the group and the positions of the activity', async () => {
    wrap(<StaffPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'New person' }))
    const box = (name: string) => screen.getByRole('combobox', { name })
    const pick = (name: string, option: string) => { fireEvent.click(box(name)); fireEvent.click(screen.getByRole('option', { name: option })) }
    expect(box('Activity')).toBeDisabled()

    pick('Group', 'Technology')
    fireEvent.click(box('Activity'))
    expect(screen.queryByRole('option', { name: 'Kitchens' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: 'Networking' }))
    fireEvent.click(box('Position'))
    expect(screen.queryByRole('option', { name: 'Cook' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: 'Manager' }))

    pick('Group', 'Mass Care')
    expect(box('Activity')).toHaveValue('')
    expect(box('Position')).toHaveValue('')
  })

  // Scenario 180 in docs/test-scenarios.md.
  it('sends a situation report from the grid and from its dialog', async () => {
    api.post.mockResolvedValue({ data: { to: ['leads@example.org'] } })
    wrap(<SitRepsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Send report of 2026-12-01' }))
    expect(await screen.findByText('Sent the 2026-12-01 report to leads@example.org.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit report of 2026-12-01' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send', hidden: true }))
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2))
    expect(api.post).toHaveBeenLastCalledWith('/disaster-responses/7/sitreps/8/email')
  })

  // Scenario 207 in docs/test-scenarios.md.
  it('shows the equipment tiles above the situation reports', async () => {
    wrap(<SitRepsPage />)
    expect(await screen.findByRole('list', { name: 'Equipment now' })).toHaveTextContent('4in stockLaptops2 issuedBelow 5')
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
