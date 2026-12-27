import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export interface PlaceItem { id: number; itemNumber: string; description: string; drNumber: string }
export interface OutsidePlace { id: number; code: string; name: string; addressLine1: string; city: string; state: string; zipCode: string; disasterResponseIds: number[]; items: PlaceItem[]; contactName?: string; phone?: string; email?: string }
export interface CreatePlace { code: string; name: string; addressLine1: string; city: string; state: string; zipCode: string; contactName: string; phone: string; email: string }

export function usePlaces() {
  return useQuery({ queryKey: ['outside-places'], queryFn: async () => (await apiClient.get<OutsidePlace[]>('/outside-places')).data });
}

/** What these change shows up in location lists and inventory too. */
function useRefresh() {
  const client = useQueryClient();
  return () => Promise.all(['outside-places', 'locations', 'inventory'].map((key) => client.invalidateQueries({ queryKey: [key] })));
}

export function useAddPlace() {
  const onSuccess = useRefresh();
  return useMutation({ mutationFn: async (dto: CreatePlace) => (await apiClient.post<OutsidePlace>('/outside-places', dto)).data, onSuccess });
}

export function useUpdatePlace() {
  const onSuccess = useRefresh();
  return useMutation({ mutationFn: async ({ id, dto }: { id: number; dto: CreatePlace }) => { await apiClient.put(`/outside-places/${id}`, dto); }, onSuccess });
}

export function useSetListed() {
  const onSuccess = useRefresh();
  return useMutation({
    mutationFn: async ({ id, drId, listed }: { id: number; drId: number; listed: boolean }) => {
      const url = `/outside-places/${id}/disaster-responses/${drId}`;
      await (listed ? apiClient.put(url) : apiClient.delete(url));
    },
    onSuccess,
  });
}

export function useReturnToDr() {
  const onSuccess = useRefresh();
  return useMutation({
    mutationFn: async ({ id, ...dto }: { id: number; itemIds: number[]; disasterResponseId: number; locationId: number }) => { await apiClient.post(`/outside-places/${id}/return-to-dr`, dto); },
    onSuccess,
  });
}
