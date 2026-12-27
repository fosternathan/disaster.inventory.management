import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => ({ current: { id: 7, drNumber: '466-22' }, options: [] }) }))
vi.mock('../equipment/equipment.api', () => ({ useLocations: () => ({ data: [{ id: 1, name: 'Headquarters', disasterResponseId: 7, isLogisticsCenter: false, dateClosed: null }] }) }))

import { OutsidePlacesPage } from './OutsidePlacesPage'

const place = { id: 3, code: 'MSFT', name: 'Microsoft', addressLine1: '', city: 'Redmond', state: 'WA', zipCode: '', disasterResponseIds: [] as number[], items: [{ id: 9, itemNumber: 'OUT-0001', description: 'Laptop', drNumber: '466-22' }] }
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FluentProvider theme={webLightTheme}><MemoryRouter><OutsidePlacesPage /></MemoryRouter></FluentProvider></QueryClientProvider>)

describe('Outside places', () => {
  beforeEach(() => {
    api.get.mockReset().mockResolvedValue({ data: [place] })
    for (const call of [api.put, api.post, api.delete]) call.mockReset().mockResolvedValue({ data: {} })
  })
  afterEach(cleanup)

  it('lists a place on the DR', async () => {
    wrap()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Listed on DR 466-22' }))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/outside-places/3/disaster-responses/7'))
  })

  it('adds a new place', async () => {
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'New outside place' }))
    fireEvent.change(screen.getByRole('textbox', { name: /^Code/ }), { target: { value: 'CH' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Name/ }), { target: { value: 'Chapter' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add place', hidden: true }))
    await waitFor(() => expect(api.post.mock.calls[0][1]).toMatchObject({ code: 'CH', name: 'Chapter' }))
  })

  // Scenario 175 in docs/test-scenarios.md.
  it('edits who to reach at a place', async () => {
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Microsoft' }))
    fireEvent.change(screen.getByRole('textbox', { name: /^Contact name/ }), { target: { value: 'Pat' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Phone/ }), { target: { value: '555-0142' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Email/ }), { target: { value: 'p@example.org' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true }))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/outside-places/3', expect.objectContaining({ contactName: 'Pat', phone: '555-0142', email: 'p@example.org' })))
  })

  it('brings an item back to a location on the DR', async () => {
    wrap()
    fireEvent.click(await screen.findByRole('button', { name: 'Add OUT-0001 back to the DR' }))
    fireEvent.click(screen.getByRole('combobox', { name: /Location/ }))
    fireEvent.click(await screen.findByRole('option', { name: 'Headquarters' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add it back', hidden: true }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/outside-places/3/return-to-dr', { itemIds: [9], disasterResponseId: 7, locationId: 1 }))
  })
})
