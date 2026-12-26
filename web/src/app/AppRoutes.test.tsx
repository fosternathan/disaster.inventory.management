import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ role: 'DrUser' as string }))

vi.mock('./useMyScreens', () => ({ useCanSeeScreen: () => () => true }))
vi.mock('../features/notifications/NotificationsBell', () => ({ NotificationsBell: () => null }))
vi.mock('../offline/OfflineStatus', () => ({ OfflineStatus: () => null }))
vi.mock('./BrandMark', () => ({ BrandMark: () => null }))
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { displayName: 'Pat', role: mocks.role },
    isAdmin: mocks.role === 'Admin',
    canEdit: mocks.role === 'Admin' || mocks.role === 'FullAccess',
    canEditEquipment: mocks.role !== 'Viewer',
    setRole: vi.fn(),
  }),
}))
vi.mock('../features/equipment/InventoryPage', () => ({ InventoryPage: () => <div>Inventory screen</div> }))
vi.mock('../features/equipment/LocationsPage', () => ({ LocationsPage: () => <div>Locations screen</div> }))
vi.mock('../features/equipment/VendorsPage', () => ({ VendorsPage: () => <div>Vendors screen</div> }))
vi.mock('../features/equipment/CountsPage', () => ({ CountsPage: () => <div>Counts screen</div> }))
vi.mock('../features/shipping/ShippingPage', () => ({ ShippingPage: () => <div>Shipping screen</div> }))
vi.mock('../features/reports/ReportsPage', () => ({ ReportsPage: () => <div>Reports screen</div> }))
vi.mock('../features/outside/OutsidePlacesPage', () => ({ OutsidePlacesPage: () => <div>Returns screen</div> }))
vi.mock('../features/issue/IssueReturnPage', () => ({ IssueReturnPage: () => <div>Issue screen</div> }))
vi.mock('../features/home/HomePage', () => ({ HomePage: () => <div>Home screen</div> }))
vi.mock('../features/settings/testData.api', () => ({ useTestDataActions: () => ({ data: undefined }) }))
vi.mock('../features/disaster-responses/CurrentDrContext', () => ({
  CurrentDrProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useCurrentDr: () => null,
}))
vi.mock('./GridRefreshIndicator', () => ({ GridRefreshIndicator: () => null }))
vi.mock('./useIsMobile', () => ({ useIsMobile: () => false }))

import { AppRoutes } from './AppRoutes'

function renderAt(path: string) {
  return render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>
    </FluentProvider>,
  )
}

describe('AppRoutes for a scoped user', () => {
  afterEach(() => cleanup())

  it('shows only the equipment navigation entries', () => {
    mocks.role = 'DrUser'
    renderAt('/')
    expect(screen.getByText('Home screen')).toBeInTheDocument()
    for (const link of ['Inventory', 'Shipping and Receiving', 'Issue and Return', 'Counts', 'Locations', 'Vendors']) {
      expect(screen.getByRole('link', { name: link })).toBeInTheDocument()
    }
    for (const hidden of ['Outside Places', 'Staff', 'Disaster Responses', 'Settings', 'Users and Roles', 'Logs']) {
      expect(screen.queryByRole('link', { name: hidden })).not.toBeInTheDocument()
    }
  })

  it('gives Logistics Fulfillment staff the same equipment screens and nothing more', () => {
    mocks.role = 'Logistics'
    renderAt('/')
    for (const link of ['Inventory', 'Shipping and Receiving', 'Counts']) expect(screen.getByRole('link', { name: link })).toBeInTheDocument()
    for (const hidden of ['Staff', 'Disaster Responses', 'Settings', 'Users and Roles', 'Logs']) {
      expect(screen.queryByRole('link', { name: hidden })).not.toBeInTheDocument()
    }
  })

  // Scenario 121
  it('gives Logistics Fulfillment staff outside places, which a DR user does not get', () => {
    mocks.role = 'Logistics'
    renderAt('/vendor-returns')
    expect(screen.getByText('Returns screen')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Outside Places' })).toBeInTheDocument()
    cleanup()
    mocks.role = 'DrUser'
    renderAt('/')
    expect(screen.queryByRole('link', { name: 'Outside Places' })).not.toBeInTheDocument()
  })

  it.each(['/vendor-returns', '/staff', '/settings', '/disaster-responses', '/users', '/logs'])('sends %s back to the home screen', (path) => {
    mocks.role = 'DrUser'
    renderAt(path)
    expect(screen.getByText('Home screen')).toBeInTheDocument()
  })

  it.each([['/inventory', 'Inventory screen'], ['/locations', 'Locations screen'], ['/vendors', 'Vendors screen'], ['/counts', 'Counts screen'], ['/shipping-receiving', 'Shipping screen'], ['/issue-return', 'Issue screen']])(
    'opens the built equipment screen %s', (path, text) => {
      mocks.role = 'DrUser'
      renderAt(path)
      expect(screen.getByText(text)).toBeInTheDocument()
    })
})

describe('AppRoutes for an administrator', () => {
  afterEach(() => cleanup())

  it('offers the Logs and Disaster Responses screens under Administration', () => {
    mocks.role = 'Admin'
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Logs' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Disaster Responses' })).toBeInTheDocument()
  })

  it('opens each built screen', () => {
    mocks.role = 'Admin'
    renderAt('/vendors')
    expect(screen.getByText('Vendors screen')).toBeInTheDocument()
    cleanup()
    renderAt('/vendor-returns')
    expect(screen.getByText('Returns screen')).toBeInTheDocument()
    cleanup()
    renderAt('/reports')
    expect(screen.getByText('Reports screen')).toBeInTheDocument()
  })
})
