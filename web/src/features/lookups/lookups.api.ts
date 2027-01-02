import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { LookupCategory, LookupValue, UpsertLookupValue } from '../../api/types';

const KEY = 'lookups';

/** Active values (what the dropdowns offer). With `includeInactive` (admins only) hidden values are returned too. */
export function useLookups(includeInactive = false) {
  return useQuery({
    queryKey: [KEY, includeInactive],
    queryFn: async () => (await apiClient.get<LookupValue[]>('/lookups', { params: { includeInactive } })).data,
  });
}

/** A lookup category's values for a dropdown, plus a label resolver that falls back to `fallbackLabels` (or the code). */
export function useLookupCategory(category: LookupCategory, fallbackLabels?: Record<string, string>) {
  const { data } = useLookups();
  const options = (data ?? []).filter((l) => l.category === category);
  const labelFor = (code: string | null | undefined) =>
    code ? options.find((o) => o.code === code)?.name ?? fallbackLabels?.[code] ?? code : '';
  /** Options for a dropdown: active values, plus the record's current value even if it has since been hidden. */
  const optionsFor = (current?: string | null) => {
    const list = options.length > 0
      ? options.map((o) => ({ code: o.code, name: o.name }))
      : Object.entries(fallbackLabels ?? {}).map(([code, name]) => ({ code, name }));
    if (current && !list.some((o) => o.code === current)) list.push({ code: current, name: labelFor(current) });
    return list;
  };
  // Static labels keep the dropdowns usable before the lookups have loaded.
  const codes = options.length > 0 ? options.map((o) => o.code) : Object.keys(fallbackLabels ?? {});
  return { options, codes, labelFor, optionsFor };
}

/** Puts a list in order; `ids` is every value of it. Every screen that offers lookup values reads them again. */
export function useSetLookupOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: { category: LookupCategory; ids: number[] }) => { await apiClient.put('/lookups/order', dto); },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useCreateLookup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpsertLookupValue) => (await apiClient.post<LookupValue>('/lookups', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateLookup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpsertLookupValue }) =>
      (await apiClient.put<LookupValue>(`/lookups/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Soft delete — hides the value from new selections; existing records keep working. */
export function useHideLookup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiClient.delete(`/lookups/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
