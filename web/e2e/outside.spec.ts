import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 155 to 157 in docs/test-scenarios.md, on the seeded outside places.
test.describe('Outside places', () => {
  test('the center lists a place, ships a case to it and brings an item back; a DR user cannot', async ({ request }) => {
    const get = async <T>(path: string) => (await (await api(request).get(path)).json()) as T;
    const drs = await get<{ id: number; drNumber: string }[]>('/disaster-responses');
    const dr = drs.find((d) => d.drNumber === '466-22')!.id;
    expect((await api(request, 'DrUser').get('/outside-places')).status()).toBe(403);

    const code = `E${Date.now() % 1_000_000}`;
    const created = await api(request, 'Logistics').post('/outside-places', { code, name: `E2E ${code}` });
    expect(created.status()).toBe(201);
    const place = ((await created.json()) as { id: number }).id;
    const locations = async () => get<{ id: number; disasterResponseId: number | null; isLogisticsCenter: boolean; dateClosed: string | null }[]>(`/disaster-responses/${dr}/locations?includeOutside=true`);
    expect((await locations()).some((l) => l.id === place)).toBe(false);
    expect((await api(request).put(`/outside-places/${place}/disaster-responses/${dr}`, {})).status()).toBe(204);
    expect((await locations()).some((l) => l.id === place)).toBe(true);

    const shelf = (await locations()).find((l) => l.disasterResponseId === dr && !l.dateClosed)!.id;
    const types = await get<{ id: number; isCase: boolean; name: string }[]>('/item-types');
    const add = async (number: string, itemTypeId: number, parentCaseId?: number) =>
      ((await (await api(request).post(`/disaster-responses/${dr}/inventory`, { itemNumber: number, itemTypeId, description: number, locationId: shelf, parentCaseId })).json()) as { id: number }).id;
    const box = await add(`${code}-BOX`, types.find((t) => t.name === 'CASE-BOX')!.id);
    const laptop = await add(`${code}-LT`, types.find((t) => !t.isCase)!.id, box);
    const draft = (await (await api(request).post(`/disaster-responses/${dr}/shipments`, { fromLocationId: shelf, toLocationId: place, cases: [{ caseItemId: box }] })).json()) as { shipment: { id: number }; cases: { id: number }[] };
    const shipped = await api(request).post(`/disaster-responses/${dr}/shipments/${draft.shipment.id}/ship`, { cases: [{ caseId: draft.cases[0].id, itemIds: [laptop] }] });
    expect(shipped.status()).toBe(200);
    const numbers = (await get<{ itemNumber: string }[]>(`/disaster-responses/${dr}/inventory`)).map((i) => i.itemNumber);
    expect(numbers).not.toContain(`${code}-LT`);

    const back = { itemIds: [box, laptop], disasterResponseId: dr, locationId: shelf };
    expect((await api(request, 'DrUser').post(`/outside-places/${place}/return-to-dr`, back)).status()).toBe(403);
    expect((await api(request, 'Logistics').post(`/outside-places/${place}/return-to-dr`, back)).status()).toBe(204);
  });

  for (const width of [375, 768, 1280]) {
    test(`the screen shows the seeded places at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'Admin');
      await page.goto('/vendor-returns');
      await expect(page.getByRole('region', { name: 'Microsoft' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Springfield Chapter' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});

// Scenario 175 in docs/test-scenarios.md.
test('an outside place keeps a contact name, phone and email', async ({ request }) => {
  const code = `C${Date.now() % 1_000_000}`;
  const contact = { contactName: 'Jo Bell', phone: '555-0100', email: 'jo@example.org' };
  expect((await api(request, 'Logistics').post('/outside-places', { code, name: `E2E ${code}`, ...contact })).status()).toBe(201);
  const places = (await (await api(request, 'Logistics').get('/outside-places')).json()) as { code: string }[];
  expect(places.find((p) => p.code === code)).toMatchObject(contact);
});
