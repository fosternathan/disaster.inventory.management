import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: api }))

import { replaceTerms, setCustomization } from '../../app/brandingStore'
import { PageHeader } from '../../components/PageHeader'
import { CustomizeCard } from './CustomizeCard'

const wrap = (node: React.ReactNode, path = '/') =>
  render(<QueryClientProvider client={new QueryClient()}><FluentProvider theme={webLightTheme}><MemoryRouter initialEntries={[path]}>{node}</MemoryRouter></FluentProvider></QueryClientProvider>)

// Scenarios 196 and 197 in docs/test-scenarios.md.
describe('Customizing', () => {
  afterEach(() => {
    cleanup()
    setCustomization({})
  })

  it('replaces whole words and plurals, keeping the case they started with', () => {
    const terms = [{ from: 'Disaster Response', to: 'Incident' }, { from: 'DR', to: 'Incident' }]
    expect(replaceTerms('Disaster Responses', terms)).toBe('Incidents')
    expect(replaceTerms('All DRs', terms)).toBe('All Incidents')
    expect(replaceTerms('Address', terms)).toBe('Address')
    expect(replaceTerms('a disaster response', terms)).toBe('a incident')
  })

  it('gives a page the name of its menu entry, or its title in the new words', () => {
    setCustomization({ menu: { '/inventory': 'Gear' }, terms: [{ from: 'Case', to: 'Kit' }] })
    wrap(<><PageHeader title="Inventory" /></>, '/inventory')
    wrap(<PageHeader title="Case Contents" />, '/other')
    expect(screen.getByText('Gear')).toBeInTheDocument()
    expect(screen.getByText('Kit Contents')).toBeInTheDocument()
  })

  it('saves the name, a menu name and a word', async () => {
    api.get.mockResolvedValue({ data: { logoDataUrl: null, appName: '', shortName: '', color: '', menu: {}, terms: [] } })
    api.put.mockImplementation((_: string, body: object) => Promise.resolve({ data: { logoDataUrl: null, ...body } }))
    wrap(<CustomizeCard />)

    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'County Gear' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Inventory' }), { target: { value: 'Gear' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a word' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Instead of' }), { target: { value: 'Case' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Say' }), { target: { value: 'Kit' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save names and colour' }))

    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    expect(api.put).toHaveBeenCalledWith('/branding/customization', { appName: 'County Gear', shortName: '', color: '', menu: { '/inventory': 'Gear' }, terms: [{ from: 'Case', to: 'Kit' }] })
    expect(document.title).toBe('County Gear')
  })
})
