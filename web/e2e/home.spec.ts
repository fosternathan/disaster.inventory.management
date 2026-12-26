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
  await page.getByRole('button', { name: 'Item colours and restock levels' }).click();
  await expect(page.getByRole('dialog', { name: 'Item colours and restock levels' })).toBeVisible();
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
