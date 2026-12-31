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

// Scenarios 280 to 284 and 286: written on the wildfire DR, dated long ago so it is nobody's latest report.
test('a SitRep is written in parts, keeps its staff, and is opened, printed and sent later', async ({ page, request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const dr = drs.find((d) => d.drNumber === '512-27')!.id;
  const base = `/disaster-responses/${dr}`;
  const date = '2026-02-03';
  const remove = async () => {
    const reports = (await (await api(request).get(`${base}/sitreps`)).json()) as { id: number; reportDate: string }[];
    for (const r of reports.filter((x) => x.reportDate === date)) await request.delete(`${API_URL}${base}/sitreps/${r.id}`, { headers: await authHeaders(request) });
  };
  await remove();
  const last = `Coming ${Date.now()}`;
  expect((await api(request).post(`${base}/roster`, { firstName: 'E2E', lastName: last, groupCode: 'MassCare', activityCode: 'Feeding', arrivedOn: '2026-02-06', departedOn: '2026-02-20' })).status()).toBe(200);

  await actAs(page, 'Admin');
  await page.addInitScript((id) => localStorage.setItem('dims.currentDr', String(id)), dr);
  await page.goto('/sitreps');
  await page.getByRole('button', { name: 'New report' }).click();
  const form = page.getByRole('alertdialog');
  await form.getByLabel(/^Date/).fill(date);
  await form.getByLabel(/^What happened since the last report/).fill('E2E shelter opened.');
  await form.getByLabel(/^What is being planned/).fill('E2E kitchen.');
  await form.getByLabel(/^Staffing needs/).fill('E2E one manager.');
  await form.getByLabel(/^Anticipated inventory needs/).fill('- E2E ten phones');
  await expect(form.getByText(`E2E ${last}, Mass Care, 02/06/2026`)).toBeVisible();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();

  // Someone added afterwards is not in the filed report.
  const late = `Late ${Date.now()}`;
  expect((await api(request).post(`${base}/roster`, { firstName: 'E2E', lastName: late, groupCode: 'MassCare', activityCode: 'Feeding', arrivedOn: '2026-02-05', departedOn: '2026-02-20' })).status()).toBe(200);
  await page.getByRole('button', { name: `Open report of ${date}` }).click();
  const report = page.getByRole('dialog', { name: `SitRep of ${date}` });
  for (const text of ['E2E shelter opened.', 'E2E kitchen.', 'E2E one manager.', '- E2E ten phones', `E2E ${last}`]) await expect(report.getByText(text)).toBeVisible();
  await expect(report.getByText(late)).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), report.getByRole('button', { name: 'Print' }).click()]);
  expect(file.suggestedFilename()).toBe('sitrep-512-27-20260203.pdf');
  // No SitRep address is set on this DR, so sending says what is missing.
  await report.getByRole('button', { name: 'Send' }).click();
  await expect(report.getByText(/No SitRep email address is set/)).toBeVisible();

  const id = ((await (await api(request).get(`${base}/sitreps`)).json()) as { id: number; reportDate: string }[]).find((r) => r.reportDate === date)!.id;
  const tornado = drs.find((d) => d.drNumber === '466-22')!.id;
  expect((await api(request).get(`/disaster-responses/${tornado}/sitreps/${id}`)).status()).toBe(404);
  expect((await api(request, 'DrUser').get(`${base}/sitreps/${id}/pdf`)).status()).toBe(403);
  await remove();
});

// Scenarios 287 and 288, on the seeded tornado DR.
test('what is on the way and who is here are at the top, and a closed section stays closed', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/sitreps');
  const shipments = page.getByRole('button', { name: 'Inventory on the way' });
  await expect(page.getByText(/CPK-C01: 2 Router - Cellular; from Logistics Fulfillment Center/)).toBeVisible();
  await expect(page.getByText(/- Alex Rivera, Chief/)).toBeVisible();
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/me/preferences/'));
  await shipments.click();
  await expect(shipments).toHaveAttribute('aria-expanded', 'false');
  await saved;
  await page.reload();
  await expect(page.getByText(/- Alex Rivera, Chief/)).toBeVisible();
  await expect(shipments).toHaveAttribute('aria-expanded', 'false');
});

for (const width of [375, 768, 1280]) {
  test(`a Viewer opens the sample reports as they were filed at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Viewer');
    await page.goto('/sitreps');
    const open = page.getByRole('button', { name: /^Open report of/ });
    await open.first().click();
    const report = page.getByRole('dialog', { name: /^SitRep of/ });
    await expect(report.getByText(/Morgan Lee, Supervisor, Mass Care/)).toBeVisible();
    await expect(report.getByText(/Laptops: 40 in stock, 13 issued/)).toBeVisible();
    await expect(report.getByRole('button', { name: 'Send' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await report.getByRole('button', { name: 'Close' }).click();
    await open.nth(2).click();
    await expect(report.getByText('Staff numbers were not kept when this report was filed.')).toBeVisible();
  });
}

// Scenario 171 in docs/test-scenarios.md.
test('an activity from another group is refused', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
  const person = { firstName: 'Gap', lastName: `E2E ${Date.now()}`, groupCode: 'MassCare' };
  expect((await api(request).post(`${base}/roster`, { ...person, activityCode: 'Networking' })).status()).toBe(400);
  expect((await api(request).post(`${base}/roster`, { ...person, activityCode: 'Feeding', positionCode: 'Manager' })).status()).toBe(200);
});
