import { describe, expect, it } from 'vitest'
import { formatDisasterResponse, DISASTER_RESPONSE_STATUS_LABELS } from '../api/labels'

describe('shared DIMS behavior', () => {
  it('formats disaster response identifiers and names consistently', () => {
    expect(formatDisasterResponse({ drNumber: '466-22', name: 'North Coast' })).toBe('466-22 North Coast')
  })

  it('provides readable labels for disaster response statuses', () => {
    expect(DISASTER_RESPONSE_STATUS_LABELS.Open).toBe('Open')
    expect(DISASTER_RESPONSE_STATUS_LABELS.Closed).toBe('Closed')
  })
})
