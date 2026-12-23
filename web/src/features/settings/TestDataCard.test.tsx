import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { state } = vi.hoisted(() => ({
  state: {
    actions: undefined as undefined | { key: string; name: string; description: string; requiresCount: boolean }[],
    mutate: vi.fn(),
  },
}))

vi.mock('./testData.api', () => ({
  useTestDataActions: () => ({ data: state.actions }),
  useResetTestData: () => ({ mutate: state.mutate, reset: vi.fn(), isPending: false, isError: false, error: null }),
}))

import { TestDataCard } from './TestDataCard'

const ACTIONS = [
  { key: 'test', name: 'Reset to test data', description: 'Loads the full sample data set.', requiresCount: false },
  { key: 'training', name: 'Reset to training data', description: 'Creates empty training DRs.', requiresCount: true },
]

const renderCard = () => {
  const user = userEvent.setup()
  render(<FluentProvider theme={webLightTheme}><TestDataCard /></FluentProvider>)
  return user
}

afterEach(() => {
  cleanup()
  state.actions = undefined
  state.mutate.mockReset()
})

describe('TestDataCard', () => {
  it('renders nothing when the API does not offer the actions (not local/Test, or not admin)', () => {
    renderCard()
    expect(screen.queryByText('Test and Training Data')).not.toBeInTheDocument()
  })

  it('shows each action with its description', () => {
    state.actions = ACTIONS
    renderCard()

    expect(screen.getByText('Loads the full sample data set.')).toBeInTheDocument()
    expect(screen.getByText('Creates empty training DRs.')).toBeInTheDocument()
  })

  it('confirms before resetting to test data', async () => {
    state.actions = ACTIONS
    const user = renderCard()

    await user.click(screen.getByRole('button', { name: 'Reset to test data…' }))
    expect(state.mutate).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Delete all data and reset' }, { timeout: 15000 }))

    expect(state.mutate).toHaveBeenCalledWith({ key: 'test', count: undefined }, expect.anything())
  })

  it('sends the chosen number of disaster responses for training data', async () => {
    state.actions = ACTIONS
    const user = renderCard()

    await user.click(screen.getByRole('button', { name: 'Reset to training data…' }))
    await user.click(await screen.findByRole('button', { name: 'Delete all data and reset' }, { timeout: 15000 }))

    expect(state.mutate).toHaveBeenCalledWith({ key: 'training', count: 5 }, expect.anything())
  })

  it('does nothing when the confirmation is cancelled', async () => {
    state.actions = ACTIONS
    const user = renderCard()

    await user.click(screen.getByRole('button', { name: 'Reset to test data…' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }, { timeout: 15000 }))

    expect(state.mutate).not.toHaveBeenCalled()
  })
})
