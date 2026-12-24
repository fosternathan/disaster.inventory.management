import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, Option, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dropdown } from './Dropdown'

afterEach(cleanup)

const show = (onOptionSelect = vi.fn()) => {
  render(
    <FluentProvider theme={webLightTheme}>
      <Dropdown aria-label="Place" onOptionSelect={(_, d) => onOptionSelect(d.optionValue)}>
        <Option value="1">North Shelter</Option>
        <Option value="2">Headquarters</Option>
        <Option value="3">Shelter Two</Option>
      </Dropdown>
    </FluentProvider>,
  )
  return onOptionSelect
}

describe('Dropdown', () => {
  it.each(['{Enter}', '{Tab}'])('picks the typed match on %s, preferring one that starts with it', async (key) => {
    const user = userEvent.setup()
    const picked = show()
    await user.type(screen.getByRole('combobox', { name: 'Place' }), `shel${key}`)

    expect(picked.mock.calls).toEqual([['3']])
  })

  it('picks nothing when nothing matches', async () => {
    const user = userEvent.setup()
    const picked = show()
    await user.type(screen.getByRole('combobox', { name: 'Place' }), 'zzz{Enter}')

    expect(picked).not.toHaveBeenCalledWith('1')
    expect(picked).not.toHaveBeenCalledWith('2')
  })
})
