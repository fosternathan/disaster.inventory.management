import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import axios from 'axios';
import { apiClient } from '../api/client';
import { queryClient } from '../app/queryClient';
import { LoginPage } from './LoginPage';
import { getProfilePhotoUrl, restoreEntraAccount, setRoleOverride, signOutOfEntra, startEntraSignIn } from './msal';
import { clearSessionToken, getSessionToken, setSessionToken, SESSION_EXPIRED_EVENT } from './session';

export type Role = 'Admin' | 'FullAccess' | 'Viewer' | 'DrUser' | 'Logistics';

export interface AuthUser {
  displayName: string;
  /** The signed-in email address. */
  email?: string;
  /** The Microsoft profile photo (object URL), when the account has one. */
  photoUrl?: string;
  role: Role;
  /** The role's own name, when it is an added role; `role` is then the built-in one it works like. */
  roleName?: string;
  /** The role reaches only the DRs the person is on: always the DR user, and any role an Admin has made DR only. */
  drOnly?: boolean;
}

interface AuthContextValue {
  user: AuthUser;
  setRole: (role: Role) => void;
  isAdmin: boolean;
  canEdit: boolean;
  /** May change equipment records: the editors, and a DR user inside their assigned DRs (everything else is read only). */
  canEditEquipment: boolean;
  /** True when signed in through Microsoft (Entra ID) rather than an emailed code. */
  isEntra?: boolean;
  /** An Admin outside Production may act as a lower role, for testing. */
  canSwitchRole?: boolean;
  signOut?: () => void;
}

type Mode = 'entra' | 'session';

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; message?: string }
  | { status: 'ready'; mode: Mode; user: AuthUser; actualRole: Role; drOnlyRoles: string[] };

interface MeResponse {
  displayName: string;
  userName: string;
  role: Role;
  actualRole: Role;
  /** The names of the DR-only roles, all of them, because an Admin can act as another role. */
  drOnlyRoles?: string[];
  roleName?: string;
}

const NO_ACCESS = 'Your account does not have access to the Disaster Inventory Management System. Ask an administrator to add you on the Users page.';
const SESSION_ENDED = 'Your session has ended. Sign in again.';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function valueFor(user: AuthUser, setRole: (r: Role) => void, extra: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user,
    setRole,
    isAdmin: user.role === 'Admin',
    canEdit: user.role === 'Admin' || user.role === 'FullAccess',
    canEditEquipment: user.role !== 'Viewer',
    ...extra,
  };
}

/** Asks the API who the signed-in user is and what role it gave them. A rejection becomes the sign-in page message. */
async function loadMe(mode: Mode, displayName?: string): Promise<AuthState> {
  try {
    const { data } = await apiClient.get<MeResponse>('/me');
    return {
      status: 'ready',
      mode,
      user: {
        displayName: data.displayName || displayName || data.userName,
        email: data.userName,
        role: data.role,
        roleName: data.roleName,
        photoUrl: mode === 'entra' ? (await getProfilePhotoUrl()) ?? undefined : undefined,
      },
      actualRole: data.actualRole,
      drOnlyRoles: data.drOnlyRoles ?? [],
    };
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 401 && mode === 'session') clearSessionToken();
    if (axios.isAxiosError(e) && e.response?.status === 403) return { status: 'signedOut', message: NO_ACCESS };
    if (axios.isAxiosError(e) && e.response?.status === 401) return { status: 'signedOut', message: SESSION_ENDED };
    return { status: 'signedOut', message: 'Sign-in failed. Please try again.' };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [override, setOverride] = useState<Role | null>(null);

  // On load: a session from the emailed code wins; otherwise a Microsoft account already signed in in this tab.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: AuthState;
      if (getSessionToken()) {
        next = await loadMe('session');
      } else {
        const account = await restoreEntraAccount().catch(() => null);
        next = account ? await loadMe('entra', account.name || account.username) : { status: 'signedOut' };
      }
      if (!cancelled) setState(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The API rejected the session (expired, revoked, or the user was deactivated): back to the sign-in page.
  useEffect(() => {
    const onExpired = () => {
      clearSessionToken();
      setRoleOverride(null);
      setOverride(null);
      queryClient.clear();
      setState({ status: 'signedOut', message: SESSION_ENDED });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const value = useMemo<AuthContextValue | undefined>(() => {
    if (state.status !== 'ready') return undefined;
    const { mode, actualRole } = state;
    // An Admin may act as another role in every environment, production included.
    const canSwitchRole = actualRole === 'Admin';
    const role = canSwitchRole && override ? override : state.user.role;
    const setRole = (next: Role) => {
      setRoleOverride(next === actualRole ? null : next);
      void queryClient.invalidateQueries();
      setOverride(next);
      // Whether that role is DR only may have been changed since sign-in.
      void apiClient.get<MeResponse>('/me').then(({ data }) => setState((s) => (s.status === 'ready' ? { ...s, drOnlyRoles: data.drOnlyRoles ?? [] } : s))).catch(() => undefined);
    };
    const signOut = async () => {
      clearSessionToken();
      setRoleOverride(null);
      queryClient.clear();
      if (mode === 'entra') {
        setState({ status: 'signedOut' });
        void signOutOfEntra();
        return;
      }
      try {
        await apiClient.post('/auth/sign-out');
      } catch {
        // The token is dropped above either way; a failed call only leaves the server-side session to expire.
      }
      setState({ status: 'signedOut' });
    };
    const roleName = canSwitchRole ? role : state.user.roleName ?? role;
    const drOnly = role === 'DrUser' || (role !== 'Admin' && state.drOnlyRoles.includes(roleName));
    return valueFor({ ...state.user, role, roleName, drOnly }, setRole, { isEntra: mode === 'entra', canSwitchRole, signOut: () => void signOut() });
  }, [state, override]);

  if (state.status === 'loading') return <p style={{ padding: 24 }}>Signing in...</p>;
  if (!value) {
    return (
      <LoginPage
        message={state.status === 'signedOut' ? state.message : undefined}
        onSessionStarted={async (token, rememberMe) => {
          setSessionToken(token, rememberMe);
          queryClient.clear();
          setState(await loadMe('session'));
        }}
        onMicrosoftSignIn={async () => {
          clearSessionToken();
          await startEntraSignIn();
        }}
      />
    );
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
