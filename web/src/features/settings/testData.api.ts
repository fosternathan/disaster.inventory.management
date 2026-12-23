import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { TestDataAction, TestDataResult } from '../../api/types';

/**
 * Admin-only and local/Test-environment-only. The API answers 404 in every other environment (and 403 for
 * non-admins), so a failed query simply means "don't show the card".
 */
export function useTestDataActions(enabled = true) {
  return useQuery({
    queryKey: ['testDataActions'],
    enabled,
    retry: false,
    queryFn: async () => (await apiClient.get<TestDataAction[]>('/test-data')).data,
  });
}

/** Resets the database. Everything cached is stale afterwards, so the whole cache is dropped. */
export function useResetTestData() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, count }: { key: string; count?: number }) =>
      (await apiClient.post<TestDataResult>(`/test-data/${key}`, key === 'training' ? { count } : undefined)).data,
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
