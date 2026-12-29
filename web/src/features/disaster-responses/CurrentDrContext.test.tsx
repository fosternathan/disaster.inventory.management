import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DisasterResponse } from '../../api/types'

const mocks = vi.hoisted(() => ({ data: undefined as unknown[] | undefined }))
vi.mock('./disasterResponses.api', () => ({ useDisasterResponses: () => ({ data: mocks.data }) }))

import { CurrentDrProvider, useCurrentDr, type CurrentDr } from './CurrentDrContext'

const dr = (id: number, status: 'Open' | 'Closed'): DisasterResponse =>
  ({ id, drNumber: `${id}00-26`, name: `DR ${id}`, status }) as DisasterResponse

let latest: CurrentDr | null = null
function Probe() {
  latest = useCurrentDr()
  return <p>{latest?.current ? latest.current.name : 'none'}</p>
}
const renderProvider = () => render(<CurrentDrProvider><Probe /></CurrentDrProvider>)

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  latest = null
})

describe('All DRs', () => {
  it('is the default for a role that can see every DR, and choosing a DR leaves it', () => {
    mocks.data = [dr(1, 'Open'), dr(2, 'Open')]
    render(<CurrentDrProvider canViewAll><Probe /></CurrentDrProvider>)
    expect(latest!.allSelected).toBe(true)
    act(() => latest!.select(2))
    expect(latest!.allSelected).toBe(false)
    act(() => latest!.selectAll())
    expect(latest!.allSelected).toBe(true)
  })

  it('is never on for a role that cannot see every DR', () => {
    mocks.data = [dr(1, 'Open')]
    renderProvider()
    expect(latest!.allSelected).toBe(false)
    expect(latest!.canViewAll).toBe(false)
  })
})

describe('CurrentDrProvider', () => {
  // Scenario 212: an Admin acting as a DR user is held to one DR, the last one chosen.
  it('offers only the current one when held to it', () => {
    localStorage.setItem('dims.currentDr', '2')
    mocks.data = [dr(1, 'Open'), dr(2, 'Open')]
    render(<CurrentDrProvider onlyCurrent><Probe /></CurrentDrProvider>)
    expect(latest!.options.map((d) => d.id)).toEqual([2])
    expect(screen.getByText('DR 2')).toBeInTheDocument()
  })

  it('defaults to the first open Disaster Response, not a closed one', () => {
    mocks.data = [dr(1, 'Closed'), dr(2, 'Open'), dr(3, 'Open')]
    renderProvider()
    expect(screen.getByText('DR 2')).toBeInTheDocument()
  })

  it('falls back to the first one when every Disaster Response is closed', () => {
    mocks.data = [dr(1, 'Closed'), dr(2, 'Closed')]
    renderProvider()
    expect(screen.getByText('DR 1')).toBeInTheDocument()
  })

  it('has no current Disaster Response for a user who is assigned to none', () => {
    mocks.data = []
    renderProvider()
    expect(screen.getByText('none')).toBeInTheDocument()
    mocks.data = undefined
  })

  it('remembers the chosen Disaster Response on this device', () => {
    mocks.data = [dr(1, 'Open'), dr(2, 'Open')]
    const first = renderProvider()
    act(() => latest!.select(2))
    expect(screen.getByText('DR 2')).toBeInTheDocument()
    first.unmount()

    renderProvider()
    expect(screen.getByText('DR 2')).toBeInTheDocument()
  })

  it('ignores a remembered Disaster Response the user can no longer reach', () => {
    localStorage.setItem('dims.currentDr', '99')
    mocks.data = [dr(1, 'Open')]
    renderProvider()
    expect(screen.getByText('DR 1')).toBeInTheDocument()
  })
})
