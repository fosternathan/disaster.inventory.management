import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  canSwitchRole: false,
  signOut: vi.fn(),
}))

vi.mock('./useMyScreens', () => ({ useCanSeeScreen: () => () => true }))
vi.mock('../features/notifications/NotificationsBell', () => ({ NotificationsBell: () => null }))
vi.mock('../offline/OfflineStatus', () => ({ OfflineStatus: () => null }))
vi.mock('./BrandMark', () => ({ BrandMark: () => null }))
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { displayName: 'Pat Example', email: 'pat@example.org', role: 'FullAccess' },
    isAdmin: false,
    canEdit: true,
    isEntra: false,
    setRole: vi.fn(),
    canSwitchRole: mocks.canSwitchRole,
    signOut: mocks.signOut,
  }),
}))
vi.mock('../features/home/HomePage', () => ({ HomePage: () => <div>Staff home</div> }))
vi.mock('../features/settings/testData.api', () => ({ useTestDataActions: () => ({ data: undefined }) }))
vi.mock('./GridRefreshIndicator', () => ({ GridRefreshIndicator: () => null }))
vi.mock('./useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../features/disaster-responses/CurrentDrContext', () => ({
  CurrentDrProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useCurrentDr: () => null,
}))

import { AppRoutes } from './AppRoutes'

function renderHome() {
  return render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </FluentProvider>,
  )
}

afterEach(() => {
  cleanup()
  mocks.canSwitchRole = false
  mocks.signOut.mockReset()
})

describe('top bar account menu', () => {
  it('shows an avatar in the top bar, and no sign-out button', () => {
    renderHome()

    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account menu for Pat Example' })).toBeInTheDocument()
  })

  it('shows the user details, theme, reset and sign-out in the menu, and signs out from there', async () => {
    const user = userEvent.setup()
    renderHome()

    await user.click(screen.getByRole('button', { name: 'Account menu for Pat Example' }))
    const menu = screen.getByRole('menu')

    expect(within(menu).getByText('Pat Example')).toBeInTheDocument()
    expect(within(menu).getByText('pat@example.org')).toBeInTheDocument()
    expect(within(menu).getByText(/Full Access · Email sign-in/)).toBeInTheDocument()
    expect(within(menu).getByRole('menuitemradio', { name: 'Dark' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Reset settings' })).toBeInTheDocument()

    await user.click(within(menu).getByRole('menuitem', { name: 'Sign out' }))
    expect(mocks.signOut).toHaveBeenCalledTimes(1)
  })

  it('offers the test role switch only where the signed-in user is allowed to test roles', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(screen.getByRole('button', { name: 'Account menu for Pat Example' }))
    expect(screen.queryByText('Test as role')).not.toBeInTheDocument()
  })

  it('shows the test role switch to an admin who can test roles', async () => {
    mocks.canSwitchRole = true
    const user = userEvent.setup()
    renderHome()

    await user.click(screen.getByRole('button', { name: 'Account menu for Pat Example' }))

    expect(screen.getByText('Test as role')).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'Viewer' })).toBeInTheDocument()
  })
})
