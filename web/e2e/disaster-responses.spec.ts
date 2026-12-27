import { expect, test } from '@playwright/test';
import { actAs, api, API_URL, authHeaders } from './helpers';

// Scenarios 15 to 17 in docs/test-scenarios.md: the sample Disaster Responses, who sees which, and the admin's create/close flow.
test.describe('Disaster Responses', () => {
  test('an administrator sees all three sample Disaster Responses', async ({ page }) => {
    await actAs(page, 'Admin');
    await page.goto('/disaster-responses');

    await expect(page.getByText('466-22', { exact: true })).toBeVisible();
    await expect(page.getByText('512-27', { exact: true })).toBeVisible();
    await expect(page.getByText('301-26', { exact: true })).toBeVisible();
  });

  test('a DR user only reaches the Disaster Response they are assigned to', async ({ request }) => {
    const mine = await api(request, 'DrUser').get('/disaster-responses');
    expect(mine.status()).toBe(200);
    const numbers = ((await mine.json()) as { drNumber: string }[]).map((d) => d.drNumber);
    expect(numbers).toEqual(['466-22']);

    const all = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const other = all.find((d) => d.drNumber === '512-27')!;
    expect((await api(request, 'DrUser').get(`/disaster-responses/${other.id}`)).status()).toBe(404);
  });

  // Scenario 154.
  test('an administrator creates a DR user while adding them to a Disaster Response', async ({ request }) => {
    const all = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const dr = all.find((d) => d.drNumber === '301-26')!;
    const email = `e2e.new.${Date.now()}@example.org`;
    const current = ((await (await api(request).get(`/disaster-responses/${dr.id}/users`)).json()) as { members: object[] }).members;
    const saved = await request.put(`${API_URL}/disaster-responses/${dr.id}/users`, {
      headers: await authHeaders(request), data: { members: [...current, { email, name: 'E2E New Person' }] },
    });
    expect(saved.status()).toBe(200);
    const users = (await (await api(request).get('/users')).json()) as { email: string; displayName: string; role: string; disasterResponses: string }[];
    expect(users.find((u) => u.email === email)).toMatchObject({ displayName: 'E2E New Person', role: 'DrUser', disasterResponses: '301-26' });
  });

  // Scenarios 168 to 170.
  test('a DR has an email, and its users and staff are the same people', async ({ request }) => {
    const all = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string; email: string }[];
    const dr = all.find((d) => d.drNumber === '466-22')!;
    expect(dr.email).toBe('dr466-22@example.org');

    const base = `/disaster-responses/${dr.id}`;
    const email = `e2e.staff.${Date.now()}@example.org`;
    const members = async () => ((await (await api(request).get(`${base}/users`)).json()) as { members: { email: string }[] }).members;
    const added = await api(request).post(`${base}/roster`, { firstName: 'E2E', lastName: 'Signer', email, canSignIn: true });
    expect(added.status()).toBe(200);
    expect((await members()).map((m) => m.email)).toContain(email);

    const second = `e2e.user.${Date.now()}@example.org`;
    await request.put(`${API_URL}${base}/users`, { headers: await authHeaders(request), data: { members: [...(await members()), { email: second, name: 'E2E Member' }] } });
    const roster = (await (await api(request).get(`${base}/roster`)).json()) as { email: string; lastName: string; canSignIn: boolean }[];
    expect(roster.find((p) => p.email === second)).toMatchObject({ lastName: 'Member', canSignIn: true });
  });

  test('a DR user cannot create a Disaster Response', async ({ request }) => {
    const response = await request.post(`${API_URL}/disaster-responses`, {
      headers: await authHeaders(request, 'DrUser'),
      data: { drNumber: '777-26', name: 'E2E not allowed', status: 'Open' },
    });
    expect(response.status()).toBe(403);
  });

  test('a Disaster Response that holds equipment cannot be deleted', async ({ request }) => {
    const all = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const tornado = all.find((d) => d.drNumber === '466-22')!;
    const response = await request.delete(`${API_URL}/disaster-responses/${tornado.id}`, { headers: await authHeaders(request) });
    expect(response.status()).toBe(409);
  });

  test('an administrator can add a Disaster Response and a duplicate number is refused', async ({ page, request }) => {
    await actAs(page, 'Admin');
    await page.goto('/disaster-responses');
    await page.getByRole('button', { name: /^(Add|New)/ }).first().click();
    await page.getByLabel(/^DR Number/).fill('888-26');
    await page.getByLabel(/^Name/).fill('E2E Added Response');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('E2E Added Response')).toBeVisible();

    const duplicate = await request.post(`${API_URL}/disaster-responses`, {
      headers: await authHeaders(request),
      data: { drNumber: '888-26', name: 'E2E Duplicate', status: 'Open' },
    });
    expect(duplicate.status()).toBe(409);
  });
});
