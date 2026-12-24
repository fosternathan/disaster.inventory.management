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
  it('shows what is in the case, and opening it marks what is not there as missing', async () => {
    const user = userEvent.setup()
    wrap(true)
    expect(screen.getByText('Cracked', { exact: false })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open this case', hidden: true }))
    // Suggestions are for packing; opening is only about what is there.
    expect(screen.queryByText(/Small enough to go in/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /P-2/, hidden: true }))
    expect(screen.getByText('1 item(s) will be marked missing.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open case VZN-C01', hidden: true }))

    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101], sealed: false, unfoundAreMissing: true, maintenance: { 101: 'Cracked' } })
  })

  it('offers no opening to someone who cannot edit', () => {
    wrap(false)
    expect(screen.queryByRole('button', { name: 'Open this case', hidden: true })).not.toBeInTheDocument()
  })
})
