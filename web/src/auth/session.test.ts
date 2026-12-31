import { afterEach, describe, expect, it } from 'vitest'
import { clearSessionToken, getSessionToken, setSessionToken } from './session'

describe('session token storage', () => {
  afterEach(() => clearSessionToken())

  it('keeps the token for this tab only', () => {
    setSessionToken('lo_tab')

    expect(sessionStorage.getItem('dims.session')).toBe('lo_tab')
    expect(localStorage.getItem('dims.session')).toBeNull()
    expect(getSessionToken()).toBe('lo_tab')
  })

  it('drops a token an earlier version kept across browser restarts, without using it', () => {
    localStorage.setItem('dims.session', 'lo_kept')

    expect(getSessionToken()).toBeNull()
    expect(localStorage.getItem('dims.session')).toBeNull()
  })

  it('replaces the token and clears it on sign-out', () => {
    setSessionToken('lo_first')
    setSessionToken('lo_second')
    expect(getSessionToken()).toBe('lo_second')

    clearSessionToken()
    expect(getSessionToken()).toBeNull()
  })
})
