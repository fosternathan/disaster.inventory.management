import { afterEach, describe, expect, it } from 'vitest'
import { renameStoredKeys } from './storageRename'

afterEach(() => localStorage.clear())

describe('renameStoredKeys', () => {
  it('keeps unsent offline work and choices under the new names', () => {
    localStorage.setItem('tims.offline.queue.v1', '[{"caseId":1}]')
    localStorage.setItem('tims.offline.issue.v1.7', '{}')
    localStorage.setItem('tims-theme-preference', 'dark')
    localStorage.setItem('other', 'x')

    renameStoredKeys(localStorage)

    expect(localStorage.getItem('dims.offline.queue.v1')).toBe('[{"caseId":1}]')
    expect(localStorage.getItem('dims.offline.issue.v1.7')).toBe('{}')
    expect(localStorage.getItem('dims-theme-preference')).toBe('dark')
    expect(localStorage.getItem('tims.offline.queue.v1')).toBeNull()
    expect(localStorage.getItem('other')).toBe('x')
  })

  it('does not overwrite something already saved under the new name', () => {
    localStorage.setItem('tims.currentDr', '1')
    localStorage.setItem('dims.currentDr', '2')
    renameStoredKeys(localStorage)
    expect(localStorage.getItem('dims.currentDr')).toBe('2')
  })
})
