import { expect, test, type APIRequestContext } from '@playwright/test';
import { actAs, api } from './helpers';

const DEFAULTS = { useSeals: true, sealedColor: 'Green', openColor: 'Blue', maintenanceColor: 'Yellow', caseWeight: 'Semibold', caseItalic: false };

async function setup(request: APIRequestContext) {
  const get = async <T>(path: string) => (await (await api(request).get(path)).json()) as T;
  const drs = await get<{ id: number; drNumber: string }[]>('/disaster-responses');
  const dr = (number: string) => drs.find((d) => d.drNumber === number)!.id;
  const base = `/disaster-responses/${dr('466-22')}`;
  const types = await get<{ id: number; name: string }[]>('/item-types');
  const locations = await get<{ id: number; code: string; isLogisticsCenter: boolean }[]>(`${base}/locations`);
  const shelf = locations.find((l) => l.code === 'DROHQ')!.id;
  const add = async (itemNumber: string, type: string, parentCaseId?: number) =>
    ((await (await api(request).post(`${base}/inventory`, { itemNumber, itemTypeId: types.find((t) => t.name === type)!.id, description: itemNumber, locationId: shelf, parentCaseId })).json()) as { id: number }).id;
  return { base, dr, get, add, shelf, lfc: locations.find((l) => l.isLogisticsCenter)!.id };
}

// These settings are everyone's, so each test leaves them as it found them.
test.afterEach(async ({ request }) => { expect((await api(request).put('/case-options', DEFAULTS)).status()).toBe(200); });

for (const width of [375, 768, 1280]) {
  // Scenarios 272, 273 and 275.
  test(`a case is sealed again with a new seal, and its seals are kept, at ${width}px`, async ({ page, request }) => {
    const s = await setup(request);
    const number = `SE${width}-${Date.now()}`;
    const box = await s.add(number, 'CASE-BOX');
    const item = await s.add(`${number}-A`, 'BAR', box);
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'DrUser');
    await page.goto('/inventory');
    await page.getByLabel('Scan a case to open').fill(number);
    await page.getByLabel('Scan a case to open').press('Enter');
    const dialog = page.getByRole('dialog');
    const seal = async (button: string, seal: string) => {
      await dialog.getByRole('button', { name: button }).click();
      await dialog.getByLabel('Seal number').fill(seal);
      await dialog.getByLabel('Seal number').press('Enter');
      await expect(dialog.getByText(`Seal: Sealed, number ${seal}.`)).toBeVisible();
    };
    await seal('Seal this case', 'E2E-1');
    await dialog.getByRole('button', { name: 'Break the seal' }).click();
    await expect(dialog.getByText(/Seal: Open\./)).toBeVisible();
    await seal('Seal this case', 'E2E-2');
    await seal('Put on a new seal', 'E2E-3');
    await dialog.getByRole('button', { name: 'Seal history' }).click();
    const seals = dialog.getByRole('list', { name: 'Seals' }).getByRole('listitem');
    await expect(seals).toHaveCount(3);
    await expect(seals.nth(0)).toContainText(/Seal E2E-3Recorded .* by dr\.user@example\.orgOn the case now/);
    await expect(seals.nth(2)).toContainText(/Seal E2E-1.*Broken or replaced/);
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/seal-history-${width}.png` });

        const draft = (await (await api(request).post(`${s.base}/shipments`, { fromLocationId: s.shelf, toLocationId: s.lfc, cases: [{ caseItemId: box, trackingNumber: `T-${number}`, carrierCode: 'Ups' }] })).json()) as { shipment: { id: number }; cases: { id: number }[] };
    expect((await api(request).post(`${s.base}/shipments/${draft.shipment.id}/ship`, { cases: [{ caseId: draft.cases[0].id, itemIds: [item] }] })).status()).toBe(200);
    const pdf = await api(request).get(`${s.base}/shipments/${draft.shipment.id}/packing-list`);
    expect((await pdf.body()).toString('latin1')).toContain('Seal number: E2E-3');
  });

  // Scenarios 276 and 277.
  test(`an admin sets the colors and font of cases, and turns seals off, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/settings');
    await expect(page.getByRole('row', { name: /Cases and seals/ })).toContainText('Seals are used');
    await page.getByRole('button', { name: 'Open Cases and seals' }).click();
    await expect(page).toHaveURL(/settings\/cases$/);
    await page.getByRole('combobox', { name: 'Sealed cases' }).click();
    await page.getByRole('option', { name: 'Purple' }).click();
    await page.getByRole('combobox', { name: 'Weight' }).click();
    await page.getByRole('option', { name: 'Regular' }).click();
    await page.getByRole('switch', { name: 'Italic' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const sample = page.getByRole('list', { name: 'How it will look' }).getByRole('listitem').first();
    const purple = await sample.evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.screenshot({ path: `test-results/settings-cases-${width}.png`, fullPage: true });

    await actAs(page, 'DrUser');
    await page.goto('/inventory');
    const row = page.getByRole('row').filter({ has: page.getByRole('checkbox', { name: 'Select E547-C01', exact: true }) });
    await expect(row).toContainText('Sealed (RC-004512)');
    expect(await row.evaluate((r) => [getComputedStyle(r).backgroundColor, getComputedStyle(r).fontStyle])).toEqual([purple, 'italic']);

    await actAs(page, 'Admin');
    await page.goto('/settings/cases');
    await page.getByRole('switch', { name: 'Use seals on cases' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    await actAs(page, 'DrUser');
    await page.goto('/inventory');
    await expect(row).toBeVisible();
    await expect(row).not.toContainText('Sealed');
    await page.getByLabel('Scan a case to open').fill('E547-C01');
    await page.getByLabel('Scan a case to open').press('Enter');
    await expect(page.getByRole('dialog').getByRole('list', { name: 'Items in E547-C01' })).toBeVisible();
    await expect(page.getByRole('dialog').getByText(/Seal/)).toHaveCount(0);
  });
}

// Scenarios 274 and 277.
test('only an admin changes the case settings, and the seals of another DR are not shown', async ({ request }) => {
  const s = await setup(request);
  for (const role of ['FullAccess', 'Viewer', 'DrUser', 'Logistics'] as const) {
    expect((await api(request, role).get('/case-options')).status(), role).toBe(200);
    expect((await api(request, role).put('/case-options', DEFAULTS)).status(), role).toBe(403);
  }
  expect((await api(request).put('/case-options', { ...DEFAULTS, openColor: 'Green' })).status()).toBe(400);

  const [sealed] = await s.get<{ id: number }[]>(`${s.base}/inventory?q=E547-C01`);
  expect((await api(request, 'DrUser').get(`${s.base}/cases/${sealed.id}/seals`)).status()).toBe(200);
  expect((await api(request, 'DrUser').get(`/disaster-responses/${s.dr('512-27')}/cases/${sealed.id}/seals`)).status()).toBe(404);
  expect((await api(request, 'Viewer').get(`${s.base}/cases/${sealed.id}/seals`)).status()).toBe(403);
});
