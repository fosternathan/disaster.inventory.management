import { expect, test } from '@playwright/test';
import { API_URL, ROLE_EMAILS, sessionFor } from './helpers';

// Scenarios 248 and 249 in docs/test-scenarios.md. The run has no mailbox, so the two emailed-code calls are answered here with a
// real session for the sample viewer; how long the server keeps a session is covered by EmailSignInTests and ApiPipelineTests.
for (const remember of [true, false]) {
  for (const width of [375, 768, 1280]) {
    test(`closing the browser signs out and ${remember ? 'fills in the remembered' : 'forgets the'} email address at ${width}px`, async ({ browser, request }) => {
      const token = await sessionFor(request, 'Viewer');
      const viewport = { width, height: 800 };
      const first = await browser.newContext({ viewport });
      const page = await first.newPage();
      await page.route(`${API_URL}/auth/email/code`, (route) => route.fulfill({ status: 202, json: {}, headers: { 'access-control-allow-origin': '*' } }));
      await page.route(`${API_URL}/auth/email/sign-in`, (route) => route.fulfill({ json: { token }, headers: { 'access-control-allow-origin': '*' } }));

      await page.goto('/');
      await page.getByLabel('Email address', { exact: false }).and(page.getByRole('textbox')).fill(ROLE_EMAILS.Viewer);
      const box = page.getByRole('checkbox', { name: 'Remember my email address on this computer' });
      await expect(box).not.toBeChecked();
      if (remember) await box.check();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole('button', { name: 'Email me a code' }).click();
      await page.getByLabel('Six-digit code').fill('123456');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.getByRole('banner')).toBeVisible();

      // What a closed browser leaves behind: localStorage, not sessionStorage.
      const storageState = await first.storageState();
      await first.close();
      const second = await browser.newContext({ viewport, storageState });
      const reopened = await second.newPage();
      await reopened.goto('/');
      await expect(reopened.getByText('Sign in to continue.')).toBeVisible();
      await expect(reopened.getByRole('textbox', { name: /Email address/ })).toHaveValue(remember ? ROLE_EMAILS.Viewer : '');
      await second.close();
    });
  }
}
