import { describe, expect, it } from 'vitest'
import { inOrder, moved, nextOrder } from './order'

const value = (id: number, name: string, sortOrder: number) => ({ id, name, sortOrder, isActive: true })

// Scenario 297 in docs/test-scenarios/lookups.md.
describe('lookup order', () => {
  it('goes by sort order, then by name', () => {
    expect(inOrder([value(1, 'b', 20), value(2, 'C', 10), value(3, 'a', 10)]).map((v) => v.id)).toEqual([3, 2, 1])
  })
  it('moves a value either way and ignores a place outside the list', () => {
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moved(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
    expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
    expect(moved(['a', 'b'], 1, 2)).toEqual(['a', 'b'])
  })
  it('puts a new value at the end', () => {
    expect(nextOrder([value(1, 'a', 560)])).toBe(570)
    expect(nextOrder([])).toBe(10)
  })
})
