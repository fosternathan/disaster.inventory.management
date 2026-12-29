import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export type Permission = 'View' | 'Add' | 'Edit' | 'Delete';
/** 'None', or the permissions held, comma separated; anything held includes View. */
export type AccessLevel = string;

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
  /** Reaches only the DRs a person is on. Always on for the DR user; not for the Administrator or Logistics Fulfillment. */
  drOnly?: boolean;
  /** The built-in role an added role starts from, which sets what it can do at most. A built-in role works like itself. */
  worksLike?: string;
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
  drOnly?: boolean;
  worksLike?: string;
}

export const PERMISSIONS: Permission[] = ['View', 'Add', 'Edit', 'Delete'];

export const holds = (access: AccessLevel | undefined, permission: Permission) => (access ?? 'None').split(',').includes(permission);

/** The value after ticking or unticking one permission. Without View there is nothing; anything else brings View. */
export function withPermission(access: AccessLevel | undefined, permission: Permission, on: boolean): AccessLevel {
  if (!on && permission === 'View') return 'None';
  const next = PERMISSIONS.filter((p) => (p === permission ? on : holds(access, p) || (on && p === 'View')));
  return next.length ? next.join(',') : 'None';
}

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
