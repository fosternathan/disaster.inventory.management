import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { COMMON_ACCESSORIES } from './accessories';

/** The shared accessory list; the usual ones stand in until it has loaded. */
export function useAccessories() {
  const { data } = useQuery({ queryKey: ['accessories'], queryFn: async () => (await apiClient.get<string[]>('/accessories')).data });
  return data?.length ? data : COMMON_ACCESSORIES;
}

export function useAddAccessory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => (await apiClient.post<string>('/accessories', { name })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['accessories'] }),
  });
}
