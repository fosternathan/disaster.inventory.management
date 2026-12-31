import { expect, test, type APIRequestContext } from '@playwright/test';
import { actAs, api, type Role } from './helpers';

interface Vendor { id: number; code: string; companyName: string; isInternal: boolean; drNumber: string | null; canShipTo: boolean }

const read = async <T>(request: APIRequestContext, path: string, role: Role = 'Admin') => (await (await api(request, role).get(path)).json()) as T;
const drIds = async (request: APIRequestContext) => {
  const drs = await read<{ id: number; drNumber: string }[]>(request, '/disaster-responses');
  return { tornado: drs.find((d) => d.drNumber === '466-22')!.id, wildfire: drs.find((d) => d.drNumber === '512-27')!.id };
};

// Scenarios 155 to 157, 175, 250, 251 and 255 in docs/test-scenarios.md, on the seeded vendors.
test.describe('Vendors', () => {
  test('an external vendor is seen on its own DR only, and by the center across all DRs', async ({ request }) => {
    const { tornado, wildfire } = await drIds(request);
    const codes = async (path: string, role?: Role) => (await read<Vendor[]>(request, path, role)).map((v) => v.code);
    expect(await codes(`/disaster-responses/${tornado}/vendors`, 'DrUser')).toEqual(expect.arrayContaining(['NHQ', 'SHR']));
    expect(await codes(`/disaster-responses/${tornado}/vendors`)).not.toContain('SGR');
    expect(await codes(`/disaster-responses/${wildfire}/vendors`)).not.toContain('SHR');
    expect(await codes('/vendors', 'Logistics')).toEqual(expect.arrayContaining(['NHQ', 'SHR', 'SGR']));
    expect(await codes('/vendors', 'DrUser')).not.toContain('SGR');
    expect((await api(request, 'DrUser').get(`/disaster-responses/${wildfire}/vendors`)).status()).toBe(404);
  });

  test('the center adds a vendor, ships a case to it and brings it back; a DR user cannot', async ({ request }) => {
    const { tornado: dr, wildfire } = await drIds(request);
    expect((await api(request, 'DrUser').get('/vendor-returns')).status()).toBe(403);
    const code = `E${Date.now() % 1_000_000}`;
    const contact = { contactName: 'Jo Bell', phone: '555-0100', email: 'jo@example.org' };
    expect((await api(request, 'DrUser').post(`/disaster-responses/${dr}/vendors`, { code, companyName: code, isActive: true, canShipTo: true })).status()).toBe(403);
    const created = await api(request, 'Logistics').post(`/disaster-responses/${dr}/vendors`, { code, companyName: `E2E ${code}`, isActive: true, canShipTo: true, ...contact });
    expect(created.status()).toBe(201);
    const vendor = (await created.json()) as Vendor;
    expect(vendor).toMatchObject({ isInternal: false, drNumber: '466-22', ...contact });

    const sendable = async (id: number) => read<{ id: number; name: string; disasterResponseId: number | null; dateClosed: string | null }[]>(request, `/disaster-responses/${id}/locations?includeOutside=true`);
    const place = (await sendable(dr)).find((l) => l.name === `E2E ${code}`)!.id;
    expect((await sendable(wildfire)).some((l) => l.id === place)).toBe(false);

    const shelf = (await sendable(dr)).find((l) => l.disasterResponseId === dr && !l.dateClosed)!.id;
    const types = await read<{ id: number; isCase: boolean; name: string }[]>(request, '/item-types');
    const add = async (number: string, itemTypeId: number, parentCaseId?: number) =>
      ((await (await api(request).post(`/disaster-responses/${dr}/inventory`, { itemNumber: number, itemTypeId, description: number, locationId: shelf, parentCaseId })).json()) as { id: number }).id;
    const box = await add(`${code}-BOX`, types.find((t) => t.name === 'CASE-BOX')!.id);
    const laptop = await add(`${code}-LT`, types.find((t) => !t.isCase)!.id, box);
    const draft = (await (await api(request).post(`/disaster-responses/${dr}/shipments`, { fromLocationId: shelf, toLocationId: place, cases: [{ caseItemId: box }] })).json()) as { shipment: { id: number }; cases: { id: number }[] };
    expect((await api(request).post(`/disaster-responses/${dr}/shipments/${draft.shipment.id}/ship`, { cases: [{ caseId: draft.cases[0].id, itemIds: [laptop] }] })).status()).toBe(200);
    expect((await read<{ itemNumber: string }[]>(request, `/disaster-responses/${dr}/inventory`)).map((i) => i.itemNumber)).not.toContain(`${code}-LT`);
    const there = (await read<{ vendorId: number; itemNumber: string }[]>(request, '/vendor-returns', 'Logistics')).filter((i) => i.vendorId === vendor.id);
    expect(there.map((i) => i.itemNumber).sort()).toEqual([`${code}-BOX`, `${code}-LT`]);

    const back = { itemIds: [box, laptop], disasterResponseId: dr, locationId: shelf };
    expect((await api(request, 'DrUser').post(`/vendor-returns/${vendor.id}/return-to-dr`, back)).status()).toBe(403);
    expect((await api(request, 'Logistics').post(`/vendor-returns/${vendor.id}/return-to-dr`, back)).status()).toBe(204);
  });

  for (const width of [375, 768, 1280]) {
    test(`one Vendors screen marks internal and external at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'Logistics');
      // The old address of Outside Places.
      await page.goto('/vendor-returns');
      await expect(page).toHaveURL(/\/vendors$/);
      const row = (name: string) => page.getByRole('row').filter({ hasText: name });
      await expect(row('Microsoft')).toContainText('Internal');
      await expect(row('Regional Radio Rentals')).toContainText('External');
      await expect(row('Sierra Generator Rentals')).toContainText('512-27');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await page.getByRole('button', { name: 'New vendor' }).click();
      await expect(page.getByRole('radio', { name: /Internal/ })).toBeVisible();
      await expect(page.getByRole('combobox', { name: /Disaster Response/ }).last()).toBeVisible();
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('button', { name: 'Equipment sent to Microsoft' }).click();
      await expect(page.getByRole('button', { name: 'Add OUT-0001 back' })).toBeVisible();
    });
  }
});
