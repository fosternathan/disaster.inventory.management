import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 162 to 164 in docs/test-scenarios.md, on the seeded tornado DR.
test.describe('Reports', () => {
  test('every report answers on SQL Server, and a DR user has none', async ({ request }) => {
    const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}/reports`;
    for (const key of ['dashboard', 'inventory', 'by-type', 'cases', 'issued', 'history', 'movements', 'situation']) {
      expect((await api(request).get(`${base}/${key}`)).status(), key).toBe(200);
      expect((await api(request, 'DrUser').get(`${base}/${key}`)).status(), key).toBe(403);
    }
  });

  for (const width of [375, 768, 1280]) {
    test(`the dashboard and a report show at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'Admin');
      await page.goto('/reports');
      await expect(page.getByRole('group', { name: 'In stock' })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Report' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});
