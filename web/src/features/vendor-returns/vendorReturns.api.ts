import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { CreateVendorReturn, VendorReturn, VendorReturnOptions } from '../../api/types';

const base = (drId: number) => `/disaster-responses/${drId}/vendor-returns`;

export function useVendorReturns(drId: number) {
  return useQuery({
    queryKey: ['vendor-returns', drId],
    queryFn: async () => (await apiClient.get<VendorReturn[]>(base(drId))).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useReturnOptions(drId: number) {
  return useQuery({
    queryKey: ['vendor-return-options', drId],
    queryFn: async () => (await apiClient.get<VendorReturnOptions>(`${base(drId)}/options`)).data,
  });
}

/** A return changes where items are, so inventory, locations and counts refresh with it. */
function useInvalidate(drId: number) {
  const queryClient = useQueryClient();
  return () => Promise.all(['vendor-returns', 'vendor-return-options', 'inventory', 'locations', 'counts'].map((key) => queryClient.invalidateQueries({ queryKey: [key, drId] })));
}

export function useCreateReturn(drId: number) {
  const invalidate = useInvalidate(drId);
  return useMutation({ mutationFn: async (dto: CreateVendorReturn) => (await apiClient.post<VendorReturn[]>(base(drId), dto)).data, onSuccess: invalidate });
}

export function useSetReturnTracking(drId: number) {
  const invalidate = useInvalidate(drId);
  return useMutation({ mutationFn: async ({ id, trackingNumber }: { id: number; trackingNumber: string }) => { await apiClient.put(`${base(drId)}/${id}/tracking`, { trackingNumber }); }, onSuccess: invalidate });
}

export function useUndoReturn(drId: number) {
  const invalidate = useInvalidate(drId);
  return useMutation({ mutationFn: async ({ id, locationId }: { id: number; locationId: number }) => { await apiClient.delete(`${base(drId)}/${id}`, { params: { locationId } }); }, onSuccess: invalidate });
}
