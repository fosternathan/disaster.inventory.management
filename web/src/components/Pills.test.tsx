import { render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { describe, expect, it } from 'vitest'
import { DISASTER_RESPONSE_STATUS_LABELS } from '../api/labels'
import { DisasterResponseStatusPill } from './Pills'
import type { DisasterResponseStatus } from '../api/types'

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={webLightTheme}>{ui}</FluentProvider>)

describe('Pills', () => {
  it.each(Object.entries(DISASTER_RESPONSE_STATUS_LABELS))('shows the Disaster Response status %s as a pill', (status, label) => {
    wrap(<DisasterResponseStatusPill status={status as DisasterResponseStatus} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })
})
