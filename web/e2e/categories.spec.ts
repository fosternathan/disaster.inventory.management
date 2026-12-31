import { expect, test, type APIRequestContext } from '@playwright/test';
import { actAs, api } from './helpers';

interface Category { id: number; name: string }
interface ItemType { id: number; name: string; itemGroupId: number; itemGroupName: string }

const categories = async (request: APIRequestContext) => (await (await api(request).get('/item-groups')).json()) as Category[];
const itemType = async (request: APIRequestContext, name: string) =>
  ((await (await api(request).get('/item-types')).json()) as ItemType[]).find((t) => t.name === name)!;

// Scenarios 290, 291 and 293 in docs/test-scenarios.md.
for (const width of [1280, 768, 375]) {
  test(`an Admin adds a category, puts an item type in it and removes it at ${width}px`, async ({ page, request }) => {
    const name = `E2E category ${width}`; // the same name every run: a removed category comes back rather than piling up
    const before = await itemType(request, 'VSAT');
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/settings/tiles');
    try {
      await page.getByRole('textbox', { name: 'New category' }).fill(name);
      await page.getByRole('button', { name: 'Add category' }).click();
      const row = page.getByRole('group', { name, exact: true });
      await row.getByRole('button', { name: 'Items (0)' }).click();
      const items = page.getByRole('dialog');
      await expect(items).toContainText('Nothing is in this category yet.');
      await items.getByRole('textbox', { name: 'Find an item type to add' }).fill('vsat');
      await items.getByRole('checkbox', { name: /^VSAT/ }).check();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/category-items-${width}.png` });
      await items.getByRole('button', { name: 'Add 1 item type' }).click();
      await expect(row.getByRole('button', { name: 'Items (1)' })).toBeVisible();
      expect((await itemType(request, 'VSAT')).itemGroupName).toBe(name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/categories-${width}.png` });

      await row.getByRole('button', { name: `Remove ${name}` }).click();
      const remove = page.getByRole('dialog');
      await expect(remove.getByRole('button', { name: 'Remove', exact: true })).toBeDisabled();
      await remove.getByRole('combobox').click();
      await page.getByRole('option', { name: before.itemGroupName, exact: true }).click();
      await page.screenshot({ path: `test-results/category-remove-${width}.png` });
      await remove.getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0); // it closes once the category is gone
      await expect(row).toHaveCount(0);
      expect((await itemType(request, 'VSAT')).itemGroupName).toBe(before.itemGroupName);
    } finally {
      // Whatever happened above, the item type goes back and the category goes.
      await api(request).post(`/item-groups/${before.itemGroupId}/item-types`, { itemTypeIds: [before.id] });
      const left = (await categories(request)).find((c) => c.name === name);
      if (left) await api(request).delete(`/item-groups/${left.id}`);
    }
  });
}

// Scenarios 292 and 295.
test('the sample categories are listed, and only an Admin can change categories', async ({ page, request }) => {
  await actAs(page, 'Admin');
  await page.goto('/settings/tiles');
  await expect(page.getByRole('group', { name: 'Projectors' }).getByRole('button', { name: 'Items (1)' })).toBeVisible();
  await page.getByRole('group', { name: 'Drones' }).getByRole('button', { name: 'Remove Drones' }).click();
  await expect(page.getByRole('dialog')).toContainText('Nothing is in it.');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

  const drones = (await categories(request)).find((c) => c.name === 'Drones')!;
  const projector = await itemType(request, 'PROJ');
  for (const role of ['FullAccess', 'Logistics', 'Viewer', 'DrUser'] as const) {
    expect((await api(request, role).post('/item-groups', { name: 'E2E refused' })).status(), role).toBe(403);
    expect((await api(request, role).post(`/item-groups/${drones.id}/item-types`, { itemTypeIds: [projector.id] })).status(), role).toBe(403);
    expect((await api(request, role).delete(`/item-groups/${drones.id}`)).status(), role).toBe(403);
  }
  expect((await api(request).delete(`/item-groups/${projector.itemGroupId}`)).status()).toBe(409); // still in use
});
