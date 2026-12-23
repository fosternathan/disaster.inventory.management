import { describe, expect, it } from 'vitest'
import { trackingCandidates } from './trackingCandidates'

describe('trackingCandidates', () => {
  it('returns the scan as read first, then with spaces and dashes removed', () => {
    expect(trackingCandidates(' 7946 0000-0022 ')).toEqual(['7946 0000-0022', '794600000022'])
  })
  it('finds the USPS number inside a label that starts with 420 and the ZIP', () => {
    expect(trackingCandidates('420303099400111899223397658235')).toContain('9400111899223397658235')
    expect(trackingCandidates('420303090209400111899223397658235')).toContain('9400111899223397658235')
  })
  it('offers the trailing numbers of a long FedEx label', () => {
    const list = trackingCandidates('9622001900008794600000022123456789')
    expect(list[0]).toHaveLength(34)
    expect(list).toContain(list[0].slice(-12))
    expect(list).toContain(list[0].slice(-15))
  })
  it('drops a GS1 symbology prefix', () => {
    expect(trackingCandidates(']C11Z999AA10123456784')).toContain('1Z999AA10123456784')
  })
  it('returns nothing for a blank scan', () => {
    expect(trackingCandidates('   ')).toEqual([])
  })
})
