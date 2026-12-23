import { beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/client', () => ({ apiClient: { get } }))
vi.unmock('./shipping.api')

import { findByTracking } from './shipping.api'
import { saveSnapshot } from '../../offline/offlineStore'
import type { ShipmentDetail } from '../../api/types'

const notFound = () => Object.assign(new Error('404'), { response: { status: 404 } })
const ref = { shipmentId: 1, shipmentCaseId: 11, isReceived: false }

beforeEach(() => { localStorage.clear(); get.mockReset() })

describe('findByTracking', () => {
  it('returns the case the API finds', async () => {
    get.mockResolvedValue({ data: ref })
    expect(await findByTracking(7, '794600000022')).toEqual(ref)
    expect(get).toHaveBeenCalledWith('/disaster-responses/7/shipments/by-tracking', { params: { number: '794600000022' } })
  })
  it('tries the tracking number inside a longer label scan', async () => {
    get.mockImplementation(async (_url: string, o: { params: { number: string } }) => {
      if (o.params.number === '9400111899223397658235') return { data: ref }
      throw notFound()
    })
    expect(await findByTracking(7, '420303099400111899223397658235')).toEqual(ref)
  })
  it('returns null when nothing matches', async () => {
    get.mockRejectedValue(notFound())
    expect(await findByTracking(7, 'nope')).toBeNull()
  })
  it('searches the shipments saved on the device when there is no network', async () => {
    get.mockRejectedValue(new Error('Network Error'))
    saveSnapshot(7, {
      shipment: { id: 1, status: 'InTransit' },
      cases: [{ id: 11, trackingNumber: 'TRK-9', isReceived: false, items: [] }],
    } as unknown as ShipmentDetail)
    expect(await findByTracking(7, 'trk-9')).toEqual(ref)
    expect(await findByTracking(7, 'other')).toBeNull()
  })
  it('passes a server error on', async () => {
    get.mockRejectedValue(Object.assign(new Error('boom'), { response: { status: 500 } }))
    await expect(findByTracking(7, 'x')).rejects.toThrow('boom')
  })
})
