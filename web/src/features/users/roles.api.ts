import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export type AccessLevel = 'None' | 'View' | 'Edit';

/** What a role may do on each screen, keyed by screen key. */
export type RoleAccess = Record<string, AccessLevel>;

export interface AppRoleDef {
  id: number;
  name: string;
  description: string;
  isBuiltIn: boolean;
  /** The Administrator role: it cannot be changed or deleted. */
  isProtected: boolean;
  peopleCount: number;
  access: RoleAccess;
  /** Sees and manages warehouse details on a location. Switchable for the Logistics Fulfillment role only. */
  warehouseAccess: boolean;
}

export interface ScreenDef {
  key: string;
  name: string;
}

export interface SaveRole {
  name?: string;
  description?: string;
  access?: RoleAccess;
  warehouseAccess?: boolean;
}

export const ACCESS_LEVELS: AccessLevel[] = ['None', 'View', 'Edit'];

const ROLES_KEY = 'app-roles';
const SCREENS_KEY = 'app-role-screens';

/** Admin only: the roles and what each may do. */
export function useRoles(enabled = true) {
  return useQuery({
    queryKey: [ROLES_KEY],
    enabled,
    queryFn: async () => (await apiClient.get<AppRoleDef[]>('/roles')).data,
  });
}

/** Admin only: the screens that access is set for, in menu order. */
export function useRoleScreens(enabled = true) {
  return useQuery({
    queryKey: [SCREENS_KEY],
    enabled,
    staleTime: Infinity,
    queryFn: async () => (await apiClient.get<ScreenDef[]>('/roles/screens')).data,
  });
}

export function useCreateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: SaveRole & { name: string }) => (await apiClient.post<AppRoleDef>('/roles', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [ROLES_KEY] }),
  });
}

export function useUpdateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: SaveRole }) => (await apiClient.put<AppRoleDef>(`/roles/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [ROLES_KEY] }),
  });
}

export function useDeleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiClient.delete(`/roles/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [ROLES_KEY] }),
  });
}
