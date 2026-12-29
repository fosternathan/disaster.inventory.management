import { expect, test } from '@playwright/test';
import { actAs } from './helpers';

// Scenario 113 in docs/test-scenarios.md.
test('the header shows the inventory logo and the app icons load', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/shipping-receiving');
  const logo = page.getByAltText('Logo').first();
  await expect(logo).toHaveAttribute('src', '/logo.svg');
  expect(await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  for (const [path, type] of [['/logo.svg', 'svg'], ['/favicon.svg', 'svg'], ['/apple-touch-icon.png', 'png'], ['/icon-192.png', 'png'], ['/icon-512.png', 'png'], ['/icon-maskable-512.png', 'png']]) {
    const response = await page.request.get(path);
    expect(response.headers()['content-type'], path).toContain(type);
  }
});

// Scenario 215
test('the logo has its own page, opened from the settings grid', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Open Header logo' }).click();
  await expect(page).toHaveURL(/settings\/logo$/);
  await expect(page.getByRole('button', { name: 'Upload logo' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click(); // the way back
  await expect(page.getByRole('table', { name: 'Application settings' })).toBeVisible();

  await actAs(page, 'FullAccess');
  await page.goto('/settings/logo');
  await expect(page.getByRole('button', { name: 'Upload logo' })).toHaveCount(0);
});

for (const width of [375, 768, 1280]) {
  // Scenario 215
  test(`names and color have their own page, opened from the settings grid, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/settings');
    await expect(page.getByRole('row', { name: /Names and color/ })).toContainText('built-in color');
    await expect(page.getByRole('button', { name: 'Save names and color' })).toHaveCount(0);
    await page.screenshot({ path: `test-results/settings-${width}.png` });
    await page.getByRole('button', { name: 'Open Names and color' }).click();
    await expect(page).toHaveURL(/settings\/names$/);
    await expect(page.getByRole('button', { name: 'Save names and color' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Color', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/names-${width}.png` });
  });
}
