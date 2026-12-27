import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { DisasterResponse, UpsertDisasterResponse } from '../../api/types';

const KEY = 'disaster-responses';

export function useDisasterResponses() {
  return useQuery({
    queryKey: [KEY],
    queryFn: async () => (await apiClient.get<DisasterResponse[]>('/disaster-responses')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useCreateDisasterResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpsertDisasterResponse) =>
      (await apiClient.post<DisasterResponse>('/disaster-responses', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateDisasterResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpsertDisasterResponse }) =>
      (await apiClient.put<DisasterResponse>(`/disaster-responses/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** One person on a Disaster Response, with what they may do on it. A DR Lead has every permission. */
export interface DrMember {
  email: string;
  /** The name on their account; empty until they have one. */
  name?: string;
  isLead: boolean;
  canInventory: boolean;
  canShip: boolean;
  canReceive: boolean;
  canIssue: boolean;
}

/** What the signed-in user may do on one Disaster Response. */
export interface DrAccess {
  inventory: boolean;
  shipping: boolean;
  receiving: boolean;
  issuing: boolean;
  isLead: boolean;
  canManageUsers: boolean;
}

export function useDrAccess(id: number | undefined) {
  return useQuery({
    queryKey: [KEY, id, 'access'],
    enabled: id !== undefined,
    queryFn: async () => (await apiClient.get<DrAccess>(`/disaster-responses/${id}/access`)).data,
    staleTime: 60 * 1000,
  });
}

/** The people assigned to a Disaster Response, with their permissions (Admin or the DR Lead). */
export function useDisasterResponseUsers(id: number) {
  return useQuery({
    queryKey: [KEY, id, 'users'],
    queryFn: async () => (await apiClient.get<{ members: DrMember[] }>(`/disaster-responses/${id}/users`)).data.members,
  });
}

export function useSetDisasterResponseUsers() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, members }: { id: number; members: DrMember[] }) =>
      (await apiClient.put<{ members: DrMember[] }>(`/disaster-responses/${id}/users`, { members })).data.members,
    // The grid's Users count comes from the list, the signed-in user's own access may have changed, and new users are now staff.
    onSuccess: () => Promise.all([KEY, 'staffing', 'staff'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export function useDeleteDisasterResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`/disaster-responses/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
