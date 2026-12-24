import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 114 to 121 in docs/test-scenarios.md, through the real API on SQL Server, plus the screen. Every run adds its own
// printer, so reruns do not use up the sample data.
interface Dr { id: number; drNumber: string }

async function setup(request: Parameters<typeof api>[0], number: string) {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as Dr[];
  const dr = drs.find((d) => d.drNumber === '466-22')!.id;
  const locations = (await (await api(request).get(`/disaster-responses/${dr}/locations`)).json()) as { id: number; code: string; name: string }[];
  const hq = locations.find((l) => l.code === 'DROHQ')!;
  const types = (await (await api(request).get('/item-types')).json()) as { id: number; name: string }[];
  const vendors = (await (await api(request).get(`/disaster-responses/${dr}/vendors`)).json()) as { id: number; code: string }[];
  const nhq = vendors.find((v) => v.code === 'NHQ')!.id;
  const added = await api(request).post(`/disaster-responses/${dr}/inventory`, { itemNumber: number, itemTypeId: types.find((t) => t.name === 'PRN-OKI')!.id, locationId: hq.id, vendorId: nhq });
  expect(added.status()).toBe(201);
  return { dr, hq, nhq, item: (await added.json()) as { id: number } };
}

const status = async (request: Parameters<typeof api>[0], dr: number, number: string) =>
  ((await (await api(request).get(`/disaster-responses/${dr}/inventory?q=${number}`)).json()) as { status: string }[])[0].status;

test.describe('Vendor returns', () => {
  test('the sample case is ready to return and a case with something missing is not', async ({ request }) => {
    const s = await setup(request, `E2E-RTV-S-${Date.now()}`);
    const options = (await (await api(request, 'Logistics').get(`/disaster-responses/${s.dr}/vendor-returns/options`)).json()) as { items: { itemNumber: string; blocker: string }[] };
    expect(options.items.find((i) => i.itemNumber === 'RTV-C01')?.blocker).toBe('');
    expect(options.items.find((i) => i.itemNumber === 'VZH5-C01')?.blocker).not.toBe('');
    expect((await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/vendor-returns`)).status()).toBe(403);
    expect((await api(request, 'Viewer').get(`/disaster-responses/${s.dr}/vendor-returns`)).status()).toBe(200);
    expect((await api(request, 'Viewer').post(`/disaster-responses/${s.dr}/vendor-returns`, { vendorId: s.nhq, methodCode: 'Manual', lines: [{ itemId: s.item.id }] })).status()).toBe(403);
  });

  for (const width of [375, 768, 1280]) {
    test(`an item is returned, given a tracking number and brought back on the screen at ${width}px`, async ({ page, request }) => {
      const number = `E2E-RTV-${width}-${Date.now()}`;
      const s = await setup(request, number);
      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'Admin');
      await page.goto('/vendor-returns');
      await page.getByRole('combobox', { name: 'Disaster Response' }).click();
      await page.getByRole('option', { name: /466-22/ }).click();

      await page.getByRole('button', { name: 'Return to vendor' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox', { name: /Vendor/ }).click();
      await page.getByRole('option', { name: 'Logistics National Headquarters' }).click();
      await dialog.getByRole('combobox', { name: /going back/ }).click();
      await page.getByRole('option', { name: 'Manually shipped' }).click();
      await dialog.getByRole('checkbox', { name: new RegExp(number) }).check();
      await page.screenshot({ path: `test-results/vendor-return-${width}.png` });
      await dialog.getByRole('button', { name: 'Return', exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(await status(request, s.dr, number)).toBe('ReturnedToVendor');

      await page.getByRole('button', { name: `Tracking number for ${number}` }).click();
      await dialog.getByLabel('Tracking number').fill('794600000077');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText('794600000077').first()).toBeVisible();
      await page.screenshot({ path: `test-results/vendor-returns-page-${width}.png` });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      await page.getByRole('button', { name: `Undo return of ${number}` }).click();
      await dialog.getByRole('combobox', { name: /Put it back/ }).click();
      await page.getByRole('option', { name: new RegExp(s.hq.name) }).click();
      await dialog.getByRole('button', { name: 'Undo return' }).click();
      await expect(dialog).toBeHidden();
      expect(await status(request, s.dr, number)).toBe('InStock');
    });
  }
});
