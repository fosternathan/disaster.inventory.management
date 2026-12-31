/**
 * Where the emailed-code sign-in keeps its session token. By default it is per browser tab (sessionStorage) and is forgotten when
 * the tab closes. With "Keep me signed in for 30 days" it is kept in localStorage, so it survives closing the browser. The server
 * ends a session after its lifetime (8 hours, or 30 days when kept) or on sign-out, whichever comes first.
 */
const SESSION_KEY = 'dims.session';

/** Fired on window when the API rejects the session (expired, revoked or the user was deactivated). */
export const SESSION_EXPIRED_EVENT = 'dims:session-expired';

export function getSessionToken(): string | null {
  return sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY);
}

export function setSessionToken(token: string, rememberMe = false): void {
  clearSessionToken();
  (rememberMe ? localStorage : sessionStorage).setItem(SESSION_KEY, token);
}

export function clearSessionToken(): void {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}
