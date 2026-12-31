import { expect, test, type APIRequestContext } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 320 to 324 in docs/test-scenarios.md: default accessories of an item type, and the items that start with them.
interface Type { id: number; name: string; defaultAccessories: string }
interface Item { id: number; itemNumber: string; accessories: string }

async function setup(request: APIRequestContext) {
  const get = async <T>(path: string) => (await (await api(request).get(path)).json()) as T;
  const dr = (await get<{ id: number; drNumber: string }[]>('/disaster-responses')).find((d) => d.drNumber === '466-22')!.id;
  const base = `/disaster-responses/${dr}`;
  const hq = (await get<{ id: number; code: string }[]>(`${base}/locations`)).find((l) => l.code === 'DROHQ')!.id;
  const type = async (name: string) => (await get<Type[]>('/item-types')).find((t) => t.name === name)!;
  const item = async (number: string) => (await get<Item[]>(`${base}/inventory?q=${number}`))[0];
  return { base, hq, type, item };
}

test('default accessories go to new items only, and only an admin sets them', async ({ request }) => {
  const s = await setup(request);
  const camera = await s.type('CAM-WEB');
  const set = (accessories: string[], role: 'Admin' | 'DrUser' | 'FullAccess' = 'Admin') => api(request, role).put(`/item-types/${camera.id}/accessories`, { accessories });
  const stamp = `ACC-${Date.now()}`;
  const add = (number: string, more: object = {}) => api(request, 'DrUser').post(`${s.base}/inventory`, { itemNumber: number, itemTypeId: camera.id, locationId: s.hq, ...more });
  try {
    expect((await set(['USB Cable'])).status()).toBe(204);
    for (const role of ['DrUser', 'FullAccess'] as const) expect((await set([], role)).status()).toBe(403);
    expect((await add(`${stamp}-1`)).status()).toBe(201);
    expect((await add(`${stamp}-2`, { accessories: 'Battery' })).status()).toBe(201);
    expect((await set(['Case'])).status()).toBe(204);

    expect((await s.item(`${stamp}-1`)).accessories).toBe('USB Cable');
    expect((await s.item(`${stamp}-2`)).accessories).toBe('Battery');
  } finally {
    await set(camera.defaultAccessories ? camera.defaultAccessories.split(', ') : []);
  }
});

for (const width of [375, 768, 1280]) {
  test(`an admin sets default accessories and a new item starts with them at ${width}px`, async ({ page, request }) => {
    const s = await setup(request);
    const scanner = await s.type('BAR');
    const clear = () => api(request).put(`/item-types/${scanner.id}/accessories`, { accessories: [] }); // as in the sample data
    await clear();
    const number = `ACC${width}-${Date.now()}`;
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    try {
      await page.goto('/case-contents');
      await page.getByRole('button', { name: 'Default accessories for BAR', exact: true }).click();
      const types = page.getByRole('dialog');
      await types.getByRole('checkbox', { name: 'Battery', exact: true }).check();
      await types.getByText('USB Cable', { exact: true }).click(); // the name, not the box
      await page.screenshot({ path: `test-results/default-accessories-${width}.png` });
      await types.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(types).toHaveCount(0);

      await page.goto('/inventory');
      await page.getByRole('button', { name: 'New item', exact: true }).click();
      const form = page.getByRole('dialog');
      await form.getByLabel('Item number').fill(number);
      const type = form.getByRole('combobox', { name: 'Type' });
      await type.click();
      await type.fill('BAR');
      await page.getByRole('option', { name: /^BAR –/ }).click();
      await expect(type).toHaveValue('BAR');
      await expect(form.getByRole('checkbox', { name: 'Battery', exact: true })).toBeChecked();
      await expect(form.getByRole('checkbox', { name: 'Mouse', exact: true })).not.toBeChecked();
      await form.getByRole('checkbox', { name: 'USB Cable', exact: true }).uncheck();
      await page.screenshot({ path: `test-results/new-item-accessories-${width}.png` });
      await form.getByRole('combobox', { name: /^Location/ }).click();
      await page.getByRole('option', { name: /^DROHQ/ }).click();
      await form.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(form).toHaveCount(0);

      expect((await s.item(number)).accessories).toBe('Battery');
      expect((await s.type('BAR')).defaultAccessories).toBe('USB Cable, Battery'); // in the order of the list
    } finally {
      await clear();
    }
  });
}

test('the usual accessories are offered on an item that lacks some', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/inventory');
  await page.getByRole('button', { name: 'Edit E547-0002', exact: true }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByRole('checkbox', { name: 'Keyboard', exact: true })).toBeChecked();
  await expect(form.getByRole('checkbox', { name: 'Mouse', exact: true })).not.toBeChecked();
  await form.getByRole('button', { name: 'Tick the usual ones for LT-E5470' }).click();
  await expect(form.getByRole('checkbox', { name: 'Mouse', exact: true })).toBeChecked();
  await expect(form.getByRole('checkbox', { name: 'Keyboard', exact: true })).toBeChecked();
  await form.getByRole('button', { name: 'Cancel' }).click();
});
