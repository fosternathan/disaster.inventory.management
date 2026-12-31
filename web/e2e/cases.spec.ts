import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenario 178 in docs/test-scenarios.md.
test('items are added to and taken out of a case', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
  const get = async <T>(path: string) => (await (await api(request).get(path)).json()) as T;
  const types = await get<{ id: number; name: string; isCase: boolean }[]>('/item-types');
  const shelf = (await get<{ id: number; code: string }[]>(`${base}/locations`))
    .find((l) => l.code === 'DROHQ')!.id; // not the closet, which the count test counts
  const stamp = `CS${Date.now()}`;
  const add = async (number: string, itemTypeId: number) =>
    ((await (await api(request).post(`${base}/inventory`, { itemNumber: number, itemTypeId, description: number, locationId: shelf })).json()) as { id: number }).id;
  const box = await add(`${stamp}-BOX`, types.find((t) => t.name === 'CASE-BOX')!.id);
  const item = await add(`${stamp}-IT`, types.find((t) => !t.isCase)!.id);
  const put = async (itemIds: number[]) => {
    const response = await api(request).put(`${base}/cases/${box}/contents`, { itemIds, sealed: false });
    expect(response.status()).toBe(200);
    return ((await response.json()) as { items: { id: number }[] }).items.map((i) => i.id);
  };

  expect(await put([item])).toEqual([item]);
  expect(await put([])).toEqual([]);
});

// Scenarios 257, 258 and 263 to 267: a case is defined, filled by button and by dragging, sealed, and its dimensions are its own.
for (const width of [375, 768, 1280]) {
  test(`a case is defined, filled, resized and sealed at ${width}px`, async ({ page, request }) => {
    const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
    const get = async <T>(path: string) => (await (await api(request).get(path)).json()) as T;
    const types = await get<{ id: number; name: string }[]>('/item-types');
    const shelf = (await get<{ id: number; code: string; name: string }[]>(`${base}/locations`)).find((l) => l.code === 'DROHQ')!;
    const stamp = `CD${width}-${Date.now()}`;
    const add = async (number: string, type: string) =>
      expect((await api(request).post(`${base}/inventory`, { itemNumber: number, itemTypeId: types.find((t) => t.name === type)!.id, description: number, locationId: shelf.id })).status()).toBe(201);
    await add(`${stamp}-A`, 'BAR');
    await add(`${stamp}-B`, 'BAR');
    await add(`${stamp}-S`, 'CASE-VZN');

    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'DrUser');
    await page.goto('/inventory');
    await page.getByRole('button', { name: 'New case' }).click();
    await page.getByRole('textbox', { name: 'Item number' }).fill(`${stamp}-C`);
    await page.getByRole('combobox', { name: 'Case type' }).click();
    await page.getByRole('option', { name: /CASE-BOX/ }).click();
    await expect(page.getByLabel('Length (inches)')).toHaveValue('18');
    await page.getByLabel('Length (inches)').fill('24');
    await page.getByRole('combobox', { name: 'Location' }).click();
    await page.getByRole('option', { name: new RegExp(shelf.name) }).click();
    await page.screenshot({ path: `test-results/case-new-${width}.png` });
    await page.getByRole('button', { name: 'Save' }).click();

    // Saving goes straight to the case, to put things in it.
    await expect(page.getByText('Nothing is in this case.')).toBeVisible();
    await expect(page.getByText('Dimensions: 24 × 14 × 12 in')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Seal this case' })).toHaveCount(0);
    const inside = page.getByRole('region', { name: `In ${stamp}-C` });
    await page.getByLabel('Find an item or case').fill(stamp);
    await page.getByRole('checkbox', { name: new RegExp(`${stamp}-A`) }).check();
    await page.getByRole('button', { name: 'Add 1 to case' }).click();
    await expect(inside.getByRole('list', { name: `Items in ${stamp}-C` })).toContainText(`${stamp}-A`);
    if (width >= 1280) await page.getByRole('listitem').filter({ hasText: `${stamp}-B` }).dragTo(inside);
    else {
      await page.getByRole('checkbox', { name: new RegExp(`${stamp}-B`) }).check();
      await page.getByRole('button', { name: 'Add 1 to case' }).click();
    }
    await expect(inside.getByRole('list', { name: `Items in ${stamp}-C` })).toContainText(`${stamp}-B`);
    await page.getByRole('checkbox', { name: new RegExp(`${stamp}-S`) }).check();
    await page.getByRole('button', { name: 'Add 1 to case' }).click();
    await expect(inside.getByRole('list', { name: `Cases in ${stamp}-C` })).toContainText(`${stamp}-S`);

    await page.getByRole('button', { name: 'Change dimensions' }).click();
    await page.getByLabel('Height (inches)').fill('13.5');
    await page.getByRole('button', { name: 'Save dimensions' }).click();
    await expect(page.getByText('Dimensions: 24 × 14 × 13.5 in')).toBeVisible();
    await page.getByRole('button', { name: 'Seal this case' }).click();
    await expect(page.getByText(/Seal: Sealed\./)).toBeVisible();
    await page.screenshot({ path: `test-results/case-fill-${width}.png` });
    const overflow = await page.getByRole('dialog').evaluate((d) => d.scrollWidth - d.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const [saved] = await get<{ lengthInches: number; heightInches: number; childCount: number }[]>(`${base}/inventory?q=${stamp}-C`);
    expect(saved).toMatchObject({ lengthInches: 24, heightInches: 13.5, childCount: 3 });
    const box = (await get<{ name: string; lengthInches: number }[]>('/item-types')).find((t) => t.name === 'CASE-BOX')!;
    expect(box.lengthInches).toBe(18);
  });
}

// Scenario 260.
test("another DR's case and national equipment are not a DR user's to resize", async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const id = (number: string) => drs.find((d) => d.drNumber === number)!.id;
  const [national] = (await (await api(request).get(`/disaster-responses/${id('466-22')}/inventory?q=RTV-C01`)).json()) as { id: number }[];
  const size = { lengthInches: 9, widthInches: 9, heightInches: 9 };
  expect((await api(request, 'DrUser').put(`/disaster-responses/${id('466-22')}/cases/${national.id}/size`, size)).status()).toBe(403);
  expect((await api(request, 'DrUser').put(`/disaster-responses/${id('512-27')}/cases/${national.id}/size`, size)).status()).toBe(404);
  expect((await api(request, 'Viewer').put(`/disaster-responses/${id('466-22')}/cases/${national.id}/size`, size)).status()).toBe(403);
});
