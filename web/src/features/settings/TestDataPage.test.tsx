import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { state } = vi.hoisted(() => ({ state: { isAdmin: true } }))

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: state.isAdmin }) }))
vi.mock('./testData.api', () => ({
  useTestDataActions: () => ({
    data: [{ key: 'test', name: 'Reset to test data', description: 'Loads sample data.', requiresCount: false }],
  }),
  useResetTestData: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null }),
}))

import { TestDataPage } from './TestDataPage'

const renderPage = () =>
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter><TestDataPage /></MemoryRouter>
    </FluentProvider>,
  )

afterEach(() => {
  cleanup()
  state.isAdmin = true
})

describe('TestDataPage', () => {
  it('shows the reset actions to admins', () => {
    renderPage()
    expect(screen.getByText('Loads sample data.')).toBeInTheDocument()
  })

  it('shows an admin-required warning instead of the actions to everyone else', () => {
    state.isAdmin = false
    renderPage()

    expect(screen.getByText('Admin access required')).toBeInTheDocument()
    expect(screen.queryByText('Loads sample data.')).not.toBeInTheDocument()
  })
})
