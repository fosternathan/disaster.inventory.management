import { request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import { API_URL, authHeaders } from './helpers';

/**
 * Runs once after every e2e test, including after failures. The tests create disaster responses named with "E2E" (see the
 * specs). Each one the run created is removed with the app's own delete; the API refuses a delete while records are attached, so
 * anything it refuses is left in place and listed in the output for review.
 */

/* eslint-disable no-console -- the cleanup summary is this script's output */
const TEST_NAME_PREFIX = 'E2E ';

interface Named {
  id: number;
  name: string;
}

export default async function globalTeardown() {
  const api = await playwrightRequest.newContext({ ignoreHTTPSErrors: true });
  try {
    const headers = await authHeaders(api, 'Admin');
    const response = await api.get(`${API_URL}/disaster-responses`, { headers });
    if (!response.ok()) throw new Error(`GET /disaster-responses failed: ${response.status()}`);
    const testDrs = ((await response.json()) as Named[]).filter((d) => d.name.startsWith(TEST_NAME_PREFIX));

    const removed: string[] = [];
    const left: string[] = [];
    for (const dr of testDrs) {
      const result = await api.delete(`${API_URL}/disaster-responses/${dr.id}`, { headers });
      (result.ok() ? removed : left).push(dr.name);
    }

    console.log(`E2E cleanup: removed ${removed.length} test disaster response(s).`);
    if (left.length > 0) console.log(`E2E cleanup: could not remove ${left.join('; ')}.`);
  } finally {
    await api.dispose();
  }
}
