/**
 * Where the emailed-code sign-in keeps its session token: this browser tab only (sessionStorage), so closing the browser signs the
 * person out and the next one on a shared computer has to sign in. The server also ends a session after its lifetime (8 hours) or
 * on sign-out, whichever comes first.
 */
const SESSION_KEY = 'dims.session';

/** Fired on window when the API rejects the session (expired, revoked or the user was deactivated). */
export const SESSION_EXPIRED_EVENT = 'dims:session-expired';

export function getSessionToken(): string | null {
  // An earlier version could keep the token across browser restarts. Such a token is dropped, never used.
  localStorage.removeItem(SESSION_KEY);
  return sessionStorage.getItem(SESSION_KEY);
}

export function setSessionToken(token: string): void {
  clearSessionToken();
  sessionStorage.setItem(SESSION_KEY, token);
}

export function clearSessionToken(): void {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}
