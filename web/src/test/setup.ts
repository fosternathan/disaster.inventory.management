import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// The Disaster Response filter is remembered per browser tab; keep one test's choice from reaching the next.
afterEach(() => sessionStorage.clear())

// findBy*/waitFor default to 1s, which Fluent dialogs and dropdowns exceed when every test file runs in parallel.
configure({ asyncUtilTimeout: 10000 })

// A quarter of a second after a dialog opens, Fluent's focus manager (tabster) marks everything but the active dialog aria-hidden. In jsdom
// it can miss that the new dialog is the active one and hide that too, for good, so a test on a slow machine no longer finds the dialog by
// role, however long it waits. A browser never hides the open dialog, so here the top one is never hidden; one under another still is.
const DIALOGS = '[role="dialog"], [role="alertdialog"]'
const setAttribute = Element.prototype.setAttribute
Element.prototype.setAttribute = function (name: string, value: string) {
  if (name === 'aria-hidden' && value === 'true' && this.matches(DIALOGS) && [...document.querySelectorAll(DIALOGS)].at(-1) === this) return
  setAttribute.call(this, name, value)
}

// jsdom has no ResizeObserver; Fluent UI components (e.g. MessageBar) construct one on mount.
if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
}

// Lookups are fetched from the API; component tests render without a QueryClient, so provide the built-in
// values (pet and tax types with ids, everything else falling back to the static labels) unless a test mocks it itself.
vi.mock('../features/lookups/lookups.api', () => {
  const PET_TYPES = [
    { id: 1, category: 'PetType', code: 'Cat', name: 'Cat', sortOrder: 10, isActive: true },
    { id: 2, category: 'PetType', code: 'Dog', name: 'Dog', sortOrder: 20, isActive: true },
    { id: 3, category: 'PetType', code: 'Other', name: 'Other', sortOrder: 30, isActive: true },
    { id: 11, category: 'TaxType', code: 'City', name: 'City', sortOrder: 10, isActive: true },
    { id: 12, category: 'TaxType', code: 'State', name: 'State', sortOrder: 20, isActive: true },
    { id: 13, category: 'TaxType', code: 'Local', name: 'Local', sortOrder: 30, isActive: true },
  ]
  const mutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null }
  return {
    useLookups: () => ({ data: PET_TYPES, isLoading: false, isError: false }),
    useLookupCategory: (category: string, fallbackLabels: Record<string, string> = {}) => {
      const options = PET_TYPES.filter((l) => l.category === category)
      const labelFor = (code?: string | null) => (code ? options.find((o) => o.code === code)?.name ?? fallbackLabels[code] ?? code : '')
      const optionsFor = (current?: string | null) => {
        const list = options.length > 0
          ? options.map((o) => ({ code: o.code, name: o.name }))
          : Object.entries(fallbackLabels).map(([code, name]) => ({ code, name }))
        if (current && !list.some((o) => o.code === current)) list.push({ code: current, name: labelFor(current) })
        return list
      }
      return { options, codes: list_codes(options, fallbackLabels), labelFor, optionsFor }
    },
    useCreateLookup: () => mutation,
    useUpdateLookup: () => mutation,
    useHideLookup: () => mutation,
  }
  function list_codes(options: { code: string }[], fallback: Record<string, string>) {
    return options.length > 0 ? options.map((o) => o.code) : Object.keys(fallback)
  }
})
