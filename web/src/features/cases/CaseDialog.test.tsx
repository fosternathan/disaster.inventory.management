import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseDetail } from '../../api/types'

const mocks = vi.hoisted(() => ({ setContents: vi.fn(), setSize: vi.fn(), options: {} as object, seals: [] as unknown[] }))
vi.mock('./caseOptions.api', async (original) => {
  const real = await original<typeof import('./caseOptions.api')>()
  return { ...real, useCaseOptions: () => ({ ...real.DEFAULT_CASE_OPTIONS, ...mocks.options }) }
})
vi.mock('./cases.api', () => ({
  useCandidates: () => ({ data: [
    { id: 103, itemNumber: 'P-3', description: 'Phone', serialNumber: '', assetNumber: '', status: 'InStock', maintenanceNote: '', sizeFits: true, loose: true, typeName: 'CELL-VS' },
    { id: 104, itemNumber: 'P-4', description: 'Tablet', serialNumber: 'SN-44', assetNumber: '', status: 'Missing', maintenanceNote: '', sizeFits: false, loose: false, typeName: 'TBLT-SGAL' },
    { id: 105, itemNumber: 'C-5', description: 'Small case', serialNumber: '', assetNumber: '', status: 'InStock', maintenanceNote: '', loose: false, isCase: true, typeName: 'CASE-VZN' },
    { id: 106, itemNumber: 'P-6', description: 'Phone', serialNumber: '', assetNumber: '', status: 'InStock', maintenanceNote: '', loose: true, typeName: 'CELL-VS' },
  ], isLoading: false, isError: false }),
  useCaseSeals: () => ({ data: mocks.seals, isLoading: false, isError: false }),
  useSetCaseSize: () => ({ mutate: mocks.setSize, reset: vi.fn(), isPending: false, isError: false, error: null }),
  useSetContents: () => ({ mutate: mocks.setContents, isPending: false, isError: false, error: null }),
}))

import { CaseDialog } from './CaseDialog'

const item = (id: number, itemNumber: string, maintenanceNote = '') => ({ id, itemNumber, description: 'Phone', serialNumber: '', assetNumber: '', status: 'InStock', maintenanceNote })
const box = { id: 40, itemNumber: 'VZN-C01', description: 'Verizon case', status: 'InStock', locationName: 'Headquarters', isSealed: true, items: [item(101, 'P-1', 'Cracked'), item(102, 'P-2')] } as unknown as CaseDetail
const wrap = (canEdit: boolean, over: Partial<CaseDetail> = {}, canSeal?: boolean) =>
  render(<FluentProvider theme={webLightTheme}><CaseDialog drId={7} box={{ ...box, ...over }} canEdit={canEdit} canSeal={canSeal} onClose={() => undefined} /></FluentProvider>)
const button = (name: string) => screen.queryByRole('button', { name, hidden: true })

beforeEach(() => { vi.clearAllMocks(); mocks.options = {}; mocks.seals = [] })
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

    expect(button('Add to case')).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'P-3 – Phone', hidden: true }))
    await user.click(button('Add 1 to case')!)
    expect(mocks.setContents.mock.calls[1][0]).toEqual({ caseId: 40, itemIds: [101, 102, 103], sealed: false })
  })

  // Scenario 265.
  it('lists the items and the cases in it separately, and the same for what can be added', () => {
    wrap(true, { items: [...box.items, { ...item(109, 'C-9'), isCase: true }] })
    const list = (name: string) => within(screen.getByRole('list', { name, hidden: true })).getAllByRole('listitem', { hidden: true }).map((i) => i.textContent)
    expect(list('Items in VZN-C01')).toHaveLength(2)
    expect(list('Cases in VZN-C01')).toEqual([expect.stringContaining('C-9')])
    expect(screen.getByText('Cases (1)')).toBeInTheDocument()
    expect(list('Items to add')).toEqual(['P-3 – Phone', 'P-4 – Tablet (recorded as missing, looks too big)', 'P-6 – Phone'])
    expect(list('Cases to add')).toEqual(['C-5 – Small case (in another case)'])
  })

  // Scenario 266.
  it('finds what to add by number, serial or description and adds everything ticked', async () => {
    const user = userEvent.setup()
    wrap(true)
    await user.click(screen.getByRole('checkbox', { name: 'P-3 – Phone', hidden: true }))
    await user.type(screen.getByLabelText('Find an item or case'), 'sn-44')
    expect(screen.queryByRole('checkbox', { name: 'P-3 – Phone', hidden: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /P-4/, hidden: true }))
    await user.click(button('Add 2 to case')!)
    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101, 102, 103, 104], sealed: false })
  })

  // Scenario 269.
  it('narrows what can be added to one item type, and ticks all of it at once', async () => {
    const user = userEvent.setup()
    wrap(true)
    expect(button('Tick all 2')).not.toBeInTheDocument()
    await user.click(screen.getByRole('combobox', { name: 'Item type', hidden: true }))
    expect(screen.getAllByRole('option', { hidden: true }).map((o) => o.textContent)).toEqual(['All types', 'CASE-VZN (1)', 'CELL-VS (2)', 'TBLT-SGAL (1)'])
    await user.click(screen.getByRole('option', { name: 'CELL-VS (2)', hidden: true }))
    expect(screen.queryByRole('checkbox', { name: /P-4|C-5/, hidden: true })).not.toBeInTheDocument()
    await user.click(button('Tick all 2')!)
    expect(button('Tick all 2')).not.toBeInTheDocument()

    // What is ticked stays ticked while another type is looked through.
    await user.click(screen.getByRole('combobox', { name: 'Item type', hidden: true }))
    await user.click(screen.getByRole('option', { name: 'CASE-VZN (1)', hidden: true }))
    expect(screen.queryByRole('list', { name: 'Items to add', hidden: true })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /C-5/, hidden: true }))
    await user.click(button('Add 3 to case')!)
    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101, 102, 103, 105, 106], sealed: false })
  })

  // Scenario 267.
  it('takes what is dragged onto it: one, or everything ticked', async () => {
    const user = userEvent.setup()
    wrap(true)
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    const row = (name: RegExp) => screen.getByRole('checkbox', { name, hidden: true }).closest('li')!
    const target = screen.getByRole('region', { name: 'In VZN-C01', hidden: true })

    // Something dragged from elsewhere, such as a file, is not taken.
    const stray = createEvent.dragOver(target, { dataTransfer })
    fireEvent(target, stray)
    expect(stray.defaultPrevented).toBe(false)
    fireEvent.drop(target, { dataTransfer })
    expect(mocks.setContents).not.toHaveBeenCalled()

    fireEvent.dragStart(row(/P-3/), { dataTransfer })
    expect(screen.getByText('Drop here to put P-3 in VZN-C01.')).toBeInTheDocument()
    fireEvent.dragOver(target, { dataTransfer })
    fireEvent.drop(target, { dataTransfer })
    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101, 102, 103], sealed: false })
    expect(screen.queryByText(/Drop here/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /P-3/, hidden: true }))
    await user.click(screen.getByRole('checkbox', { name: /C-5/, hidden: true }))
    fireEvent.dragStart(row(/C-5/), { dataTransfer })
    fireEvent.drop(target, { dataTransfer })
    expect(mocks.setContents.mock.calls[1][0]).toEqual({ caseId: 40, itemIds: [101, 102, 103, 105], sealed: false })
  })

  // Scenario 263.
  // Scenarios 272 and 273.
  it('seals a case with the number of its seal, and puts a new seal on one that is sealed', async () => {
    mocks.setContents.mockImplementation((dto: { sealed: boolean; sealNumber?: string }, o: { onSuccess: (c: CaseDetail) => void }) => o.onSuccess({ ...box, isSealed: dto.sealed, sealNumber: dto.sealNumber }))
    const user = userEvent.setup()
    wrap(true, { isSealed: false })
    await user.click(button('Seal this case')!)
    await user.type(screen.getByLabelText('Seal number'), ' A-1 {Enter}')
    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101, 102], sealed: true, sealNumber: 'A-1' })
    expect(screen.getByText('VZN-C01 is sealed with seal A-1 and ready to ship.')).toBeInTheDocument()
    expect(screen.getByText(/Seal: Sealed, number A-1\./)).toBeInTheDocument()

    await user.click(button('Put on a new seal')!)
    expect(screen.getByLabelText('Seal number')).toHaveValue('')
    await user.click(button('Cancel')!)
    expect(screen.queryByLabelText('Seal number')).not.toBeInTheDocument()
    await user.click(button('Put on a new seal')!)
    await user.type(screen.getByLabelText('Seal number'), 'A-2')
    await user.click(button('Save the seal')!)
    expect(mocks.setContents.mock.calls[1][0]).toMatchObject({ sealed: true, sealNumber: 'A-2' })
  })

  // Scenario 273.
  it('shows every seal the case has had', async () => {
    mocks.seals = [
      { number: 'A-2', sealedAtUtc: '2026-12-02T10:00:00', sealedBy: 'pat@example.org', brokenAtUtc: null, brokenBy: '' },
      { number: '', sealedAtUtc: null, sealedBy: '', brokenAtUtc: '2026-12-01T10:00:00', brokenBy: 'sam@example.org' },
    ]
    const user = userEvent.setup()
    wrap(true)
    expect(screen.queryByText('Seal A-2')).not.toBeInTheDocument()
    await user.click(button('Seal history')!)
    const [now, before] = within(screen.getByRole('list', { name: 'Seals', hidden: true })).getAllByRole('listitem', { hidden: true }).map((i) => i.textContent)
    expect(now).toMatch(/^Seal A-2Recorded .* by pat@example\.orgOn the case now$/)
    expect(before).toMatch(/^Seal with no number recordedOn the case before seals were recordedBroken or replaced .* by sam@example\.org$/)
  })

  // Scenario 276.
  it('says nothing about seals when they are not used', () => {
    mocks.options = { useSeals: false }
    wrap(true)
    expect(screen.queryByText(/Seal/)).not.toBeInTheDocument()
    expect(button('Break the seal')).not.toBeInTheDocument()
    expect(button('Open this case')).toBeInTheDocument()
  })

  it('seals an open case, and breaks the seal of a sealed one', async () => {
    mocks.setContents.mockImplementation((dto: { sealed: boolean }, o: { onSuccess: (c: CaseDetail) => void }) => o.onSuccess({ ...box, isSealed: dto.sealed }))
    const user = userEvent.setup()
    wrap(true, { isSealed: false })
    expect(button('Break the seal')).not.toBeInTheDocument()
    await user.click(button('Seal this case')!)
    await user.click(button('Save the seal')!)
    expect(mocks.setContents.mock.calls[0][0]).toEqual({ caseId: 40, itemIds: [101, 102], sealed: true, sealNumber: '' })
    expect(screen.getByText('VZN-C01 is sealed and ready to ship.')).toBeInTheDocument()
    expect(button('Seal this case')).not.toBeInTheDocument()

    await user.click(button('Break the seal')!)
    expect(mocks.setContents.mock.calls[1][0]).toEqual({ caseId: 40, itemIds: [101, 102], sealed: false })
    expect(screen.getByText(/Seal: Open/)).toBeInTheDocument()
  })

  it('offers no sealing of an empty case, or to someone who may not ship', () => {
    wrap(true, { isSealed: false, items: [] })
    expect(button('Seal this case')).not.toBeInTheDocument()
    cleanup()
    wrap(true, { isSealed: false }, false)
    expect(button('Seal this case')).not.toBeInTheDocument()
    cleanup()
    // Something recorded as missing is not in it.
    wrap(true, { isSealed: false, items: [{ ...item(110, 'P-10'), status: 'Missing' }] })
    expect(screen.getByText(/P-10.*\(missing\)/)).toBeInTheDocument()
    expect(button('Seal this case')).not.toBeInTheDocument()
  })

  // Scenario 258.
  it('shows its dimensions and changes them for this case', async () => {
    mocks.setSize.mockImplementation((_: unknown, o: { onSuccess: (c: CaseDetail) => void }) => o.onSuccess({ ...box, lengthInches: 22, widthInches: 16, heightInches: 8 }))
    const user = userEvent.setup()
    wrap(true, { lengthInches: 20, widthInches: 16, heightInches: 8 })
    expect(screen.getByText(/Dimensions: 20 × 16 × 8 in/)).toBeInTheDocument()
    await user.click(button('Change dimensions')!)
    const length = screen.getByLabelText('Length (inches)')
    await user.clear(length)
    expect(screen.getByText('Give all three measurements, or none.')).toBeInTheDocument()
    expect(button('Save dimensions')).toBeDisabled()
    await user.type(length, '22')
    await user.click(button('Save dimensions')!)
    expect(mocks.setSize.mock.calls[0][0]).toEqual({ caseId: 40, lengthInches: 22, widthInches: 16, heightInches: 8 })
    expect(screen.getByText(/Dimensions: 22 × 16 × 8 in/)).toBeInTheDocument()
  })

  it('shows dimensions but does not offer to change them when that is not allowed', () => {
    wrap(true, { canResize: false })
    expect(screen.getByText(/Dimensions: not recorded/)).toBeInTheDocument()
    expect(button('Change dimensions')).not.toBeInTheDocument()
  })

  it('offers no opening to someone who cannot edit', () => {
    wrap(false)
    expect(button('Seal this case')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Find an item or case')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open this case', hidden: true })).not.toBeInTheDocument()
  })
})
