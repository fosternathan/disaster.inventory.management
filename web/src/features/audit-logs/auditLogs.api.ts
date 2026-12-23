import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { AuditLogEntry } from '../../api/types';

/** Admin-only; newest entries first. */
export function useAuditLogs(enabled = true) {
  return useQuery({
    queryKey: ['auditLogs'],
    enabled,
    queryFn: async () => (await apiClient.get<AuditLogEntry[]>('/audit-logs')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}
