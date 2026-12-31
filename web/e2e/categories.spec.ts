import { expect, test, type APIRequestContext } from '@playwright/test';
import { actAs, api } from './helpers';

interface Category { id: number; name: string }
interface Lookup { id: number; category: string; name: string }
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

// Scenario 296.
for (const width of [1280, 768, 375]) {
  test(`an Admin adds and removes an equipment category under Lookups at ${width}px`, async ({ page, request }) => {
    const name = `E2E lookup category ${width}`;
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/lookups');
    try {
      await page.getByRole('button', { name: 'New Lookup Value' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox', { name: /^Lookup/ }).click();
      await page.getByRole('option', { name: 'Equipment Category' }).click();
      await dialog.getByRole('textbox', { name: /^Name/ }).fill(name);
      await page.screenshot({ path: `test-results/lookup-category-new-${width}.png` });
      await dialog.getByRole('button', { name: 'Create' }).click();
      await expect(dialog).toHaveCount(0);
      expect((await categories(request)).map((c) => c.name)).toContain(name);
      await page.getByRole('button', { name: `Items in ${name}` }).click();
      await expect(page.getByRole('dialog')).toContainText('Nothing is in this category yet.');
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
      await page.getByRole('button', { name: `Remove ${name}` }).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/lookup-categories-${width}.png` });
      await page.getByRole('button', { name: `Remove ${name}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect((await categories(request)).map((c) => c.name)).not.toContain(name);
    } finally {
      const left = (await categories(request)).find((c) => c.name === name);
      if (left) await api(request).delete(`/item-groups/${left.id}`);
    }
  });
}

// Scenarios 297 and 298.
for (const width of [1280, 768, 375]) {
  test(`an Admin changes the order of a list and of the categories at ${width}px`, async ({ page, request }) => {
    const accessories = async () => ((await (await api(request).get('/lookups?includeInactive=true')).json()) as Lookup[]).filter((l) => l.category === 'Accessory');
    const listBefore = await accessories();
    const groupsBefore = await categories(request);
    const last = listBefore[listBefore.length - 1];
    const drones = groupsBefore.find((g) => g.name === 'Drones')!;
    const above = groupsBefore[groupsBefore.indexOf(drones) - 1];
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/lookups');
    try {
      const dialog = page.getByRole('dialog');
      const choose = async (list: string) => {
        await page.getByRole('button', { name: 'Change order' }).click();
        await dialog.getByRole('combobox', { name: 'Lookup' }).click();
        await page.getByRole('option', { name: list, exact: true }).click();
      };
      await choose('Accessory');
      for (let i = 1; i < listBefore.length; i++) await dialog.getByRole('button', { name: `Move ${last.name} up`, exact: true }).click();
      await dialog.getByRole('button', { name: 'Save order' }).click();
      await expect(dialog).toHaveCount(0);
      // What the item screen offers follows.
      expect(((await (await api(request).get('/accessories')).json()) as string[])[0]).toBe(last.name);

      await choose('Equipment Category');
      await dialog.getByRole('button', { name: 'Move Drones up', exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/lookup-order-${width}.png` });
      await dialog.getByRole('button', { name: 'Save order' }).click();
      await expect(dialog).toHaveCount(0);
      await page.screenshot({ path: `test-results/lookup-order-page-${width}.png` });
      await page.goto('/settings/tiles');
      await expect(page.getByRole('group', { name: 'Drones' })).toBeVisible();
      const shown = await page.getByRole('group').evaluateAll((all) => all.map((g) => g.getAttribute('aria-label')));
      expect(shown.indexOf('Drones')).toBeLessThan(shown.indexOf(above.name));
      for (const role of ['FullAccess', 'Logistics', 'Viewer', 'DrUser'] as const) {
        expect((await api(request, role).put('/item-groups/order', { ids: [] })).status(), role).toBe(403);
        expect((await api(request, role).put('/lookups/order', { category: 'Accessory', ids: [] })).status(), role).toBe(403);
      }
    } finally {
      await api(request).put('/lookups/order', { category: 'Accessory', ids: listBefore.map((l) => l.id) });
      await api(request).put('/item-groups/order', { ids: groupsBefore.map((g) => g.id) });
    }
  });
}
