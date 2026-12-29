import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export interface LodgingSettings { enabled: boolean; apiUrl: string; keySet: boolean }

const KEY = ['lodgingSettings'];

export function useLodgingSettings() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await apiClient.get<LodgingSettings>('/settings/lodging')).data });
}

export function useSaveLodgingSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (own: Pick<LodgingSettings, 'enabled' | 'apiUrl'>) => (await apiClient.put<LodgingSettings>('/settings/lodging', own)).data,
    onSuccess: (data) => {
      queryClient.setQueryData(KEY, data);
      queryClient.invalidateQueries({ queryKey: ['staffing'] });
      queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    },
  });
}

/** Asks the API to call Lodging Management at the saved address. */
export function useTestLodging() {
  return useMutation({ mutationFn: async () => (await apiClient.post<{ ok: boolean; message: string }>('/settings/lodging/test')).data });
}
