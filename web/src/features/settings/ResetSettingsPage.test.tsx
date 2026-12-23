import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  saved: {} as Record<string, string>,
  remove: vi.fn(async () => {}),
  resetAll: vi.fn(async () => {}),
  setPreference: vi.fn(),
}))

vi.mock('../../app/PreferencesContext', () => ({
  usePreferenceList: () => mocks.saved,
  usePreferences: () => ({ remove: mocks.remove, resetAll: mocks.resetAll, get: () => undefined, set: () => {} }),
}))
vi.mock('../../app/ThemeModeContext', () => ({
  THEME_STORAGE_KEY: 'lodging-theme-preference',
  useThemeMode: () => ({ setPreference: mocks.setPreference }),
}))

import { ResetSettingsPage, savedSettingName } from './ResetSettingsPage'

const renderPage = () =>
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter>
        <ResetSettingsPage />
      </MemoryRouter>
    </FluentProvider>,
  )

afterEach(() => {
  cleanup()
  mocks.saved = {}
  vi.clearAllMocks()
})

describe('ResetSettingsPage', () => {
  it('lists each saved setting under a friendly name', () => {
    mocks.saved = { theme: '"dark"', navOpen: 'false', 'grid:lookups': '{"sort":[]}' }
    renderPage()

    expect(screen.getByText('3 saved settings')).toBeInTheDocument()
    expect(screen.getByText('Theme')).toBeInTheDocument()
    expect(screen.getByText('Navigation menu (open or collapsed)')).toBeInTheDocument()
    expect(screen.getByText('Grid layout: lookups')).toBeInTheDocument()
  })

  it('says so when nothing is saved, and disables Reset all', () => {
    renderPage()

    expect(screen.getByText('Nothing is saved. Everything is at its default.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset all' })).toBeDisabled()
  })

  it('resets just the one setting', async () => {
    const user = userEvent.setup()
    mocks.saved = { 'grid:lookups': '{"sort":[]}', navOpen: 'false' }
    renderPage()

    const row = screen.getByText('Grid layout: lookups').closest('tr') as HTMLElement
    await user.click(within(row).getByRole('button', { name: 'Reset Grid layout: lookups' }))

    expect(mocks.remove).toHaveBeenCalledWith('grid:lookups')
    expect(mocks.remove).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Grid layout: lookups was reset/)).toBeInTheDocument()
  })

  it('resets the theme on its own and returns it to the system default', async () => {
    const user = userEvent.setup()
    mocks.saved = { theme: '"dark"' }
    renderPage()

    const row = screen.getByText('Theme').closest('tr') as HTMLElement
    await user.click(within(row).getByRole('button', { name: 'Reset Theme' }))

    expect(mocks.remove).toHaveBeenCalledWith('theme')
    expect(mocks.setPreference).toHaveBeenCalledWith('system')
  })

  it('asks before resetting everything, then resets all', async () => {
    const user = userEvent.setup()
    mocks.saved = { theme: '"dark"', navOpen: 'false' }
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Reset all' }))
    expect(screen.getByText('Reset all saved settings?')).toBeInTheDocument()
    expect(mocks.resetAll).not.toHaveBeenCalled()

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset all' }))
    expect(mocks.resetAll).toHaveBeenCalledTimes(1)
  })

  it('names saved keys for the list', () => {
    expect(savedSettingName('theme')).toBe('Theme')
    expect(savedSettingName('grid:security-logs')).toBe('Grid layout: security-logs')
    expect(savedSettingName('something-else')).toBe('something-else')
  })
})
