import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  drs: { isLoading: false, isError: false },
  current: null as unknown,
}))
// The on-site confirmations have their own tests.
// The dashboard has its own test below it.
vi.mock('./Overview', () => ({ Overview: () => null }))
vi.mock('../missing/ConfirmationsNotice', () => ({ ConfirmationsNotice: () => null }))
vi.mock('../disaster-responses/disasterResponses.api', () => ({ useDisasterResponses: () => mocks.drs }))
vi.mock('../disaster-responses/CurrentDrContext', () => ({ useCurrentDr: () => mocks.current }))

import { HomePage } from './HomePage'

const renderPage = () =>
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter><HomePage /></MemoryRouter>
    </FluentProvider>,
  )

afterEach(() => {
  cleanup()
  mocks.drs = { isLoading: false, isError: false }
  mocks.current = null
})

const dr = { id: 1, drNumber: '466-22', name: 'Tornado', status: 'Open', locationAddress: '1 Main', locationCity: 'Mayfield', locationState: 'KY', locationZip: '42066' }

describe('HomePage', () => {
  it('names the Disaster Response the user is working in', () => {
    mocks.current = { options: [dr], current: dr, select: vi.fn() }
    renderPage()
    expect(screen.getByText('466-22 Tornado')).toBeInTheDocument()
    expect(screen.getByText('1 Main, Mayfield, KY, 42066')).toBeInTheDocument()
    expect(screen.queryByText(/Change the Disaster Response/)).not.toBeInTheDocument()
  })

  it('tells a user with several Disaster Responses how to change', () => {
    mocks.current = { options: [dr, { ...dr, id: 2 }], current: dr, select: vi.fn() }
    renderPage()
    expect(screen.getByText(/Change the Disaster Response/)).toBeInTheDocument()
  })

  it('tells an unassigned user to ask an administrator', () => {
    mocks.current = { options: [], current: null, select: vi.fn() }
    renderPage()
    expect(screen.getByText(/not assigned to a Disaster Response/)).toBeInTheDocument()
  })

  it('shows an error when the Disaster Responses cannot be loaded', () => {
    mocks.drs = { isLoading: false, isError: true }
    renderPage()
    expect(screen.getByText(/Couldn't load your Disaster Responses/)).toBeInTheDocument()
  })

  it('shows a spinner while loading', () => {
    mocks.drs = { isLoading: true, isError: false }
    renderPage()
    expect(screen.getByText('Loading...')).toBeInTheDocument()
  })
})
