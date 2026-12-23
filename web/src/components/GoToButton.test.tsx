import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GoToButton } from './GoToButton'

afterEach(cleanup)

describe('GoToButton', () => {
  it('is a button named by its label that calls onClick', async () => {
    const onClick = vi.fn()
    render(<FluentProvider theme={webLightTheme}><GoToButton label="Go to contract 42-1" onClick={onClick} /></FluentProvider>)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Go to contract 42-1' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('is icon-only, so every row\'s button looks the same and the label is the tooltip / accessible name', () => {
    render(<FluentProvider theme={webLightTheme}><GoToButton label="Go to hotel" onClick={vi.fn()} /></FluentProvider>)
    expect(screen.getByRole('button', { name: 'Go to hotel' })).toHaveTextContent('')
  })
})
