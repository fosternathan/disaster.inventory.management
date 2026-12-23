import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ isAdmin: true }))

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: mocks.isAdmin, user: { displayName: 'x', role: mocks.isAdmin ? 'Admin' : 'Viewer' } }) }))
vi.mock('../audit-logs/AuditLogsPage', () => ({ AuditLogsPage: () => <p>audit log grid</p> }))
vi.mock('./SecurityLogsPage', () => ({ SecurityLogsPage: () => <p>security log grid</p> }))

import { LogsPage } from './LogsPage'

const renderAt = (url: string) =>
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={[url]}>
        <LogsPage />
      </MemoryRouter>
    </FluentProvider>,
  )

afterEach(() => {
  cleanup()
  mocks.isAdmin = true
})

describe('LogsPage', () => {
  it('shows Audit and Security logs to admins', () => {
    renderAt('/logs')

    expect(screen.getByRole('tab', { name: 'Audit Logs' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Security Logs' })).toBeInTheDocument()
    expect(screen.getByText('audit log grid')).toBeInTheDocument()
  })

  it('shows nothing to everyone else, with no tab list', () => {
    mocks.isAdmin = false
    renderAt('/logs')

    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByText('audit log grid')).not.toBeInTheDocument()
    expect(screen.queryByText('security log grid')).not.toBeInTheDocument()
  })

  it('opens the tab named in the address, and switches tabs on click', async () => {
    const user = userEvent.setup()
    renderAt('/logs?tab=security')

    expect(screen.getByText('security log grid')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Audit Logs' }))
    expect(screen.getByText('audit log grid')).toBeInTheDocument()
  })

  it('will not open an admin-only tab for a non-admin, even from a link', () => {
    mocks.isAdmin = false
    renderAt('/logs?tab=audit')

    expect(screen.queryByText('audit log grid')).not.toBeInTheDocument()
  })
})
