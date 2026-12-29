import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 173, 174, 177 and 172 in docs/test-scenarios.md.
test('the home dashboard lists DRs and warehouses, and locations are a tree', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 650 });
  await actAs(page, 'Admin');
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'DR 466-22' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Warehouses' })).toBeVisible();
  await page.screenshot({ path: 'test-results/home-dashboard.png' });

  await page.getByRole('button', { name: 'Open the inventory of DR 466-22' }).click();
  await expect(page).toHaveURL(/inventory/);
  await page.goto('/locations');
  await expect(page.getByText('Not on a DR').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Hide the locations in DR 466-22/ })).toBeVisible();
});

// Scenario 212
for (const width of [375, 768, 1280]) {
  test(`a DR user sees their DR's name in the header and nothing to choose at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await actAs(page, 'DrUser');
    await page.goto('/');
    await expect(page.getByRole('group', { name: 'DR 466-22' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Disaster Response', exact: true })).toContainText('466-22');
    await expect(page.getByRole('combobox')).toHaveCount(0);
    await expect(page.getByRole('group', { name: /^DR / })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const account = (await page.getByRole('button', { name: /^Account menu/ }).boundingBox())!;
    expect(account.x + account.width).toBeLessThanOrEqual(width); // the name does not push it off the screen
    await page.screenshot({ path: `test-results/dr-user-home-${width}.png` });
  });
}

test('an Admin acting as a DR user is held to the DR they last chose', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Disaster Response' }).click();
  await page.getByRole('option', { name: /512-27/ }).click();
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('menuitemradio', { name: 'DR User' }).click();
  await expect(page.getByRole('group', { name: 'Disaster Response', exact: true })).toContainText('512-27');
  await expect(page.getByRole('group', { name: /^DR / })).toHaveCount(1);
});

test('a DR user has no warehouses on the dashboard', async ({ request }) => {
  const overview = (await (await api(request, 'DrUser').get('/overview')).json()) as { warehouses: unknown[] };
  expect(overview.warehouses).toEqual([]);
});

// The long edit screens keep their buttons on a short window.
for (const [width, height] of [[1366, 650], [375, 740]]) {
  test(`edit screens fit a ${width} by ${height} window`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await actAs(page, 'Admin');
    for (const [path, open] of [['/inventory', 'New item'], ['/disaster-responses', 'New Disaster Response'], ['/staff', 'New person']]) {
      await page.goto(path);
      if (path !== '/disaster-responses') {
        await page.getByRole('combobox', { name: 'Disaster Response' }).click();
        await page.getByRole('option', { name: /466-22/ }).click();
      }
      await page.getByRole('button', { name: open }).click();
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeInViewport();
      await page.screenshot({ path: `test-results/dialog${path.replace('/', '-')}-${width}.png` });
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    }
  });
}

// Scenarios 185 and 186: the laptop type is watched in the sample data.
test('the dashboard flags low stock of a watched type', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/');
  const watched = page.getByRole('list', { name: 'Watched equipment of DR 466-22' });
  await expect(watched).toContainText('Restock: below 100');
  await page.getByRole('button', { name: 'Item colors and restock levels' }).click();
  await expect(page.getByRole('dialog', { name: 'Item colors and restock levels' })).toBeVisible();
});

// Scenarios 206 to 209 and 217: tiles by kind of equipment, their settings, and the filter by Disaster Response.
for (const width of [375, 768, 1280]) {
  test(`the dashboard and SitRep tiles fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/');
    const tiles = page.getByRole('list', { name: 'Equipment tiles of DR 466-22' });
    await expect(tiles.getByRole('listitem').filter({ hasText: 'Laptops' })).toContainText('Below 100');
    await expect(page.getByRole('group', { name: 'DR 301-26' })).toHaveCount(0); // closed
    const shelf = page.getByRole('list', { name: /^Equipment tiles of .*Logistics/ }); // scenario 211
    await expect(shelf.getByRole('listitem').filter({ hasText: 'Laptops' })).toContainText('Below 100');
    await expect(shelf).not.toContainText('issued');
    await expect(tiles.getByRole('listitem').filter({ hasText: 'Printers' })).toContainText('Ample');
    await expect(tiles.getByRole('listitem').filter({ hasText: 'Tablets' })).toContainText('Ample');
    await expect(tiles.getByRole('listitem').filter({ hasText: 'Radios' })).toContainText('Out of stock');
    await expect(shelf.getByRole('listitem').filter({ hasText: 'Radios' })).toContainText('1'); // scenario 217: it went back there
    await expect(shelf.getByRole('listitem').filter({ hasText: 'Satellites' })).toHaveCount(1);
    await expect(tiles.getByRole('listitem').filter({ hasText: 'Satellites' })).toHaveCount(0); // never on this DR
    await expect(tiles.getByRole('listitem').filter({ hasText: 'GPS' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/tiles-home-${width}.png` });

    await page.getByRole('combobox', { name: 'Show' }).click();
    await page.getByRole('option', { name: /466-22/ }).click();
    await expect(page.getByRole('group', { name: /^DR / })).toHaveCount(1);
    await page.getByRole('combobox', { name: 'Show' }).click();
    await page.getByRole('option', { name: 'All Disaster Responses' }).click();
    await expect(page.getByRole('group', { name: /^DR / })).not.toHaveCount(1);

    await page.goto('/sitreps');
    await page.getByRole('combobox', { name: 'Disaster Response' }).click();
    await page.getByRole('option', { name: /466-22/ }).click();
    const now = page.getByRole('list', { name: 'Equipment now' });
    await expect(now.getByRole('listitem').filter({ hasText: 'GPS' })).toBeVisible();
    await expect(now.getByRole('listitem').filter({ hasText: 'Radios' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/tiles-sitreps-${width}.png` });

    await page.goto('/settings');
    await expect(page.getByRole('row', { name: /Dashboard and SitRep tiles/ })).toContainText('on the dashboard');
    await page.screenshot({ path: `test-results/settings-grid-${width}.png`, fullPage: true });
    // A narrower phone too, which also leaves room for wider fonts.
    for (const w of width === 375 ? [320, 360, width] : [width]) {
      await page.setViewportSize({ width: w, height: 900 });
      const account = (await page.getByRole('button', { name: /^Account menu/ }).boundingBox())!;
      expect(account.x + account.width).toBeLessThanOrEqual(w);
    }
    await page.getByRole('button', { name: 'Open Dashboard and SitRep tiles' }).click();
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeInViewport(); // the page opens at its top
    await expect(page.getByRole('group', { name: 'Laptops' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/tiles-settings-${width}.png`, fullPage: true });
  });
}

test('an Admin sets a tile in Settings and the dashboard follows; others cannot', async ({ page, request }) => {
  const groups = (await (await api(request).get('/item-groups')).json()) as { id: number; name: string; showOnDashboard: boolean; showOnSitrep: boolean; levels: unknown[] }[];
  const tablets = groups.find((g) => g.name === 'Tablets')!;
  expect((await api(request, 'FullAccess').put(`/item-groups/${tablets.id}/tile`, tablets)).status()).toBe(403);
  expect((await api(request, 'Viewer').get('/item-groups')).status()).toBe(403);
  await actAs(page, 'Admin');
  await page.goto('/settings/tiles');
  try {
    const row = page.getByRole('group', { name: 'Tablets' });
    await row.getByRole('button', { name: 'Add a level' }).click();
    await row.getByRole('spinbutton', { name: 'Level 1: fewer than' }).fill('9000');
    await row.getByRole('button', { name: 'Save' }).click();
    await expect(row.getByText('Saved.')).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('list', { name: 'Equipment tiles of DR 466-22' }).getByRole('listitem').filter({ hasText: 'Tablets' })).toContainText('Below 9000');
  } finally {
    expect((await api(request).put(`/item-groups/${tablets.id}/tile`, tablets)).status()).toBe(204);
  }
});

// Scenarios 189 and 190: notes on an item and the notification bell.
test('the bell lists notifications, and a note can be written on an item', async ({ page, request }) => {
  await actAs(page, 'Admin');
  await page.goto('/');
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await expect(page.getByRole('list', { name: 'Notifications' })).toContainText('Welcome to DR 466-22');

  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const dr = drs.find((d) => d.drNumber === '466-22')!.id;
  const items = (await (await api(request).get(`/disaster-responses/${dr}/inventory`)).json()) as { id: number }[];
  const path = `/disaster-responses/${dr}/inventory/${items[0].id}`;
  expect((await api(request).post(`${path}/notes`, { text: 'Checked by the e2e run' })).status()).toBe(204);
  expect(((await (await api(request).get(`${path}/notes`)).json()) as { text: string }[]).map((n) => n.text)).toContain('Checked by the e2e run');
  expect((await api(request).get(`${path}/history/places`)).status()).toBe(200);
});

// Scenarios 192 and 193: what is ticked for a role holds at the API.
test('unticking a permission refuses it for that role only', async ({ request }) => {
  const roles = (await (await api(request).get('/roles')).json()) as { id: number; name: string; access: Record<string, string> }[];
  const full = roles.find((r) => r.name === 'FullAccess')!;
  const save = async (reports: string) => {
    const put = await api(request).put(`/roles/${full.id}`, { access: { ...full.access, reports } });
    expect(put.status()).toBe(200);
  };
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const path = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}/reports/summary`;
  await save('None');
  try {
    expect((await api(request, 'FullAccess').get(path)).status()).toBe(403);
    expect((await api(request).get(path)).status()).toBe(200);
  } finally {
    await save(full.access.reports);
  }
  expect((await api(request, 'FullAccess').get(path)).status()).toBe(200);
});
