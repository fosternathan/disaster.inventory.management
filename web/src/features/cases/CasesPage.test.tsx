import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ canEdit: true, cases: [] as unknown[], lookup: vi.fn(), setContents: vi.fn() }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ canEditEquipment: mocks.canEdit }) }))
vi.mock('../equipment/NoCurrentDr', () => ({ useRequiredDr: () => ({ dr: { id: 7 }, notice: null }) }))
vi.mock('../disaster-responses/disasterResponses.api', () => ({ useDrAccess: () => ({ data: undefined }) }))
vi.mock('./cases.api', () => ({
  useCases: () => ({ data: mocks.cases, isLoading: false, isError: false, dataUpdatedAt: 0, isFetching: false }),
  lookupCase: (...args: unknown[]) => mocks.lookup(...args),
  useCandidates: () => ({ data: [], isLoading: false }),
  useSetContents: () => ({ mutate: mocks.setContents, isPending: false, isError: false, error: null }),
}))

import { CasesPage } from './CasesPage'

const item = (id: number, itemNumber: string, maintenanceNote = '') => ({ id, itemNumber, description: 'Phone', serialNumber: '', assetNumber: '', status: 'InStock', maintenanceNote })
const box = { id: 40, itemNumber: 'VZN-C01', description: 'Verizon case', status: 'InStock', locationName: 'Headquarters', isSealed: true, items: [item(101, 'P-1', 'Cracked'), item(102, 'P-2')] }
const wrap = () => render(<FluentProvider theme={webLightTheme}><MemoryRouter><CasesPage /></MemoryRouter></FluentProvider>)

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); mocks.canEdit = true; mocks.cases = [box]; mocks.lookup.mockResolvedValue(box) })
afterEach(cleanup)

describe('CasesPage', () => {
  it('lists the cases and shows the items in a scanned one', async () => {
    const user = userEvent.setup()
    wrap()
    expect(screen.getByText('P-1, P-2')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Scan a case to see inside'), 'VZN-C01{Enter}')

    expect(mocks.lookup).toHaveBeenCalledWith(7, 'VZN-C01')
    expect(await screen.findByText('Cracked', { exact: false })).toBeInTheDocument()
  })

  it('opens a case and marks what is not there as missing', async () => {
    const user = userEvent.setup()
    wrap()
    await user.click(screen.getByRole('button', { name: 'View case VZN-C01' }))
    await user.click(screen.getByRole('button', { name: 'Open this case', hidden: true }))
    await user.click(screen.getByRole('checkbox', { name: /P-2/, hidden: true }))
    expect(screen.getByText('1 item(s) will be marked missing.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open case VZN-C01', hidden: true }))

    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101], sealed: false, unfoundAreMissing: true, maintenance: { 101: 'Cracked' } })
  })

  it('says so when no case has the number, and offers no opening to someone who cannot edit', async () => {
    mocks.canEdit = false
    mocks.lookup.mockResolvedValue(null)
    const user = userEvent.setup()
    wrap()
    await user.type(screen.getByLabelText('Scan a case to see inside'), 'NOPE{Enter}')
    expect(await screen.findByText('No case has the number NOPE.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'View case VZN-C01' }))
    expect(screen.queryByRole('button', { name: 'Open this case', hidden: true })).not.toBeInTheDocument()
  })
})
