import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, Dialog, DialogBody, DialogContent, DialogSurface, Dropdown, FluentProvider, Option, Tab, TabList, webLightTheme } from '@fluentui/react-components'
import { useState, type ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

afterEach(() => cleanup())

function Page({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <FluentProvider theme={webLightTheme}>
      <Button onClick={() => setOpen(true)}>Open</Button>
      {children}
      {open && <Dialog open><DialogSurface><DialogBody><DialogContent><Button>Save</Button></DialogContent></DialogBody></DialogSurface></Dialog>}
    </FluentProvider>
  )
}

describe('the test setup, for dialogs', () => {
  // With either of these on the page, Fluent hides the open dialog in jsdom. Every screen with a grid has a drop-down.
  it.each([
    ['tabs', <TabList><Tab value="a">A</Tab></TabList>],
    ['a drop-down', <Dropdown><Option>x</Option></Dropdown>],
  ])('leaves an open dialog findable by role, however late a test looks, on a page with %s', async (_, content) => {
    const user = userEvent.setup()
    render(<Page>{content}</Page>)
    await user.click(screen.getByRole('button', { name: 'Open' }))

    // Longer than the quarter of a second Fluent waits before hiding things.
    await new Promise((resolve) => setTimeout(resolve, 400))

    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('still lets a dialog under another one be hidden, and anything that is not a dialog', () => {
    render(<><div role="dialog" data-testid="under" /><div role="dialog" data-testid="top" /><div data-testid="other" /></>)
    for (const id of ['under', 'top', 'other']) screen.getByTestId(id).setAttribute('aria-hidden', 'true')

    expect(screen.getByTestId('under')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByTestId('other')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByTestId('top')).not.toHaveAttribute('aria-hidden')
  })
})
