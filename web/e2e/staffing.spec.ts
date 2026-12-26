import { expect, test } from '@playwright/test';
import { actAs, api, API_URL, authHeaders } from './helpers';

// Scenarios 158 to 161 in docs/test-scenarios.md, on the seeded tornado DR.
test.describe('Staffing', () => {
  test('a person is given a hotel and a vehicle, a report is written, and DR users are kept out', async ({ request }) => {
    const get = async <T>(path: string) => (await (await api(request).get(path)).json()) as T;
    const dr = (await get<{ id: number; drNumber: string }[]>('/disaster-responses')).find((d) => d.drNumber === '466-22')!.id;
    const base = `/disaster-responses/${dr}`;
    const hotel = (await get<{ id: number }[]>(`${base}/hotels`))[0].id;
    const vehicle = (await get<{ id: number }[]>(`${base}/vehicles`))[0].id;
    const added = await api(request).post(`${base}/roster`, { firstName: 'E2E', lastName: `Person ${Date.now()}`, groupCode: 'DisasterServicesTechnology', activityCode: 'Communications', hotelId: hotel, vehicleId: vehicle });
    expect(added.status()).toBe(200);
    const person = (await added.json()) as { id: number; hotelId: number };
    expect(person.hotelId).toBe(hotel);
    const left = await request.put(`${API_URL}${base}/roster/${person.id}`, { headers: await authHeaders(request), data: { ...person, departedOn: new Date().toISOString().slice(0, 10) } });
    expect(((await left.json()) as { hotelId: number | null }).hotelId).toBeNull();

    expect((await api(request).post(`${base}/sitreps`, { reportDate: '2026-01-05', summary: 'E2E report.' })).status()).toBe(200);
    expect((await api(request).post(`${base}/sitreps`, { reportDate: '2026-01-05', summary: 'Again.' })).status()).toBe(409);
    for (const path of ['roster', 'hotels', 'vehicles', 'sitreps']) {
      expect((await api(request, 'DrUser').get(`${base}/${path}`)).status()).toBe(403);
    }
  });

  for (const width of [375, 768, 1280]) {
    test(`the staffing screens show the seeded records at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'Admin');
      for (const [path, text] of [['staff', 'Rivera, Alex'], ['hotels', 'Comfort Inn Suites'], ['vehicles', 'ORG-1234'], ['sitreps', 'shipments tracked per case']]) {
        await page.goto(`/${path}`);
        await expect(page.getByText(text).first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
    });
  }
});

// Scenario 180: there is no mail server in tests, so the send is refused cleanly rather than failing.
test('sending a SitRep needs an address and answers clearly', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string; sitRepEmails: string }[];
  const dr = drs.find((d) => d.drNumber === '466-22')!;
  expect(dr.sitRepEmails).toContain('sitrep@example.org');
  const reports = (await (await api(request).get(`/disaster-responses/${dr.id}/sitreps`)).json()) as { id: number }[];
  const sent = await api(request).post(`/disaster-responses/${dr.id}/sitreps/${reports[0].id}/email`, {});
  expect([200, 502]).toContain(sent.status());
  expect((await api(request, 'DrUser').post(`/disaster-responses/${dr.id}/sitreps/${reports[0].id}/email`, {})).status()).toBe(403);
});

// Scenario 171 in docs/test-scenarios.md.
test('an activity from another group is refused', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
  const person = { firstName: 'Gap', lastName: `E2E ${Date.now()}`, groupCode: 'MassCare' };
  expect((await api(request).post(`${base}/roster`, { ...person, activityCode: 'Networking' })).status()).toBe(400);
  expect((await api(request).post(`${base}/roster`, { ...person, activityCode: 'Feeding', positionCode: 'Manager' })).status()).toBe(200);
});
