import { expect, test } from '@playwright/test';
import { API_URL, ROLE_EMAILS, sessionFor } from './helpers';

// Scenarios 248 and 249 in docs/test-scenarios.md. The run has no mailbox, so the two emailed-code calls are answered here with a
// real session for the sample viewer; how long the server keeps a session is covered by EmailSignInTests.
for (const keep of [true, false]) {
  for (const width of [375, 768, 1280]) {
    test(`${keep ? 'Keep me signed in survives' : 'an ordinary sign-in ends with'} closing the browser at ${width}px`, async ({ browser, request }) => {
      const token = await sessionFor(request, 'Viewer');
      const viewport = { width, height: 800 };
      const first = await browser.newContext({ viewport });
      const page = await first.newPage();
      let sent: unknown;
      await page.route(`${API_URL}/auth/email/code`, (route) => route.fulfill({ status: 202, json: {}, headers: { 'access-control-allow-origin': '*' } }));
      await page.route(`${API_URL}/auth/email/sign-in`, (route) => {
        sent = route.request().postDataJSON();
        return route.fulfill({ json: { token }, headers: { 'access-control-allow-origin': '*' } });
      });

      await page.goto('/');
      await page.getByLabel('Email address').fill(ROLE_EMAILS.Viewer);
      await page.getByRole('button', { name: 'Email me a code' }).click();
      await page.getByLabel('Six-digit code').fill('123456');
      const box = page.getByRole('checkbox', { name: 'Keep me signed in for 30 days' });
      await expect(box).not.toBeChecked();
      if (keep) await box.check();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.getByText('Sign in to continue.')).toBeHidden();
      expect(sent).toEqual({ email: ROLE_EMAILS.Viewer, code: '123456', rememberMe: keep });

      // What a closed browser leaves behind: localStorage, not sessionStorage.
      const storageState = await first.storageState();
      await first.close();
      const second = await browser.newContext({ viewport, storageState });
      const reopened = await second.newPage();
      await reopened.goto('/');
      if (keep) {
        await expect(reopened.getByRole('banner')).toBeVisible();
        await expect(reopened.getByText('Sign in to continue.')).toBeHidden();
      } else {
        await expect(reopened.getByText('Sign in to continue.')).toBeVisible();
      }
      await second.close();
    });
  }
}
