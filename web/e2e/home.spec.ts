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
    await expect(page.getByRole('row', { name: /Equipment categories and tiles/ })).toContainText('on the dashboard');
    await page.screenshot({ path: `test-results/settings-grid-${width}.png`, fullPage: true });
    // A narrower phone too, which also leaves room for wider fonts.
    for (const w of width === 375 ? [320, 360, width] : [width]) {
      await page.setViewportSize({ width: w, height: 900 });
      const account = (await page.getByRole('button', { name: /^Account menu/ }).boundingBox())!;
      expect(account.x + account.width).toBeLessThanOrEqual(w);
    }
    await page.getByRole('button', { name: 'Open Equipment categories and tiles' }).click();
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

// Scenarios 213 and 214: Full Access made DR only is held to its DR, at the API and on the screens.
// Scenario 216
test('an added role is made, given to a person, and holds them to it', async ({ page, request }) => {
  const name = `Site Lead ${Date.now()}`;
  const email = `lead-${Date.now()}@example.org`;
  await page.setViewportSize({ width: 1280, height: 900 });
  await actAs(page, 'Admin');
  await page.goto('/users');
  await page.getByRole('tab', { name: 'Roles' }).click();
  await page.getByRole('button', { name: 'Add Role' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /^Name/ }).fill(name);
  await dialog.getByRole('combobox', { name: 'Works like' }).click();
  await page.getByRole('option', { name: 'Full Access' }).click();
  await dialog.getByRole('switch', { name: 'DR only' }).click();
  await expect(dialog.getByRole('switch', { name: 'DR only' })).toBeChecked();
  await page.screenshot({ path: 'test-results/added-role.png' });
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 812 });
    const last = (await dialog.getByRole('checkbox', { name: 'Delete on Inventory', exact: true }).boundingBox())!;
    expect(last.x + last.width).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/added-role-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await dialog.getByRole('button', { name: 'Add Role' }).click();
  await expect(page.getByText(`${name} was added.`)).toBeVisible();
  const saved = ((await (await api(request).get('/roles')).json()) as { name: string; drOnly: boolean; worksLike: string }[]).find((r) => r.name === name)!;
  expect([saved.drOnly, saved.worksLike]).toEqual([true, 'FullAccess']);

  await page.getByRole('tab', { name: 'Users' }).click();
  await page.getByRole('button', { name: 'Add User' }).click();
  await dialog.getByRole('textbox', { name: 'Email' }).fill(email);
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Lee Lead');
  await dialog.getByRole('combobox', { name: 'Role' }).click();
  await page.getByRole('option', { name }).click();
  await page.screenshot({ path: 'test-results/added-role-user.png' });
  await dialog.getByRole('checkbox', { name: 'Send an invitation email' }).uncheck();
  await dialog.getByRole('button', { name: 'Add User' }).click();
  await expect(page.getByRole('row', { name: new RegExp(email) })).toContainText(name);

  // The sample person in an added role: one DR, only the screens ticked for it, and reading only.
  const drs = (await (await api(request, 'DR Reporter').get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  expect(drs.map((d) => d.drNumber)).toEqual(['466-22']);
  expect((await api(request, 'DR Reporter').get(`/disaster-responses/${drs[0].id}/shipments`)).status()).toBe(403);
  expect((await api(request, 'DR Reporter').get('/users')).status()).toBe(403);
  const theirs = await page.context().browser()!.newPage();
  await actAs(theirs, 'DR Reporter');
  await theirs.goto('/');
  await expect(theirs.getByRole('group', { name: 'Disaster Response', exact: true })).toContainText('466-22');
  await expect(theirs.getByRole('link', { name: 'Inventory' })).toBeVisible();
  await expect(theirs.getByRole('link', { name: 'Staff' })).toHaveCount(0);
  await theirs.getByRole('button', { name: /^Account menu/ }).click();
  await expect(theirs.getByText(/^DR Reporter ·/)).toBeVisible();
  await theirs.close();
});

test('a role made DR only reaches only its own DR', async ({ page, request }) => {
  const roles = (await (await api(request).get('/roles')).json()) as { id: number; name: string }[];
  const full = roles.find((r) => r.name === 'FullAccess')!;
  const set = async (drOnly: boolean) => expect((await api(request).put(`/roles/${full.id}`, { drOnly })).status()).toBe(200);
  const reach = async () => ((await (await api(request, 'FullAccess').get('/disaster-responses')).json()) as { drNumber: string }[]).map((d) => d.drNumber);
  const all = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const other = all.find((d) => d.drNumber === '512-27')!.id;

  await page.setViewportSize({ width: 1280, height: 900 });
  await actAs(page, 'Admin');
  await page.goto('/users');
  await page.getByRole('tab', { name: 'Roles' }).click();
  await page.getByRole('button', { name: 'Edit FullAccess' }).click();
  await page.getByRole('switch', { name: 'DR only' }).click();
  await page.screenshot({ path: 'test-results/dr-only-role.png' });
  try {
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('FullAccess was saved.')).toBeVisible();
    expect(await reach()).toEqual(['466-22']);
    expect((await api(request, 'FullAccess').get(`/disaster-responses/${other}/inventory`)).status()).toBe(404);
    expect((await api(request, 'FullAccess').get('/missing-stock')).status()).toBe(403);

    const theirs = await page.context().browser()!.newPage();
    await actAs(theirs, 'FullAccess');
    await theirs.goto('/');
    await expect(theirs.getByRole('group', { name: 'Disaster Response', exact: true })).toContainText('466-22');
    await expect(theirs.getByRole('combobox')).toHaveCount(0);
    await expect(theirs.getByRole('link', { name: 'Staff' })).toBeVisible(); // still Full Access otherwise
    await expect(theirs.getByRole('link', { name: 'Missing Stock' })).toHaveCount(0);
    await theirs.close();
  } finally {
    await set(false);
  }
  expect((await reach()).length).toBeGreaterThan(1);
});
