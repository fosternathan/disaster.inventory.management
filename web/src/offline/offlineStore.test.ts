import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShipmentDetail } from '../api/types'
import { dismissQueued, enqueueReceive, findSnapshotByTracking, getQueue, getSnapshot, saveSnapshot, syncQueue } from './offlineStore'

const detail = (status: ShipmentDetail['shipment']['status'] = 'InTransit'): ShipmentDetail => ({
  shipment: { id: 1, status, caseCount: 2, receivedCaseCount: 0 } as ShipmentDetail['shipment'],
  cases: [
    { id: 11, caseItemNumber: 'C1', trackingNumber: 'TRK-1', isReceived: false, receivingNote: '', items: [{ id: 1, itemId: 101, itemNumber: 'A', isReceived: false }, { id: 2, itemId: 102, itemNumber: 'B', isReceived: false }] },
    { id: 12, caseItemNumber: 'C2', trackingNumber: 'TRK-2', isReceived: false, receivingNote: '', items: [] },
  ] as unknown as ShipmentDetail['cases'],
})
const entry = { drId: 7, shipmentId: 1, caseId: 11, caseNumber: 'C1', receivedItemIds: [101], note: '' }
const http = (status?: number) => Object.assign(new Error('x'), status ? { response: { status } } : {})

beforeEach(() => localStorage.clear())

describe('shipment snapshots', () => {
  it('keeps shipments on their way and finds a case by tracking number, ignoring case and other DRs', () => {
    saveSnapshot(7, detail())
    expect(getSnapshot(7, 1)?.shipment.id).toBe(1)
    expect(findSnapshotByTracking(7, 'trk-2')).toEqual({ shipmentId: 1, shipmentCaseId: 12, isReceived: false })
    expect(findSnapshotByTracking(8, 'TRK-2')).toBeNull()
    expect(findSnapshotByTracking(7, 'nope')).toBeNull()
  })
  it('drops a shipment once it is finished or not yet shipped', () => {
    saveSnapshot(7, detail())
    saveSnapshot(7, detail('Received'))
    expect(getSnapshot(7, 1)).toBeNull()
    saveSnapshot(7, detail('Draft'))
    expect(getSnapshot(7, 1)).toBeNull()
  })
  it('keeps no more than 100 shipments', () => {
    for (let i = 1; i <= 105; i++) saveSnapshot(7, { ...detail(), shipment: { ...detail().shipment, id: i } })
    expect(getSnapshot(7, 1)).toBeNull()
    expect(getSnapshot(7, 105)).not.toBeNull()
  })
})

describe('receive queue', () => {
  it('marks the case received in the saved copy, with the arrived items and an automatic note', () => {
    saveSnapshot(7, detail())
    enqueueReceive(entry)
    const saved = getSnapshot(7, 1)!
    expect(saved.cases[0]).toMatchObject({ isReceived: true, receivingNote: '1 of 2 items arrived.' })
    expect(saved.cases[0].items.map((i) => i.isReceived)).toEqual([true, false])
    expect(saved.shipment.status).toBe('PartlyReceived')
    expect(findSnapshotByTracking(7, 'TRK-1')?.isReceived).toBe(true)
  })
  it('replaces an unsent receipt for the same case instead of queueing two', () => {
    enqueueReceive(entry)
    enqueueReceive({ ...entry, receivedItemIds: [101, 102] })
    expect(getQueue()).toHaveLength(1)
    expect(getQueue()[0]).toMatchObject({ receivedItemIds: [101, 102] })
  })
  it('sends oldest first and removes what was sent', async () => {
    enqueueReceive(entry)
    enqueueReceive({ ...entry, caseId: 12, caseNumber: 'C2' })
    const send = vi.fn().mockResolvedValue(undefined)
    const result = await syncQueue(send, String)
    expect(send.mock.calls.map((c) => c[0].caseId)).toEqual([11, 12])
    expect(result).toEqual({ sent: 2, conflicts: 0, remaining: 0 })
    expect(getQueue()).toEqual([])
  })
  it('stops and keeps the rest when the network is still down, or the server is failing, or the sign-in expired', async () => {
    for (const error of [http(), http(503), http(401)]) {
      localStorage.clear()
      enqueueReceive(entry)
      enqueueReceive({ ...entry, caseId: 12 })
      const send = vi.fn().mockRejectedValue(error)
      const result = await syncQueue(send, String)
      expect(send).toHaveBeenCalledTimes(1)
      expect(result).toEqual({ sent: 0, conflicts: 0, remaining: 2 })
    }
  })
  it('keeps a refused receipt as a conflict with the reason and carries on with the next one', async () => {
    enqueueReceive(entry)
    enqueueReceive({ ...entry, caseId: 12, caseNumber: 'C2' })
    const send = vi.fn().mockRejectedValueOnce(http(409)).mockResolvedValueOnce(undefined)
    const result = await syncQueue(send, () => 'The case is not on this shipment.')
    expect(result).toEqual({ sent: 1, conflicts: 1, remaining: 0 })
    expect(getQueue()).toMatchObject([{ caseId: 11, status: 'conflict', error: 'The case is not on this shipment.' }])
    dismissQueued(getQueue()[0].id)
    expect(getQueue()).toEqual([])
  })
  it('does not send twice at the same time', async () => {
    enqueueReceive(entry)
    let release!: () => void
    const send = vi.fn(() => new Promise<void>((r) => { release = r }))
    const first = syncQueue(send, String)
    const second = await syncQueue(send, String)
    expect(second.sent).toBe(0)
    release()
    await first
    expect(send).toHaveBeenCalledTimes(1)
  })
})
