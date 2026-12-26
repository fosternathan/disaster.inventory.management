import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenario 196 in docs/test-scenarios.md. It renames the whole app, so it puts the defaults back.
test('an installation renames the app, a menu entry and a word', async ({ page, request }) => {
  const none = { appName: '', shortName: '', color: '', menu: {}, terms: [] };
  try {
    const put = await api(request).put('/branding/customization', { ...none, appName: 'County Gear', menu: { '/inventory': 'Gear' }, terms: [{ from: 'Case', to: 'Kit' }] });
    expect(put.status()).toBe(200);
    expect((await api(request, 'FullAccess').put('/branding/customization', none)).status()).toBe(403);
    await actAs(page, 'Admin');
    await page.goto('/inventory');
    await expect(page.getByText('County Gear')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Gear', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Kit Contents' })).toBeVisible();
    await expect(page).toHaveTitle('County Gear');
  } finally {
    await api(request).put('/branding/customization', none);
  }
});
