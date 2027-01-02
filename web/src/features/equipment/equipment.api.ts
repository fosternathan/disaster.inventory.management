import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type {
  CountLine,
  CountSession,
  CountSessionDetail,
  InventoryItem,
  ItemEvent,
  ItemStatus,
  ItemType,
  Location,
  UpsertInventoryItem,
  UpsertLocation,
  UpsertVendor,
  Vendor,
} from '../../api/types';

// Every equipment query is keyed by the Disaster Response, so changing the current DR in the header never shows another DR's data.
const base = (drId: number) => `/disaster-responses/${drId}`;

export function useItemTypes() {
  return useQuery({
    queryKey: ['item-types'],
    queryFn: async () => (await apiClient.get<ItemType[]>('/item-types')).data,
    staleTime: 10 * 60 * 1000,
  });
}

/** Which case types an item type ships in; none means any case. Admin only. */
export function useSetItemTypeCases() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, caseTypeIds }: { id: number; caseTypeIds: number[] }) => { await apiClient.put(`/item-types/${id}/cases`, { caseTypeIds }); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['item-types'] }),
  });
}

/** An item type's size in inches (inside, for a case); all null clears it. Admin only. */
export function useSetItemTypeSize() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...size }: { id: number; lengthInches: number | null; widthInches: number | null; heightInches: number | null; capacity?: number | null }) => {
      await apiClient.put(`/item-types/${id}/size`, size);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['item-types'] }),
  });
}

/** The accessories a new item of a type starts with. Admin only. */
export function useSetItemTypeAccessories() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, accessories }: { id: number; accessories: string[] }) => { await apiClient.put(`/item-types/${id}/accessories`, { accessories }); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['item-types'] }),
  });
}

/** How an item type shows on the Home dashboard. Admin only. */
export function useSetItemTypeDashboard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, color, restockBelow }: { id: number; color: string; restockBelow: number | null }) => {
      await apiClient.put(`/item-types/${id}/dashboard`, { color, restockBelow });
    },
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['item-types'] }), queryClient.invalidateQueries({ queryKey: ['overview'] })]),
  });
}

const LOCATION_QUERY = { vendors: '?includeOutside=true', national: '?includeNational=true', all: '?all=true' };

/**
 * The DR's locations and the warehouse. `vendors` adds the vendors the DR can ship to, for shipping; `national` adds the other national
 * locations, for someone with warehouse access; `all` (Admin only) lists every DR's locations, each with its DR number.
 */
export function useLocations(drId: number | undefined, also?: keyof typeof LOCATION_QUERY) {
  const query = also ? LOCATION_QUERY[also] : '';
  return useQuery({
    queryKey: query ? ['locations', drId, query] : ['locations', drId],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<Location[]>(`${base(drId!)}/locations${query}`)).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useSaveLocation(drId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id?: number; dto: UpsertLocation }) =>
      id === undefined
        ? (await apiClient.post<Location>(`${base(drId)}/locations`, dto)).data
        : (await apiClient.put<Location>(`${base(drId)}/locations/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['locations', drId] }),
  });
}

export function useDeleteLocation(drId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`${base(drId)}/locations/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['locations', drId] }),
  });
}

/** The vendors a DR uses, or with 'all' every DR's (the header's All DRs view). */
export function useVendors(drId: number | 'all' | undefined) {
  return useQuery({
    queryKey: ['vendors', drId],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<Vendor[]>(drId === 'all' ? '/vendors' : `${base(drId!)}/vendors`)).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useSaveVendor(drId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id?: number; dto: UpsertVendor }) =>
      id === undefined
        ? (await apiClient.post<Vendor>(`${base(drId)}/vendors`, dto)).data
        : (await apiClient.put<Vendor>(`${base(drId)}/vendors/${id}`, dto)).data,
    // An internal vendor is on every DR's list, and shipping offers the ones equipment can be sent to as locations.
    onSuccess: () => Promise.all(['vendors', 'locations'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export interface SentItem { vendorId: number; id: number; itemNumber: string; description: string; drNumber: string }

/** Equipment that was shipped to a vendor and left the inventory. The center only. */
export function useSentToVendors(enabled: boolean) {
  return useQuery({
    queryKey: ['vendor-returns'],
    enabled,
    queryFn: async () => (await apiClient.get<SentItem[]>('/vendor-returns')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useReturnFromVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ vendorId, ...dto }: { vendorId: number; itemIds: number[]; disasterResponseId: number; locationId: number }) => { await apiClient.post(`/vendor-returns/${vendorId}/return-to-dr`, dto); },
    onSuccess: () => Promise.all(['vendor-returns', 'locations', 'inventory'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export interface InventoryFilter {
  status?: ItemStatus;
  locationId?: number;
  itemTypeId?: number;
  q?: string;
  includeInactive?: boolean;
  /** Also what this DR sent back and the warehouse has received. Left out otherwise, and always for a DR user. */
  includeWarehouse?: boolean;
}

export function useInventory(drId: number | undefined, filter: InventoryFilter = {}) {
  return useQuery({
    queryKey: ['inventory', drId, filter],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<InventoryItem[]>(`${base(drId!)}/inventory`, { params: filter })).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

/** Inventory across every DR the user can reach (the header's All DRs view); each item carries its DR id. */
export function useAllDrsInventory(enabled: boolean, filter: InventoryFilter = {}) {
  return useQuery({
    queryKey: ['inventory', 'all', filter],
    enabled,
    queryFn: async () => (await apiClient.get<InventoryItem[]>('/inventory', { params: filter })).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

/** An item's history (Admin and Logistics Fulfillment). */
export function useItemHistory(drId: number, id: number) {
  return useQuery({
    queryKey: ['inventory', drId, 'history', id],
    queryFn: async () => (await apiClient.get<ItemEvent[]>(`${base(drId)}/inventory/${id}/history`)).data,
  });
}

/** Counts and locations show item numbers too, so any change to an item refreshes them all. */
function useInvalidateEquipment(drId: number) {
  const queryClient = useQueryClient();
  // The All DRs list holds every DR's items, so it is refreshed too.
  return () => Promise.all([...['inventory', 'locations', 'counts'].map((key) => [key, drId]), ['inventory', 'all']].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

export function useSaveInventoryItem(drId: number) {
  const invalidate = useInvalidateEquipment(drId);
  return useMutation({
    mutationFn: async ({ id, dto }: { id?: number; dto: UpsertInventoryItem }) =>
      id === undefined
        ? (await apiClient.post<InventoryItem>(`${base(drId)}/inventory`, dto)).data
        : (await apiClient.put<InventoryItem>(`${base(drId)}/inventory/${id}`, dto)).data,
    onSuccess: invalidate,
  });
}

export function useMoveInventoryItem(drId: number) {
  const invalidate = useInvalidateEquipment(drId);
  return useMutation({
    mutationFn: async ({ id, locationId }: { id: number; locationId: number }) =>
      (await apiClient.post<InventoryItem>(`${base(drId)}/inventory/${id}/move`, { locationId })).data,
    onSuccess: invalidate,
  });
}

/** The DR is given per call: in the All DRs view each row may belong to a different one. */
export function useSetInventoryItemActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ drId, id, active }: { drId: number; id: number; active: boolean }) =>
      (await apiClient.post<InventoryItem>(`${base(drId)}/inventory/${id}/${active ? 'reactivate' : 'retire'}`)).data,
    onSuccess: () => Promise.all(['inventory', 'locations', 'counts'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export function useCounts(drId: number | undefined) {
  return useQuery({
    queryKey: ['counts', drId],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<CountSession[]>(`${base(drId!)}/counts`)).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useCount(drId: number, id: number | null) {
  return useQuery({
    queryKey: ['counts', drId, id],
    enabled: id !== null,
    queryFn: async () => (await apiClient.get<CountSessionDetail>(`${base(drId)}/counts/${id}`)).data,
  });
}

export function useStartCount(drId: number) {
  const invalidate = useInvalidateEquipment(drId);
  return useMutation({
    mutationFn: async (dto: { locationId: number; name?: string }) =>
      (await apiClient.post<CountSessionDetail>(`${base(drId)}/counts`, dto)).data,
    onSuccess: invalidate,
  });
}

export function useScan(drId: number, countId: number) {
  const invalidate = useInvalidateEquipment(drId);
  return useMutation({
    mutationFn: async (number: string) => (await apiClient.post<CountLine>(`${base(drId)}/counts/${countId}/scan`, { number })).data,
    onSuccess: invalidate,
  });
}

export function useCompleteCount(drId: number, countId: number) {
  const invalidate = useInvalidateEquipment(drId);
  return useMutation({
    mutationFn: async () => (await apiClient.post<CountSessionDetail>(`${base(drId)}/counts/${countId}/complete`)).data,
    onSuccess: invalidate,
  });
}

/** Whether the signed-in user sees and manages warehouse details: Admins, and Logistics Fulfillment while its role has it switched on. */
export function useWarehouseAccess() {
  return useQuery({
    queryKey: ['warehouse-access'],
    queryFn: async () => (await apiClient.get<{ allowed: boolean }>('/me/warehouse-access')).data,
  });
}

export interface CountMismatch { itemId: number | null; number: string; description: string; why: string }
export interface CountReview { missing: CountMismatch[]; found: CountMismatch[]; leftAlone: CountMismatch[] }

/** What finishing the count would change. Asked for only when the review is open, and never from cache. */
export function useCountReview(drId: number, countId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['counts', drId, countId, 'review'],
    enabled,
    gcTime: 0,
    queryFn: async () => (await apiClient.get<CountReview>(`${base(drId)}/counts/${countId}/review`)).data,
  });
}

export interface ItemPlace { code: string; name: string; drNumber: string; atUtc: string; by: string; untilUtc: string | null; then: string }
export interface ItemDr { drNumber: string; atUtc: string; by: string; untilUtc: string | null; untilBy: string; ended: string }
/** `noteId` is null for a problem typed while packing or opening a case; `ended` is empty while it is open. */
export interface ItemMaintenance { noteId: number | null; problem: string; atUtc: string; by: string; drNumber: string; endedAtUtc: string | null; endedBy: string; ended: string; done: string }
export interface ItemIssue { person: string; memberNumber: string; function: string; issuedAt: string; issuedAtUtc: string; issuedBy: string; returnedAtUtc: string | null; returnedBy: string | null; drNumber: string; accessories: string; comments: string }
export interface ItemNote { id: number; text: string; isMaintenance: boolean; createdAtUtc: string; createdBy: string; resolvedAtUtc: string | null; resolvedBy: string; drNumber: string; resolution: string }

const record = <T,>(drId: number, id: number, part: string) => ({
  queryKey: ['inventory', drId, 'record', id, part],
  queryFn: async () => (await apiClient.get<T>(`${base(drId)}/inventory/${id}/${part}`)).data,
});

export const useItemPlaces = (drId: number, id: number, enabled: boolean) => useQuery({ ...record<ItemPlace[]>(drId, id, 'history/places'), enabled });
export const useItemDrs = (drId: number, id: number, enabled: boolean) => useQuery({ ...record<ItemDr[]>(drId, id, 'history/drs'), enabled });
export const useItemMaintenance = (drId: number, id: number, enabled: boolean) => useQuery({ ...record<ItemMaintenance[]>(drId, id, 'history/maintenance'), enabled });
export const useItemIssues = (drId: number, id: number, enabled: boolean) => useQuery({ ...record<ItemIssue[]>(drId, id, 'history/issues'), enabled });
export const useItemNotes = (drId: number, id: number, enabled: boolean) => useQuery({ ...record<ItemNote[]>(drId, id, 'notes'), enabled });

/** Adds a note, or marks a maintenance note fixed (null: the current issue, which has no note). The item's list and history follow. */
export function useItemNoteChange(drId: number, id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: { text: string; isMaintenance: boolean } | { fixed: number | null; done: string }) => {
      if ('fixed' in change) await apiClient.post(`${base(drId)}/inventory/${id}/notes/${change.fixed === null ? 'fixed' : `${change.fixed}/fixed`}`, { done: change.done });
      else await apiClient.post(`${base(drId)}/inventory/${id}/notes`, change);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  });
}

/** Saves the location's count sheet as a PDF. */
export function downloadCountSheet(drId: number, locationId: number) {
  return saveSheet(`/disaster-responses/${drId}/counts/sheet?locationId=${locationId}`);
}

/** The same sheet for any place, on a DR or not: for Admin, Full Access and Logistics Fulfillment. */
export function downloadAnyCountSheet(locationId: number) {
  return saveSheet(`/count-sheets?locationId=${locationId}`);
}

export interface CountSheetPlace { id: number; code: string; name: string; drNumber: string | null; itemCount: number }

export function useCountSheetPlaces(enabled: boolean) {
  return useQuery({
    queryKey: ['count-sheet-places'],
    queryFn: async () => (await apiClient.get<CountSheetPlace[]>('/count-sheets/places')).data,
    enabled,
  });
}

async function saveSheet(path: string) {
  const response = await apiClient.get<Blob>(path, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = /filename="?([^";]+)/.exec(String(response.headers['content-disposition'] ?? ''))?.[1] ?? 'count-sheet.pdf';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
