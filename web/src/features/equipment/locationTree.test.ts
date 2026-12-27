import { describe, expect, it } from 'vitest'
import type { Location } from '../../api/types'
import { locationTree } from './locationTree'

const at = (id: number, name: string, disasterResponseId: number | null, parentLocationId: number | null = null) =>
  ({ id, name, disasterResponseId, drNumber: disasterResponseId ? `46${disasterResponseId}-22` : null, parentLocationId, itemCount: 1, code: name }) as unknown as Location

// Scenario 177 in docs/test-scenarios.md.
describe('locationTree', () => {
  it('groups by Disaster Response, then places on no DR, nesting each inside its parent', () => {
    const tree = locationTree([at(1, 'Warehouse', null), at(2, 'Headquarters', 6), at(3, 'Closet', 6, 2), at(4, 'Chapter', null)])

    expect(tree.map((g) => g.name)).toEqual(['DR 466-22', 'Not on a DR'])
    expect(tree[0].children!.map((l) => l.name)).toEqual(['Headquarters'])
    expect(tree[0].children![0].children!.map((l) => l.name)).toEqual(['Closet'])
    expect(tree[1].children!.map((l) => l.name)).toEqual(['Warehouse', 'Chapter'])
  })
})
