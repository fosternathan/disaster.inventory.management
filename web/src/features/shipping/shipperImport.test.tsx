import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn(), create: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { role: 'Logistics' } }) }))
vi.mock('../equipment/equipment.api', () => ({
  useLocations: () => ({ data: [{ id: 1, code: 'HQ', name: 'Headquarters', isLogisticsCenter: false, dateClosed: null }, { id: 2, code: 'LFC', name: 'Warehouse', isLogisticsCenter: true, dateClosed: null }] }),
  useItemTypes: () => ({ data: [{ id: 5, name: 'CASE-BOX', description: 'Box', isActive: true }] }),
}))
vi.mock('./shipping.api', () => ({ useCreateShipment: () => ({ mutate: api.create, isPending: false, isError: false }) }))

import { ImportDialog } from './ImportDialog'
import { readShipperFile } from './shipperFile'

describe('Shipper file', () => {
  afterEach(cleanup)

  it('reads columns by name, with quoted cells', () => {
    expect(readShipperFile('\uFEFFDescription,Case Number\r\n"BOX, ""LARGE""",B-1\r\n\r\n')).toEqual([{ caseNumber: 'B-1', trackingNumber: '', itemNumber: '', serialNumber: '', description: 'BOX, "LARGE"' }])
    expect(() => readShipperFile('Item,Serial\n1,2')).toThrow(/CaseNumber/)
  })

  it('asks what an unknown line is, then creates the shipment', async () => {
    const cases = [{ itemNumber: 'B-1', itemTypeId: 5, items: [{ itemNumber: 'LT-1', itemTypeId: 6 }] }]
    api.post.mockResolvedValueOnce({ data: { cases: [], unmapped: ['SHIPPING BOX'], skipped: 0, problems: [] } })
      .mockResolvedValue({ data: { cases, unmapped: [], skipped: 1, problems: [] } })
    api.put.mockResolvedValue({ data: {} })
    const { container } = render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><ImportDialog drId={7} onClose={vi.fn()} onCreated={vi.fn()} /></FluentProvider></QueryClientProvider>)
    const file = new File(['CaseNumber,Description\nB-1,SHIPPING BOX'], 'load.csv', { type: 'text/csv' })

    fireEvent.change((container.ownerDocument.querySelector('input[type="file"]'))!, { target: { files: [file] } })
    fireEvent.click(await screen.findByRole('combobox', { name: 'What is "SHIPPING BOX"?' }))
    fireEvent.click(await screen.findByRole('option', { name: /^CASE-BOX/ }))
    expect(await screen.findByText('B-1: LT-1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('combobox', { name: /Arriving at/ }))
    fireEvent.click(await screen.findByRole('option', { name: /Headquarters/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Create shipment', hidden: true }))

    await waitFor(() => expect(api.create.mock.calls[0][0]).toEqual({ fromLocationId: 2, toLocationId: 1, expectedCases: cases, importFileName: 'load.csv' }))
    expect(api.put).toHaveBeenCalledWith('/disaster-responses/7/shipper-import/mappings', { description: 'SHIPPING BOX', itemTypeId: 5 })
  })
})
