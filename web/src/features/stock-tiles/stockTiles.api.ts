import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';

/** One kind of equipment on one Disaster Response or in one warehouse, where nothing is issued (`issued` is null). `below` is the level its stock is under, or null when there is enough and `color` is green. */
export interface StockTile { itemGroupId: number; name: string; inStock: number; issued: number | null; color: string; below: number | null }

export interface StockLevel { below: number; color: string }
export interface ItemGroupTile { id: number; name: string; showOnDashboard: boolean; showOnSitrep: boolean; levels: StockLevel[]; sortOrder: number }

/** The SitReps screen's tiles for one Disaster Response. */
export function useSitRepTiles(drId: number) {
  return useQuery({
    queryKey: ['stock-tiles', drId],
    queryFn: async () => (await apiClient.get<StockTile[]>(`/disaster-responses/${drId}/sitreps/tiles`)).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

/** Every kind of equipment with its tile settings. Admin only. */
export function useItemGroupTiles() {
  return useQuery({ queryKey: ['item-groups'], queryFn: async () => (await apiClient.get<ItemGroupTile[]>('/item-groups')).data });
}

/** What changes on screen when a category, what is in it or its tile does. */
function useCategoriesChanged() {
  const client = useQueryClient();
  return () => Promise.all(['item-groups', 'item-types', 'overview', 'stock-tiles'].map((key) => client.invalidateQueries({ queryKey: [key] })));
}

/** Adds a category to put item types in. Admin only. */
export function useAddCategory() {
  const onSuccess = useCategoriesChanged();
  return useMutation({ mutationFn: async (name: string) => (await apiClient.post<ItemGroupTile>('/item-groups', { name })).data, onSuccess });
}

/** Puts the categories in order, on the tiles too; `ids` is every category. Admin only. */
export function useSetCategoryOrder() {
  const onSuccess = useCategoriesChanged();
  return useMutation({ mutationFn: async (ids: number[]) => { await apiClient.put('/item-groups/order', { ids }); }, onSuccess });
}

/** Moves item types into a category, out of the ones they are in. Admin only. */
export function useAddItemTypes() {
  const onSuccess = useCategoriesChanged();
  return useMutation({
    mutationFn: async ({ id, itemTypeIds }: { id: number; itemTypeIds: number[] }) => { await apiClient.post(`/item-groups/${id}/item-types`, { itemTypeIds }); },
    onSuccess,
  });
}

/** Removes a category; `moveTo` is where its item types go, if it has any. Admin only. */
export function useRemoveCategory() {
  const onSuccess = useCategoriesChanged();
  return useMutation({
    mutationFn: async ({ id, moveTo }: { id: number; moveTo: number | null }) => { await apiClient.delete(`/item-groups/${id}`, { params: moveTo ? { moveTo } : {} }); },
    onSuccess,
  });
}

export function useSaveItemGroupTile() {
  const onSuccess = useCategoriesChanged();
  return useMutation({
    mutationFn: async ({ id, showOnDashboard, showOnSitrep, levels }: Omit<ItemGroupTile, 'sortOrder'>) => {
      await apiClient.put(`/item-groups/${id}/tile`, { showOnDashboard, showOnSitrep, levels });
    },
    onSuccess,
  });
}
