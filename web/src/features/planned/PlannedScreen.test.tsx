import { render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { PlannedScreen } from './PlannedScreen'

describe('PlannedScreen', () => {
  it('names the phase and says what the screen will do', () => {
    render(<FluentProvider theme={webLightTheme}><MemoryRouter><PlannedScreen title="Counts" phase={2} summary="Count the shelf." /></MemoryRouter></FluentProvider>)
    expect(screen.getByText('Planned for phase 2')).toBeInTheDocument()
    expect(screen.getByText('Count the shelf.')).toBeInTheDocument()
  })
})
