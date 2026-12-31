import { expect, type APIRequestContext, type Page } from '@playwright/test';

export type Role = 'Admin' | 'FullAccess' | 'Viewer' | 'DrUser' | 'Logistics' | 'DR Reporter';

export const API_URL = process.env.E2E_API_URL ?? 'https://localhost:7233/api';

export interface AppSetting { id: number; key: string; value: string }
export interface AuditLogEntry { id: number; entityName: string; fieldName: string; newValue: string | null; changeType: string; changedBy: string; changedAtUtc: string }

/** The sample user for each role (seeded in the Test environment; the bootstrap admin is always present). */
export const ROLE_EMAILS: Record<Role, string> = {
  Admin: 'nathan.foster@bluegrassdevgroup.com',
  FullAccess: 'fullaccess@example.org',
  Viewer: 'viewer@example.org',
  DrUser: 'dr.user@example.org',
  Logistics: 'logistics@example.org',
  'DR Reporter': 'dr.reporter@example.org', // an added role
};

const SESSION_KEY = 'dims.session';
const tokens = new Map<string, Promise<string>>();

/**
 * A session token for a sample user. Uses the Test-environment sign-in helper (POST /test-data/sign-in), which skips the emailed
 * code so runs do not need a mailbox. Tokens are cached for the run.
 */
export function sessionFor(request: APIRequestContext, role: Role): Promise<string> {
  const key = `${API_URL}|${role}`;
  let token = tokens.get(key);
  if (!token) {
    token = (async () => {
      const response = await request.post(`${API_URL}/test-data/sign-in`, {
        data: { email: ROLE_EMAILS[role] },
        headers: { 'X-Test-Key': process.env.E2E_TEST_SIGNIN_KEY ?? '' },
      });
      expect(response.status(), `sign in as ${role}`).toBe(200);
      return ((await response.json()) as { token: string }).token;
    })();
    tokens.set(key, token);
  }
  return token;
}

/** Authorization header for direct API calls made as the given role. */
export async function authHeaders(request: APIRequestContext, role: Role = 'Admin'): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${await sessionFor(request, role)}` };
}

/** Starts the page signed in as the given role (the browser keeps the session token in sessionStorage, as the app does). */
export async function actAs(page: Page, role: Role) {
  const token = await sessionFor(page.request, role);
  // Saved layouts and filters follow the user, so start every test from the defaults instead of whatever an earlier run left behind.
  await page.request.delete(`${API_URL}/me/preferences`, { headers: { Authorization: `Bearer ${token}` } });
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [SESSION_KEY, token]);
}

/** Direct API calls, signed in as the given role. */
export function api(request: APIRequestContext, role: Role = 'Admin') {
  return {
    get: async (path: string) => request.get(`${API_URL}${path}`, { headers: await authHeaders(request, role) }),
    put: async (path: string, data: unknown) => request.put(`${API_URL}${path}`, { headers: await authHeaders(request, role), data }),
    post: async (path: string, data: unknown) => request.post(`${API_URL}${path}`, { headers: await authHeaders(request, role), data }),
    delete: async (path: string) => request.delete(`${API_URL}${path}`, { headers: await authHeaders(request, role) }),
  };
}

export async function getSetting(request: APIRequestContext, key: string): Promise<AppSetting> {
  const response = await api(request).get('/settings');
  expect(response.status()).toBe(200);
  const setting = ((await response.json()) as AppSetting[]).find((s) => s.key === key);
  expect(setting, `setting ${key} should exist`).toBeTruthy();
  return setting!;
}

export async function setSetting(request: APIRequestContext, id: number, value: string) {
  const response = await api(request).put(`/settings/${id}`, { value });
  expect(response.status()).toBe(200);
}

/** A value that is unique per run so assertions never match leftovers from an earlier run. */
export const uniqueValue = (prefix: string) => `${prefix}-${Date.now()}@e2e.example.org`;
