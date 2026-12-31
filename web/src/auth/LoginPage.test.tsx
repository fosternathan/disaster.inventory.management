import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ post: vi.fn() }))

vi.mock('../api/client', () => ({ apiClient: { post: mocks.post } }))

import { LoginPage } from './LoginPage'

const renderLogin = (props: Partial<Parameters<typeof LoginPage>[0]> = {}) => {
  const onSessionStarted = vi.fn()
  const onMicrosoftSignIn = vi.fn()
  render(
    <FluentProvider theme={webLightTheme}>
      <LoginPage onSessionStarted={onSessionStarted} onMicrosoftSignIn={onMicrosoftSignIn} {...props} />
    </FluentProvider>,
  )
  return { onSessionStarted, onMicrosoftSignIn }
}

afterEach(() => {
  cleanup()
  mocks.post.mockReset()
  localStorage.clear()
})

describe('LoginPage', () => {
  it('disables Microsoft sign-in when Entra ID is not configured for this build', () => {
    renderLogin()

    expect(screen.getByRole('button', { name: 'Sign in with Microsoft' })).toBeDisabled()
    expect(screen.getByText(/Microsoft sign-in is not set up/)).toBeInTheDocument()
  })

  it('emails a code, then signs in with it and hands back the session token', async () => {
    const user = userEvent.setup()
    mocks.post
      .mockResolvedValueOnce({ status: 202, data: {} })
      .mockResolvedValueOnce({ status: 200, data: { token: 'lo_session' } })
    const { onSessionStarted } = renderLogin()

    await user.type(screen.getByRole('textbox', { name: /Email address/ }), ' viewer@example.org ')
    await user.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect(mocks.post).toHaveBeenCalledWith('/auth/email/code', { email: 'viewer@example.org' })

    await user.type(await screen.findByRole('textbox', { name: /Six-digit code/ }), '123456')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(mocks.post).toHaveBeenLastCalledWith('/auth/email/sign-in', { email: 'viewer@example.org', code: '123456' })
    expect(onSessionStarted).toHaveBeenCalledWith('lo_session')
  })

  const signIn = async (user: ReturnType<typeof userEvent.setup>) => {
    mocks.post
      .mockResolvedValueOnce({ status: 202, data: {} })
      .mockResolvedValueOnce({ status: 200, data: { token: 'lo_session' } })
    await user.click(screen.getByRole('button', { name: 'Email me a code' }))
    await user.type(await screen.findByRole('textbox', { name: /Six-digit code/ }), '123456')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
  }
  const box = () => screen.getByRole('checkbox', { name: 'Remember my email address on this computer' })

  it('remembers the address once signed in, and fills it in next time without signing in', async () => {
    const user = userEvent.setup()
    renderLogin()
    expect(box()).not.toBeChecked()
    await user.type(screen.getByRole('textbox', { name: /Email address/ }), ' viewer@example.org ')
    await user.click(box())
    expect(localStorage.getItem('dims.email')).toBeNull()
    await signIn(user)
    expect(localStorage.getItem('dims.email')).toBe('viewer@example.org')

    cleanup()
    const { onSessionStarted } = renderLogin()
    expect(screen.getByRole('textbox', { name: /Email address/ })).toHaveValue('viewer@example.org')
    expect(box()).toBeChecked()
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeEnabled()
    expect(onSessionStarted).not.toHaveBeenCalled()
  })

  it('keeps nothing when it is not ticked', async () => {
    const user = userEvent.setup()
    renderLogin()
    await user.type(screen.getByRole('textbox', { name: /Email address/ }), 'viewer@example.org')
    await signIn(user)
    expect(localStorage.getItem('dims.email')).toBeNull()
  })

  it('forgets the address at once when it is unticked', async () => {
    localStorage.setItem('dims.email', 'viewer@example.org')
    const user = userEvent.setup()
    renderLogin()
    await user.click(box())
    expect(localStorage.getItem('dims.email')).toBeNull()
  })

  it('remembers the next person instead when they sign in with their own address', async () => {
    localStorage.setItem('dims.email', 'viewer@example.org')
    const user = userEvent.setup()
    renderLogin()
    const email = screen.getByRole('textbox', { name: /Email address/ })
    await user.clear(email)
    await user.type(email, 'fullaccess@example.org')
    await signIn(user)
    expect(localStorage.getItem('dims.email')).toBe('fullaccess@example.org')
  })

  it('shows the API message when the code is wrong', async () => {
    const user = userEvent.setup()
    mocks.post
      .mockResolvedValueOnce({ status: 202, data: {} })
      .mockRejectedValueOnce(Object.assign(new Error('bad'), { isAxiosError: true, response: { status: 400, data: 'The code is incorrect or has expired. Request a new code and try again.' } }))
    const { onSessionStarted } = renderLogin()

    await user.type(screen.getByRole('textbox', { name: /Email address/ }), 'viewer@example.org')
    await user.click(screen.getByRole('button', { name: 'Email me a code' }))
    await user.type(await screen.findByRole('textbox', { name: /Six-digit code/ }), '000000')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('The code is incorrect or has expired. Request a new code and try again.')).toBeInTheDocument()
    expect(onSessionStarted).not.toHaveBeenCalled()
  })

  it('shows why the user was sent here', () => {
    renderLogin({ message: 'Your session has ended. Sign in again.' })

    expect(screen.getByText('Your session has ended. Sign in again.')).toBeInTheDocument()
  })
})
