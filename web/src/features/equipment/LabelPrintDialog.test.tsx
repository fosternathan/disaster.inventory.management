import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InventoryItem } from '../../api/types'
import { LabelPrintDialog } from './LabelPrintDialog'

const item = (id: number, itemNumber: string) => ({ id, itemNumber, description: 'Phone', itemTypeName: 'CELL-VS', serialNumber: id === 1 ? 'SN-1' : '' }) as InventoryItem
const show = (items: InventoryItem[]) => render(<FluentProvider theme={webLightTheme}><LabelPrintDialog items={items} onClose={() => {}} /></FluentProvider>)

afterEach(() => { cleanup(); localStorage.clear() })

describe('LabelPrintDialog', () => {
  it('lays out 30 labels to a sheet and prints', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    show(Array.from({ length: 31 }, (_, i) => item(i + 1, `VZN-${i + 1}`)))
    expect(screen.getByText(/31 labels on 2 sheets/)).toBeInTheDocument()
    expect(document.querySelectorAll('.label-print .label-page')).toHaveLength(2)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Print' }))
    expect(print).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('prints one label to a page on a label printer and remembers the choice', async () => {
    const user = userEvent.setup()
    show([item(1, 'VZN-1'), item(2, 'VZN-2')])
    await user.click(screen.getByRole('combobox'))
    await user.click(screen.getByRole('option', { name: /Label printer/ }))
    expect(document.querySelectorAll('.label-print .label-page')).toHaveLength(2)
    expect(localStorage.getItem('dims.labelLayout')).toBe('single')
  })

  it('leaves blank places so a part-used sheet starts at the chosen label', async () => {
    const user = userEvent.setup()
    show(Array.from({ length: 29 }, (_, i) => item(i + 1, `VZN-${i + 1}`)))
    expect(screen.getByText(/29 labels on 1 sheet\./)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Start at label'))
    await user.type(screen.getByLabelText('Start at label'), '4')

    expect(screen.getByText(/29 labels on 2 sheets/)).toBeInTheDocument()
    const first = document.querySelectorAll('.label-print .label-page')[0]
    expect(first.querySelectorAll('.label-blank')).toHaveLength(3)
    expect(first.children[3]).toHaveTextContent('VZN-1')
  })

  it('says when a number cannot be drawn as a barcode', () => {
    show([item(1, 'CAFÉ-1')])
    expect(screen.getByText(/holds characters a barcode cannot/)).toBeInTheDocument()
  })
})
