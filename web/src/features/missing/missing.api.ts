import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export interface MissingItem { id: number; itemNumber: string; description: string; serialNumber: string; itemTypeName: string; disasterResponseId: number; drNumber: string; missingSinceUtc: string }
export interface FoundPlace { id: number; code: string; name: string; drNumber: string }
export interface Confirmation { id: number; itemId: number; itemNumber: string; description: string; itemTypeName: string; locationName: string; addedAtUtc: string; addedBy: string }

export function useMissingStock() {
  return useQuery({ queryKey: ['missing-stock'], queryFn: async () => (await apiClient.get<MissingItem[]>('/missing-stock')).data });
}

export function useFoundPlaces() {
  return useQuery({ queryKey: ['missing-stock', 'places'], queryFn: async () => (await apiClient.get<FoundPlace[]>('/missing-stock/places')).data });
}

export function useRecordFound() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, locationId }: { id: number; locationId: number }) => { await apiClient.post(`/missing-stock/${id}/found`, { locationId }); },
    onSuccess: () => Promise.all(['missing-stock', 'inventory', 'locations', 'confirmations'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export function useConfirmations(drId: number | undefined) {
  return useQuery({
    queryKey: ['confirmations', drId],
    enabled: drId !== undefined,
    queryFn: async () => (await apiClient.get<Confirmation[]>(`/disaster-responses/${drId}/confirmations`)).data,
  });
}

export function useConfirmItem(drId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, present }: { id: number; present: boolean }) => { await apiClient.post(`/disaster-responses/${drId}/confirmations/${id}`, { present }); },
    onSuccess: () => Promise.all(['confirmations', 'inventory', 'locations', 'missing-stock'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}
