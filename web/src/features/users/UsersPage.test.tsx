import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isAdmin: true,
  entra: false,
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  users: [
    { id: 1, email: 'nathan.foster@bluegrassdevgroup.com', displayName: 'Nathan', role: 'Admin', isActive: true, lastSignInUtc: null, modifiedAtUtc: '2026-11-22T00:00:00Z', signInMethod: 'Either' },
    { id: 2, email: 'viewer@example.org', displayName: 'Vic Viewer', role: 'Viewer', isActive: true, lastSignInUtc: '2026-11-20T10:00:00Z', modifiedAtUtc: '2026-11-22T00:00:00Z', signInMethod: 'Either' },
  ],
}))

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ isAdmin: mocks.isAdmin, user: { displayName: 'Nathan', email: 'nathan.foster@bluegrassdevgroup.com', role: 'Admin' } }),
}))
vi.mock('../../auth/msal', () => ({
  get entraEnabled() {
    return mocks.entra
  },
}))
vi.mock('./users.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./users.api')>()),
  useUsers: () => ({ data: mocks.users, isLoading: false, isError: false }),
  useCreateUser: () => ({ mutate: mocks.create, isPending: false }),
  useUpdateUser: () => ({ mutate: mocks.update, isPending: false }),
  useDeleteUser: () => ({ mutate: mocks.remove, isPending: false }),
}))

import { UsersPage } from './UsersPage'

const renderPage = () =>
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>
    </FluentProvider>,
  )

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.isAdmin = true
  mocks.entra = false
})

describe('UsersPage', () => {
  it('lists the users with their role and status', () => {
    renderPage()

    expect(screen.getByText('Vic Viewer')).toBeInTheDocument()
    expect(screen.getByText('viewer@example.org')).toBeInTheDocument()
    expect(screen.getByText('Administrator')).toBeInTheDocument()
  })

  it('will not let the signed-in admin remove their own access', () => {
    renderPage()

    expect(screen.getByRole('button', { name: 'Remove Nathan' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove Vic Viewer' })).toBeEnabled()
  })

  // Scenario 216
  it('gives a person an added role', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Edit Vic Viewer' }))
    await user.click(await screen.findByRole('combobox', { name: /Role/, hidden: true }))
    await user.click(screen.getByRole('option', { name: 'DR Reporter', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Save', hidden: true }))

    expect(JSON.stringify(mocks.update.mock.calls[0][0])).toContain('"role":"DR Reporter"')
  })

  it('shows the admin-only message to anyone else', () => {
    mocks.isAdmin = false
    renderPage()

    expect(screen.getByText('Admin access required')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add User' })).not.toBeInTheDocument()
  })

  it('adds a user with the invitation email ticked by default', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Add User' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })
    expect(await within(dialog).findByRole('checkbox', { name: 'Send an invitation email', hidden: true })).toBeChecked()

    await user.type(within(dialog).getByRole('textbox', { name: /Email/, hidden: true }), 'new.person@example.org')
    await user.type(within(dialog).getByRole('textbox', { name: /Name/, hidden: true }), 'New Person')
    await user.click(within(dialog).getByRole('button', { name: 'Add User', hidden: true }))

    expect(mocks.create).toHaveBeenCalledWith(
      { email: 'new.person@example.org', displayName: 'New Person', role: 'Viewer', isActive: true, sendInvitation: true, signInMethod: 'Email' },
      expect.anything(),
    )
  })

  it('shows how each user signs in', () => {
    renderPage()

    expect(screen.getAllByText('Email code or Microsoft').length).toBeGreaterThan(0)
  })

  it('disables the Microsoft sign-in options where Entra ID is not available', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Add User' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('combobox', { name: /Sign-in method/ }))

    expect(screen.getByRole('option', { name: 'Email code' })).not.toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('option', { name: 'Microsoft (Entra ID)' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('option', { name: 'Email code or Microsoft' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(dialog).getByText(/not available in this environment/)).toBeInTheDocument()
  })

  it('lets an admin choose Microsoft sign-in where Entra ID is available', async () => {
    mocks.entra = true
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Add User' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('textbox', { name: /Email/ }), 'new.person@example.org')
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'New Person')
    await user.click(within(dialog).getByRole('combobox', { name: /Sign-in method/ }))
    await user.click(screen.getByRole('option', { name: 'Microsoft (Entra ID)' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add User' }))

    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ signInMethod: 'Entra' }), expect.anything())
  })

  it('does not offer the invitation option when editing an existing user', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Edit Vic Viewer' }))

    expect(screen.queryByRole('checkbox', { name: 'Send an invitation email' })).not.toBeInTheDocument()
  })
})

vi.mock('./roles.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./roles.api')>()),
  useRoles: () => ({ data: [{ id: 9, name: 'DR Reporter', isBuiltIn: false }], isLoading: false, isError: false }),
  useRoleScreens: () => ({ data: [], isLoading: false, isError: false }),
  useCreateRole: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateRole: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRole: () => ({ mutate: vi.fn(), isPending: false }),
}))
