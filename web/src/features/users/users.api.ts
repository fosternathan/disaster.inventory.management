import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { Role } from '../../auth/AuthContext';

const KEY = 'users';

/** How a person may sign in: a code emailed to them, Microsoft (Entra ID), or either. */
export type SignInMethod = 'Email' | 'Entra' | 'Either';

export const SIGN_IN_METHOD_LABELS: Record<SignInMethod, string> = {
  Email: 'Email code',
  Entra: 'Microsoft (Entra ID)',
  Either: 'Email code or Microsoft',
};

/** A person who may sign in to the Disaster Inventory Management System, as the Users page shows them. */
export interface AppUser {
  /** The DR numbers they are on. */
  disasterResponses?: string;
  id: number;
  email: string;
  displayName: string;
  /** A built-in role, or the name of an added one. */
  role: string;
  isActive: boolean;
  /** When this person last signed in (null if never). */
  lastSignInUtc: string | null;
  modifiedAtUtc: string;
  signInMethod: SignInMethod;
}

export interface CreateAppUser {
  email: string;
  displayName: string;
  /** A built-in role, or the name of an added one. */
  role: string;
  isActive: boolean;
  /** Email the person an invitation once they are added. */
  sendInvitation: boolean;
  signInMethod: SignInMethod;
}

export interface UpdateAppUser {
  displayName: string;
  /** A built-in role, or the name of an added one. */
  role: string;
  isActive: boolean;
  signInMethod: SignInMethod;
}

/** The new user, and whether the invitation went out (null when none was asked for). */
export interface CreatedAppUser {
  user: AppUser;
  invitationSent: boolean | null;
}

export const ROLE_LABELS: Record<Role, string> = {
  Admin: 'Administrator',
  FullAccess: 'Full Access',
  Viewer: 'Viewer',
  DrUser: 'DR User',
  Logistics: 'Logistics Fulfillment',
};

/** What a role is called on screen. An added role goes by its own name. */
export const roleLabel = (role: string) => ROLE_LABELS[role as Role] ?? role;

/** Admin only: the API answers 403 for everyone else, so only enable this for admins. */
export function useUsers(enabled = true) {
  return useQuery({
    queryKey: [KEY],
    enabled,
    queryFn: async () => (await apiClient.get<AppUser[]>('/users')).data,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: CreateAppUser) => (await apiClient.post<CreatedAppUser>('/users', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpdateAppUser }) => (await apiClient.put<AppUser>(`/users/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiClient.delete(`/users/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
