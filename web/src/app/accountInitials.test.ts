import { describe, expect, it } from 'vitest'
import { avatarInitials } from './accountInitials'

describe('avatarInitials', () => {
  it('uses the first and last initial of the display name', () => {
    expect(avatarInitials('Nathan Foster', 'nathan.foster@bluegrassdevgroup.com')).toBe('NF')
    expect(avatarInitials('Mary Ann Smith')).toBe('MS')
  })

  it('uses one letter for a single-word name', () => {
    expect(avatarInitials('Pat')).toBe('P')
  })

  it('falls back to the first letter of the email when there is no name', () => {
    expect(avatarInitials('', 'viewer@example.org')).toBe('V')
    expect(avatarInitials(null, 'dr.user@example.org')).toBe('D')
  })

  it('shows a placeholder when there is nothing to use', () => {
    expect(avatarInitials('', '')).toBe('?')
  })
})
