import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  roles: [] as unknown[],
}))

vi.mock('./roles.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./roles.api')>()),
  useRoles: () => ({ data: mocks.roles, isLoading: false, isError: false }),
  useRoleScreens: () => ({
    data: [
      { key: 'contracts', name: 'Contracts' },
      { key: 'settings', name: 'Settings' },
    ],
    isLoading: false,
    isError: false,
  }),
  useCreateRole: () => ({ mutate: mocks.create, isPending: false }),
  useUpdateRole: () => ({ mutate: mocks.update, isPending: false }),
  useDeleteRole: () => ({ mutate: mocks.remove, isPending: false }),
}))

import { RolesManager } from './RolesManager'

const ADMIN = {
  id: 1, name: 'Admin', description: 'Everything', isBuiltIn: true, isProtected: true, peopleCount: 1,
  access: { contracts: 'View,Add,Edit,Delete', settings: 'View,Add,Edit,Delete' },
}
const VIEWER = {
  id: 3, name: 'Viewer', description: 'Look only', isBuiltIn: true, isProtected: false, peopleCount: 0,
  access: { contracts: 'View', settings: 'None' },
}
const AUDITOR = {
  id: 5, name: 'Auditor', description: 'Checks', isBuiltIn: false, isProtected: false, peopleCount: 2,
  access: { contracts: 'View', settings: 'None' },
}

const renderManager = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FluentProvider theme={webLightTheme}>
        <RolesManager />
      </FluentProvider>
    </QueryClientProvider>,
  )

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.roles = []
})

describe('RolesManager', () => {
  it('lists every role with its type and how many people hold it', () => {
    mocks.roles = [ADMIN, VIEWER, AUDITOR]
    renderManager()

    expect(screen.getByText('Protected')).toBeInTheDocument()
    expect(screen.getByText('Built-in')).toBeInTheDocument()
    expect(screen.getByText('Added')).toBeInTheDocument()
    expect(screen.getByText('Checks')).toBeInTheDocument()
  })

  it('never offers to delete the Administrator role', () => {
    mocks.roles = [ADMIN, VIEWER]
    renderManager()

    expect(screen.getByRole('button', { name: 'Delete Admin' })).toBeDisabled()
  })

  it('will not delete a role that people still hold', () => {
    mocks.roles = [VIEWER, AUDITOR]
    renderManager()

    expect(screen.getByRole('button', { name: 'Delete Auditor' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete Viewer' })).toBeEnabled()
  })

  it('shows the Administrator role read-only: it can be looked at but not saved', async () => {
    const user = userEvent.setup()
    mocks.roles = [ADMIN]
    renderManager()

    await user.click(screen.getByRole('button', { name: 'View Admin' }))
    const dialog = await screen.findByRole('dialog', { hidden: true })

    expect(within(dialog).getByText('Admin (protected)')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Save', hidden: true })).not.toBeInTheDocument()
  })

  it('adds a role with its name, description and access for each screen', async () => {
    const user = userEvent.setup()
    mocks.roles = [ADMIN]
    renderManager()

    await user.click(screen.getByRole('button', { name: 'Add Role' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Records Officer')
    await user.type(within(dialog).getByRole('textbox', { name: /Description/ }), 'Keeps records')
    await user.click(within(dialog).getByRole('button', { name: 'Add Role' }))

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Records Officer',
        description: 'Keeps records',
        access: { contracts: 'None', settings: 'None' },
      }),
      expect.anything(),
    )
  })

  it('does not let a built-in role be renamed', async () => {
    const user = userEvent.setup()
    mocks.roles = [VIEWER]
    renderManager()

    await user.click(screen.getByRole('button', { name: 'Edit Viewer' }))
    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).getByRole('textbox', { name: /Name/ })).toBeDisabled()
  })

  it('offers the warehouse switch to no role but Logistics', async () => {
    const user = userEvent.setup()
    mocks.roles = [VIEWER]
    renderManager()

    await user.click(screen.getByRole('button', { name: 'Edit Viewer' }))

    expect(within(await screen.findByRole('dialog')).queryByRole('switch', { name: /Warehouse/ })).not.toBeInTheDocument()
  })

  // Scenario 216
  it('starts a new role from the built-in role it works like', async () => {
    const user = userEvent.setup()
    mocks.roles = [ADMIN, VIEWER, { ...VIEWER, id: 4, name: 'FullAccess', access: { contracts: 'View,Add,Edit,Delete', settings: 'None' } }]
    renderManager()

    await user.click(screen.getByRole('button', { name: 'Add Role' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Site Lead')
    expect(within(dialog).getByRole('checkbox', { name: 'Edit on Contracts' })).not.toBeChecked()
    await user.click(within(dialog).getByRole('combobox', { name: 'Works like' }))
    expect(screen.queryByRole('option', { name: 'Administrator' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'Full Access' }))
    expect(within(dialog).getByRole('checkbox', { name: 'Edit on Contracts' })).toBeChecked()
    await user.click(within(dialog).getByRole('switch', { name: 'DR only' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add Role' }))

    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Site Lead', worksLike: 'FullAccess', drOnly: true }), expect.anything())
  })

  // Scenario 214
  it('makes a role DR only, warning when people hold it', async () => {
    const user = userEvent.setup()
    mocks.roles = [{ ...VIEWER, peopleCount: 3, drOnly: false }]
    renderManager()
    expect(screen.getByText('Every DR')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit Viewer' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(/3 people have this role now/)).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('switch', { name: 'DR only' }))
    expect(within(dialog).getByText(/3 people have this role now/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(mocks.update).toHaveBeenCalledWith({ id: 3, dto: expect.objectContaining({ drOnly: true }) }, expect.anything())
  })

  it.each([['DrUser', true], ['Logistics', false]])('does not offer to change DR only for %s', async (name, shown) => {
    const user = userEvent.setup()
    mocks.roles = [{ ...VIEWER, name, drOnly: shown }]
    renderManager()
    await user.click(screen.getByRole('button', { name: `Edit ${name}` }))
    const toggle = within(await screen.findByRole('dialog')).queryByRole('switch', { name: 'DR only' })
    if (shown) {
      expect(toggle).toBeChecked()
      expect(toggle).toBeDisabled()
    } else expect(toggle).not.toBeInTheDocument()
  })

  it('switches warehouse details off for the Logistics role', async () => {
    const user = userEvent.setup()
    mocks.roles = [{ ...VIEWER, id: 6, name: 'Logistics', warehouseAccess: true }]
    renderManager()

    await user.click(screen.getByRole('button', { name: 'Edit Logistics' }))
    const dialog = await screen.findByRole('dialog')
    const toggle = within(dialog).getByRole('switch', { name: /Warehouse details/ })
    expect(toggle).toBeChecked()
    await user.click(toggle)
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(mocks.update).toHaveBeenCalledWith({ id: 6, dto: expect.objectContaining({ warehouseAccess: false }) }, expect.anything())
  })

  // Scenario 192 in docs/test-scenarios.md.
  it('ticks View along with Add, and unticking View removes everything', async () => {
    const user = userEvent.setup()
    mocks.roles = [VIEWER]
    renderManager()

    await user.click(screen.getByRole('button', { name: 'Edit Viewer' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Add on Settings' }))
    expect(within(dialog).getByRole('checkbox', { name: 'View on Settings' })).toBeChecked()
    await user.click(within(dialog).getByRole('checkbox', { name: 'View on Contracts' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(mocks.update).toHaveBeenCalledWith({ id: 3, dto: expect.objectContaining({ access: { contracts: 'None', settings: 'View,Add' } }) }, expect.anything())
  })
})
