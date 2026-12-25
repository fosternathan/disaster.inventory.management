import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseDetail } from '../../api/types'

const mocks = vi.hoisted(() => ({ setContents: vi.fn() }))
vi.mock('./cases.api', () => ({
  useCandidates: () => ({ data: [{ id: 103, itemNumber: 'P-3', description: 'Phone', serialNumber: '', assetNumber: '', status: 'InStock', maintenanceNote: '', sizeFits: true }], isLoading: false }),
  useSetContents: () => ({ mutate: mocks.setContents, isPending: false, isError: false, error: null }),
}))

import { CaseDialog } from './CaseDialog'

const item = (id: number, itemNumber: string, maintenanceNote = '') => ({ id, itemNumber, description: 'Phone', serialNumber: '', assetNumber: '', status: 'InStock', maintenanceNote })
const box = { id: 40, itemNumber: 'VZN-C01', description: 'Verizon case', status: 'InStock', locationName: 'Headquarters', isSealed: true, items: [item(101, 'P-1', 'Cracked'), item(102, 'P-2')] } as unknown as CaseDetail
const wrap = (canEdit: boolean) => render(<FluentProvider theme={webLightTheme}><CaseDialog drId={7} box={box} canEdit={canEdit} onClose={() => undefined} /></FluentProvider>)

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('CaseDialog', () => {
  it('requires each item scanned, takes them out, and marks the rest missing once confirmed', async () => {
    mocks.setContents.mockImplementation((_: unknown, o: { onSuccess: (c: CaseDetail) => void }) => o.onSuccess({ ...box, isSealed: false, items: [] }))
    const user = userEvent.setup()
    wrap(true)
    expect(screen.getByText('Cracked', { exact: false })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open this case', hidden: true }))
    // Suggestions are for packing; opening is only about what is there.
    expect(screen.queryByText(/Small enough to go in/)).not.toBeInTheDocument()
    const finish = () => screen.getByRole('button', { name: 'Open case VZN-C01', hidden: true })
    expect(finish()).toBeDisabled()
    await user.type(screen.getByLabelText('Scan each item as you take it out'), 'P-1{Enter}')
    expect(screen.getByText('✓ Scanned')).toBeInTheDocument()
    expect(finish()).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /1 not scanned/, hidden: true }))
    await user.click(finish())

    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101], sealed: false, unfoundAreMissing: true, unpack: true, maintenance: { 101: 'Cracked' } })
    expect(screen.getByText('Case opened. 1 item is now loose in inventory at Headquarters. 1 marked missing.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open this case', hidden: true })).not.toBeInTheDocument()
  })

  // Scenario 178 in docs/test-scenarios.md.
  it('removes an item and adds another from the case itself', async () => {
    mocks.setContents.mockReset()
    const user = userEvent.setup()
    wrap(true)
    await user.click(screen.getByRole('button', { name: 'Remove P-1 from the case', hidden: true }))
    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [102], sealed: false })

    await user.click(screen.getByRole('combobox', { name: 'Add an item', hidden: true }))
    await user.click(screen.getByRole('option', { name: 'P-3 – Phone', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Add to case', hidden: true }))
    expect(mocks.setContents.mock.calls[1][0]).toEqual({ caseId: 40, itemIds: [101, 102, 103], sealed: false })
  })

  it('offers no opening to someone who cannot edit', () => {
    wrap(false)
    expect(screen.queryByRole('button', { name: 'Open this case', hidden: true })).not.toBeInTheDocument()
  })
})
