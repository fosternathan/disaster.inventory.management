import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 162 to 164 in docs/test-scenarios.md, on the seeded tornado DR.
test.describe('Reports', () => {
  test('every report answers on SQL Server, and a DR user has none', async ({ request }) => {
    const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}/reports`;
    for (const key of ['dashboard', 'inventory', 'by-type', 'cases', 'issued', 'history', 'movements', 'situation', 'maintenance', 'missing', 'staff', 'lodging', 'vehicles']) {
      expect((await api(request).get(`${base}/${key}`)).status(), key).toBe(200);
      expect((await api(request, 'DrUser').get(`${base}/${key}`)).status(), key).toBe(403);
    }
  });

  // Scenarios 194 and 195.
  test('a report downloads as a PDF', async ({ page }) => {
    await actAs(page, 'Admin');
    await page.goto('/reports');
    await expect(page.getByRole('heading', { name: 'Inventory', exact: true })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    expect((await download).suggestedFilename()).toBe('inventory-report.pdf');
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

// Scenario 179 in docs/test-scenarios.md.
test('the DR report lists equipment and staff dates and keeps its notes', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
  const notes = `E2E note ${Date.now()}`;
  expect((await api(request).put(`${base}/reports/summary/notes`, { notes })).status()).toBe(204);
  const summary = (await (await api(request).get(`${base}/reports/summary`)).json()) as { notes: string; equipment: { rows: string[][] }; staff: { columns: string[] } };
  expect(summary.notes).toBe(notes);
  expect(summary.equipment.rows.length).toBeGreaterThan(0);
  expect(summary.staff.columns).toContain('End date');
});
