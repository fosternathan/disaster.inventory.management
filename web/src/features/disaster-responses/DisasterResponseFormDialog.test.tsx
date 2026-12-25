import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lookups/lookups.api', () => ({
  useLookupCategory: () => ({ optionsFor: () => [{ code: 'KY', name: 'Kentucky' }] }),
}))
vi.mock('./DisasterResponseUsersPanel', () => ({ DisasterResponseUsersPanel: () => <p>users panel</p> }))

import { DisasterResponseFormDialog, EMPTY_DISASTER_RESPONSE_FORM, disasterResponseToFormValues } from './DisasterResponseFormDialog'
import type { DisasterResponse } from '../../api/types'

afterEach(cleanup)

function open(props: Partial<React.ComponentProps<typeof DisasterResponseFormDialog>> = {}) {
  const onSubmit = vi.fn()
  render(
    <FluentProvider theme={webLightTheme}>
      <DisasterResponseFormDialog mode="create" open onOpenChange={() => {}} initialValue={EMPTY_DISASTER_RESPONSE_FORM}
        isSubmitting={false} onSubmit={onSubmit} {...props} />
    </FluentProvider>,
  )
  return onSubmit
}

describe('DisasterResponseFormDialog', () => {
  it('cannot save until the number looks like 466-22 and there is a name', async () => {
    const user = userEvent.setup()
    const onSubmit = open()
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()

    await user.type(screen.getByLabelText(/^DR Number/), '466')
    await user.type(screen.getByLabelText(/^Name/), 'Tornado')
    expect(save).toBeDisabled()
    expect(screen.getByText('Use the form 466-22.')).toBeInTheDocument()

    await user.type(screen.getByLabelText(/^DR Number/), '-22')
    expect(save).toBeEnabled()
    await user.click(save)
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ drNumber: '466-22', name: 'Tornado', status: 'Open' }))
  })

  it('refuses a close date before the start date', async () => {
    const user = userEvent.setup()
    open({ initialValue: { ...EMPTY_DISASTER_RESPONSE_FORM, drNumber: '466-22', name: 'Tornado' } })

    await user.type(screen.getByLabelText('Start date'), '2026-05-02')
    await user.type(screen.getByLabelText('Close date'), '2026-05-01')

    expect(screen.getByText('Cannot be before the start date.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('offers the Users tab only when editing', async () => {
    const user = userEvent.setup()
    open({ mode: 'edit', disasterResponseId: 5, initialValue: { ...EMPTY_DISASTER_RESPONSE_FORM, drNumber: '466-22', name: 'Tornado' } })

    await user.click(screen.getByRole('tab', { name: 'Users' }))

    expect(screen.getByText('users panel')).toBeInTheDocument()
  })

  it('shows no tabs when creating', () => {
    open()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('shows the error message from the API', () => {
    open({ errorMessage: 'A Disaster Response with DR Number 466-22 already exists.' })
    expect(screen.getByText(/already exists/)).toBeInTheDocument()
  })

  it('carries the row version from the record into the form values', () => {
    const values = disasterResponseToFormValues({ id: 1, drNumber: '466-22', name: 'T', status: 'Open', rowVersion: 'AAA=', mailingAddress: '', mailingCity: '', mailingState: '', mailingZip: '', locationAddress: '', locationAddress2: '', locationCity: '', locationState: '', locationZip: '', incomingFax: '' } as DisasterResponse)
    expect(values.rowVersion).toBe('AAA=')
    expect(values.startDate).toBeNull()
  })
})

// Scenario 168 in docs/test-scenarios.md.
describe('DisasterResponseFormDialog email', () => {
  it('will not save a bad DR email address', async () => {
    const user = userEvent.setup()
    open({ initialValue: { ...EMPTY_DISASTER_RESPONSE_FORM, drNumber: '466-22', name: 'Tornado' } })

    await user.type(screen.getByLabelText('DR email'), 'nope')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(screen.getByLabelText('DR email'), '@example.org')
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  })
})
