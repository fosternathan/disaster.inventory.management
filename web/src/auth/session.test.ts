import { afterEach, describe, expect, it } from 'vitest'
import { clearSessionToken, getSessionToken, setSessionToken } from './session'

describe('session token storage', () => {
  afterEach(() => clearSessionToken())

  it('keeps the token for this tab only when Remember me is not ticked', () => {
    setSessionToken('lo_tab')

    expect(sessionStorage.getItem('dims.session')).toBe('lo_tab')
    expect(localStorage.getItem('dims.session')).toBeNull()
    expect(getSessionToken()).toBe('lo_tab')
  })

  it('keeps the token across browser restarts when Remember me is ticked', () => {
    setSessionToken('lo_remembered', true)

    expect(localStorage.getItem('dims.session')).toBe('lo_remembered')
    expect(sessionStorage.getItem('dims.session')).toBeNull()
    expect(getSessionToken()).toBe('lo_remembered')
  })

  it('replaces the token in either place and clears both on sign-out', () => {
    setSessionToken('lo_first', true)
    setSessionToken('lo_second')

    expect(localStorage.getItem('dims.session')).toBeNull()
    expect(getSessionToken()).toBe('lo_second')

    clearSessionToken()
    expect(getSessionToken()).toBeNull()
  })
})
