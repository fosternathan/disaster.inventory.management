import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

/** One security event (a sign-in, a session ending, a user or role change, or a refused request). */
export interface SecurityLogEntry {
  id: number;
  occurredAtUtc: string;
  eventType: string;
  outcome: 'Success' | 'Failure' | 'Blocked' | string;
  subjectEmail: string | null;
  actor: string | null;
  ipAddress: string | null;
  detail: string | null;
}

/** Admin only: the API answers 403 for everyone else, so only enable this for admins. Newest first. */
export function useSecurityLogs(enabled = true, take = 500) {
  return useQuery({
    queryKey: ['security-logs', take],
    enabled,
    queryFn: async () => (await apiClient.get<SecurityLogEntry[]>('/security-logs', { params: { take } })).data,
  });
}

/** Event names as people read them on the Logs page. Unknown names are shown as they are. */
export const SECURITY_EVENT_LABELS: Record<string, string> = {
  SignInCodeRequested: 'Sign-in code requested',
  SignInSucceeded: 'Signed in',
  SignInFailed: 'Sign-in failed',
  SignedOut: 'Signed out',
  TestSignIn: 'Test sign-in',
  UserAdded: 'User added',
  UserUpdated: 'User changed',
  UserRemoved: 'User removed',
  RoleChanged: 'Role changed',
  InvitationSent: 'Invitation sent',
  AccessDenied: 'Access denied',
  Unauthorized: 'Not signed in',
};
