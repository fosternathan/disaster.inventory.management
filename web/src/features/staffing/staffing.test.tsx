import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() }))
const auth = vi.hoisted(() => ({ canEditEquipment: true, isAdmin: true }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))

import { localToday, SitRepsPage } from './SitRepsPage'
import { HotelsPage, StaffPage, VehiclesPage } from './StaffingPages'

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
  'sitreps/8': { sections: [{ title: 'What happened since the last report', lines: ['Opened the shelter.', 'Then the kitchen.'] }, { title: 'Current staff', lines: ['On the DR on 12/01/2026: 6', '- Mass Care: 6'] }] },
}
const wrap = (page: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter>{page}</MemoryRouter></FluentProvider></QueryClientProvider>)

describe('Staffing screens', () => {
  beforeEach(() => {
    auth.canEditEquipment = true
    api.get.mockReset().mockImplementation((url: string) => Promise.resolve({ data: url.includes('/figures?date=') ? [{ title: 'Inventory on the way', lines: ['Coming to the DR: 1 case, 2 items'] }, { title: 'Current staff', lines: [`On the DR on ${url.split('=')[1]}: 9`] }, { title: 'Equipment on 12/02/2026', lines: ['- Laptops: 3'] }] : url.endsWith('/pdf') ? new Blob(['%PDF']) : data[url.replace('/disaster-responses/7/', '')], headers: { 'content-disposition': 'attachment; filename=sitrep-466-22-20261201.pdf' } }))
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

  // Scenarios 222, 223 and 225 in docs/test-scenarios.md.
  it('offers the Lodging Management hotels and saves the one picked, or one of this DR', async () => {
    data['hotels/lodging'] = { enabled: true, hotels: [{ lodgingHotelId: 51, name: 'Lakeside Lodge', city: 'Benton' }], problem: null }
    wrap(<StaffPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Alex Rivera' }))
    const box = () => screen.getByRole('combobox', { name: 'Hotel' })
    expect(box()).toHaveValue('Comfort Inn')
    fireEvent.click(box())
    fireEvent.click(await screen.findByRole('option', { name: 'Lakeside Lodge, Benton (from Lodging)' }))
    expect(box()).toHaveValue('Lakeside Lodge, Benton (from Lodging)')
    fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true }))
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith('/disaster-responses/7/roster/1', expect.objectContaining({ hotelId: null, lodgingHotelId: 51 })))

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Alex Rivera' }))
    fireEvent.click(box())
    fireEvent.click(screen.getByRole('option', { name: 'Lakeside Lodge, Benton (from Lodging)' }))
    fireEvent.click(box())
    fireEvent.click(screen.getByRole('option', { name: 'Comfort Inn' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true }))
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith('/disaster-responses/7/roster/1', expect.objectContaining({ hotelId: 4, lodgingHotelId: null })))
  })

  it('says why Lodging hotels are missing and still offers its own', async () => {
    data['hotels/lodging'] = { enabled: true, hotels: [], problem: 'Disaster Lodging Management could not be reached.' }
    wrap(<StaffPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'New person' }))
    expect(await screen.findByText('Disaster Lodging Management could not be reached.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('combobox', { name: 'Hotel' }))
    expect(screen.getByRole('option', { name: 'Comfort Inn' })).toBeInTheDocument()
  })

  // Scenario 227 in docs/test-scenarios.md.
  it('takes adding and changing hotels away when the API says only an Admin may', async () => {
    data['hotels/rules'] = { canAddAndChange: false, reason: 'Only an Admin can add or change one here.' }
    wrap(<HotelsPage />)
    expect(await screen.findByText('Only an Admin can add or change one here.')).toBeInTheDocument()
    expect(await screen.findByText('Comfort Inn')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New hotel' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit Comfort Inn' })).not.toBeInTheDocument()
    cleanup()
    data['hotels/rules'] = { canAddAndChange: true, reason: null }
    wrap(<HotelsPage />)
    expect(await screen.findByRole('button', { name: 'Edit Comfort Inn' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New hotel' })).toBeInTheDocument()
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

  // Scenario 280 in docs/test-scenarios.md.
  it('writes a report in parts, showing the staff that will be added for its date', async () => {
    wrap(<SitRepsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'New report' }))
    // Above the list and in the form.
    await waitFor(() => expect(screen.getAllByText(`On the DR on ${localToday()}: 9`)).toHaveLength(2))
    const type = (name: RegExp, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    type(/^What happened since the last report/, 'Two shelters open.')
    type(/^What is being planned/, 'A kitchen.')
    type(/^Problems and concerns/, 'Power.')
    type(/^Staff notes/, 'Tired.')
    type(/^Staffing needs/, 'A manager.')
    type(/^Anticipated inventory needs/, 'Ten phones.')
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2026-12-02' } })
    expect(await screen.findByText('On the DR on 2026-12-02: 9')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/disaster-responses/7/sitreps', {
      reportDate: '2026-12-02', summary: 'Two shelters open.', planned: 'A kitchen.', problems: 'Power.', staffNotes: 'Tired.', staffingNeeds: 'A manager.', inventoryNeeds: 'Ten phones.',
    }))
  })

  // Scenario 282 in docs/test-scenarios.md.
  it('leaves the filed staff and equipment alone unless asked to replace them', async () => {
    wrap(<SitRepsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit report of 2026-12-01' }))
    expect(api.get.mock.calls.some(([url]) => String(url).endsWith('figures?date=2026-12-01'))).toBe(false)
    fireEvent.click(screen.getByRole('checkbox', { name: /Replace the staff and equipment/ }))
    expect(await screen.findByText('On the DR on 2026-12-01: 9')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/disaster-responses/7/sitreps/8', expect.objectContaining({ refreshFigures: true })))
  })

  // Scenarios 283 and 284 in docs/test-scenarios.md.
  it('opens a previous report to read, print, send and edit', async () => {
    api.post.mockResolvedValue({ data: { to: ['leads@example.org'] } })
    const url = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: url, revokeObjectURL: vi.fn() }))
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download) })
    wrap(<SitRepsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Open report of 2026-12-01' }))
    expect(await screen.findByText(/Opened the shelter\.\s+Then the kitchen\./)).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Current staff' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Print' }))
    await waitFor(() => expect(names).toEqual(['sitrep-466-22-20261201.pdf']))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Sent the 2026-12-01 report to leads@example.org.')).toBeInTheDocument()
    expect(api.post).toHaveBeenCalledWith('/disaster-responses/7/sitreps/8/email')
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(await screen.findByRole('textbox', { name: /^What happened/ })).toHaveValue('Opened.')
  })

  it('lets someone who cannot edit open and print a report, and nothing more', async () => {
    auth.canEditEquipment = false
    wrap(<SitRepsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Open report of 2026-12-01' }))
    expect(await screen.findByRole('button', { name: 'Print' })).toBeInTheDocument()
    for (const name of ['Send', 'Edit']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    cleanup()
    wrap(<SitRepsPage />)
    await screen.findByRole('button', { name: 'Open report of 2026-12-01' })
    for (const name of [/^Send/, /^Edit/, /^Delete/, /^New/]) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
  })

  // Scenario 288 in docs/test-scenarios.md.
  it('shows what is on the way and who is here above the list, in sections that close and open', async () => {
    wrap(<SitRepsPage />)
    expect(await screen.findByText('Coming to the DR: 1 case, 2 items')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Inventory on the way', 'Current staff', 'Equipment'])
    const header = screen.getByRole('button', { name: 'Inventory on the way' })
    fireEvent.click(header)
    await waitFor(() => expect(header).toHaveAttribute('aria-expanded', 'false'))
    expect(screen.getByRole('button', { name: 'Current staff' })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'true')
  })

  it('keeps what was typed when a part of the form is closed and opened', async () => {
    wrap(<SitRepsPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'New report' }))
    fireEvent.change(screen.getByRole('textbox', { name: /^What is being planned/ }), { target: { value: 'A kitchen.' } })
    const header = screen.getByRole('button', { name: 'What is being planned' })
    fireEvent.click(header)
    await waitFor(() => expect(header).toHaveAttribute('aria-expanded', 'false'))
    fireEvent.click(header)
    expect(await screen.findByRole('textbox', { name: /^What is being planned/ })).toHaveValue('A kitchen.')
  })

  it('dates a new report by the clock on the device', () => {
    expect(localToday(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31')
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
