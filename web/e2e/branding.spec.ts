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
