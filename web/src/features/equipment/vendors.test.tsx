import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vendor } from '../../api/types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), role: 'Logistics', drOnly: false, all: false, hidden: [] as string[] }))
vi.mock('../../api/client', () => ({ apiClient: { get: mocks.get, put: mocks.put, post: mocks.post } }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ canEditEquipment: mocks.role !== 'Viewer', user: { role: mocks.role, drOnly: mocks.drOnly } }) }))
vi.mock('../../app/useMyScreens', () => ({ useCanSeeScreen: () => (path: string) => !mocks.hidden.includes(path) }))
vi.mock('../../app/PreferencesContext', () => ({ usePreferences: () => ({ get: () => undefined, set: vi.fn(), remove: vi.fn() }) }))
vi.mock('../disaster-responses/CurrentDrContext', () => {
  const drs = [{ id: 7, drNumber: '466-22', name: 'Tornado' }, { id: 8, drNumber: '512-26', name: 'Wildfire' }]
  return { useCurrentDr: () => ({ current: drs[0], options: drs, allSelected: mocks.all, canViewAll: true }) }
})

import { VendorsPage } from './VendorsPage'

const vendor = (over: Partial<Vendor>): Vendor => ({ id: 1, disasterResponseId: null, drNumber: null, isInternal: true, code: 'MSFT', companyName: 'Microsoft', addressLine1: '', city: 'Redmond', state: 'WA', zipCode: '', contactName: 'Pat', phone: '', email: '', isActive: true, canShipTo: true, ...over })
const internal = vendor({})
const tornado = vendor({ id: 2, disasterResponseId: 7, drNumber: '466-22', isInternal: false, code: 'SHR', companyName: 'Radio Rentals', canShipTo: false, isActive: false })
const wildfire = vendor({ id: 3, disasterResponseId: 8, drNumber: '512-26', isInternal: false, code: 'SGR', companyName: 'Generators', canShipTo: false })
const sent = { vendorId: 1, id: 9, itemNumber: 'OUT-0001', description: 'Laptop', drNumber: '466-22' }
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter><VendorsPage /></MemoryRouter></FluentProvider></QueryClientProvider>)

// Scenarios 157, 175 and 250 to 253 in docs/test-scenarios.md.
describe('Vendors', () => {
  beforeEach(() => {
    Object.assign(mocks, { role: 'Logistics', drOnly: false, all: false, hidden: [] })
    mocks.get.mockReset().mockImplementation(async (url: string) => ({
      data: url === '/vendors' ? [internal, tornado, wildfire] : url.endsWith('/vendors') ? [internal, tornado] : url === '/vendor-returns' ? [sent]
        : [{ id: url.includes('/8/') ? 80 : 70, name: url.includes('/8/') ? 'Wildfire HQ' : 'Tornado HQ', disasterResponseId: url.includes('/8/') ? 8 : 7, isLogisticsCenter: false, dateClosed: null }],
    }))
    for (const call of [mocks.put, mocks.post]) call.mockReset().mockResolvedValue({ data: {} })
  })
  afterEach(cleanup)

  it('marks each vendor internal or external', async () => {
    wrap()
    const row = async (name: string) => within((await screen.findByText(name)).closest('[role="row"], tr') as HTMLElement)
    expect((await row('Microsoft')).getByText('Internal')).toBeInTheDocument()
    expect((await row('Microsoft')).getByText('All DRs')).toBeInTheDocument()
    expect((await row('Radio Rentals')).getByText('External')).toBeInTheDocument()
    expect((await row('Radio Rentals')).getByText('466-22')).toBeInTheDocument()
    expect((await row('Radio Rentals')).getByText('Inactive')).toBeInTheDocument()
    expect(screen.queryByText('Generators')).not.toBeInTheDocument()
    expect(mocks.get).toHaveBeenCalledWith('/disaster-responses/7/vendors')
  })

  it('lists every DR in the All DRs view and asks which DR a new external vendor is for', async () => {
    mocks.all = true
    const user = userEvent.setup()
    wrap()
    expect(await screen.findByText('Generators')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'New vendor' }))
    await user.click(screen.getByRole('combobox', { name: /Disaster Response/ }))
    await user.click(await screen.findByRole('option', { name: '512-26 Wildfire' }))
    await user.type(screen.getByRole('textbox', { name: /^Code/ }), 'AB')
    await user.type(screen.getByRole('textbox', { name: /Company name/ }), 'Acme')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/disaster-responses/8/vendors', expect.objectContaining({ code: 'AB', companyName: 'Acme', isInternal: false, canShipTo: false })))
  })

  it('lets the center make a vendor internal and one equipment can be sent to', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(await screen.findByRole('button', { name: 'Edit Radio Rentals' }))
    await user.click(screen.getByRole('radio', { name: /Internal/ }))
    await user.click(screen.getByRole('checkbox', { name: /can be sent here/ }))
    await user.type(screen.getByRole('textbox', { name: /^Phone/ }), '555-0142')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(mocks.put).toHaveBeenCalledWith('/disaster-responses/7/vendors/2', expect.objectContaining({ isInternal: true, canShipTo: true, phone: '555-0142' })))
  })

  it('lets a DR user add and change only external vendors, and shows nothing about what was sent', async () => {
    Object.assign(mocks, { role: 'DrUser', drOnly: true })
    const user = userEvent.setup()
    wrap()
    expect(await screen.findByRole('button', { name: 'Edit Radio Rentals' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit Microsoft' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Equipment sent to/ })).not.toBeInTheDocument()
    expect(mocks.get).not.toHaveBeenCalledWith('/vendor-returns')
    await user.click(screen.getByRole('button', { name: 'New vendor' }))
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByText('This vendor is external: only DR 466-22 sees it.')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /^Code/ }), 'AB')
    await user.type(screen.getByRole('textbox', { name: /Company name/ }), 'Acme')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalled())
    expect(mocks.post.mock.calls[0][1]).not.toHaveProperty('isInternal')
    expect(mocks.post.mock.calls[0][1]).not.toHaveProperty('canShipTo')
  })

  it('shows a viewer the list and no buttons', async () => {
    mocks.role = 'Viewer'
    wrap()
    expect(await screen.findByText('Microsoft')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /New vendor|Edit / })).not.toBeInTheDocument()
  })

  it('brings an item back from a vendor to a location on the DR', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(await screen.findByRole('button', { name: 'Equipment sent to Microsoft' }))
    await user.click(screen.getByRole('button', { name: 'Add OUT-0001 back' }))
    await user.click(screen.getByRole('combobox', { name: /Location/ }))
    await user.click(await screen.findByRole('option', { name: 'Tornado HQ' }))
    await user.click(screen.getByRole('button', { name: 'Add it back' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/vendor-returns/1/return-to-dr', { itemIds: [9], disasterResponseId: 7, locationId: 70 }))
  })

  it('leaves out what was sent when the role has that screen closed', async () => {
    mocks.hidden = ['/vendor-returns']
    wrap()
    expect(await screen.findByText('Microsoft')).toBeInTheDocument()
    expect(mocks.get).not.toHaveBeenCalledWith('/vendor-returns')
  })
})
