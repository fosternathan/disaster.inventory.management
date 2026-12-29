import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';

/** One kind of equipment on one Disaster Response or in one warehouse, where nothing is issued (`issued` is null). `below` is the level its stock is under, or null when there is enough and `color` is green. */
export interface StockTile { itemGroupId: number; name: string; inStock: number; issued: number | null; color: string; below: number | null }

export interface StockLevel { below: number; color: string }
export interface ItemGroupTile { id: number; name: string; showOnDashboard: boolean; showOnSitrep: boolean; levels: StockLevel[] }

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

export function useSaveItemGroupTile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, showOnDashboard, showOnSitrep, levels }: ItemGroupTile) => {
      await apiClient.put(`/item-groups/${id}/tile`, { showOnDashboard, showOnSitrep, levels });
    },
    onSuccess: () => Promise.all(['item-groups', 'overview', 'stock-tiles'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
}
