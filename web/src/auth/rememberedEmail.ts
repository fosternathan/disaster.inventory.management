/** The email address to fill in on the sign-in page, kept on this computer only when the person asks. It never signs anyone in. */
const EMAIL_KEY = 'dims.email';

export function getRememberedEmail(): string {
  return localStorage.getItem(EMAIL_KEY) ?? '';
}

/** Keeps the address, or forgets the one kept when it is blank. */
export function setRememberedEmail(email: string): void {
  if (email) localStorage.setItem(EMAIL_KEY, email);
  else localStorage.removeItem(EMAIL_KEY);
}
