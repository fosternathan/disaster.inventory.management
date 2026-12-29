import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { actAs, api, API_URL, authHeaders } from './helpers';

// Scenarios 220 to 227 in docs/test-scenarios.md, on the seeded tornado DR.
const off = { enabled: false, apiUrl: '' };

test.describe('Hotels from Lodging Management', () => {
  test.afterEach(async ({ request }) => { await api(request).put('/settings/lodging', off); });

  test('only an Admin changes the setting, and a plain http address is refused', async ({ request }) => {
    expect((await api(request).put('/settings/lodging', { enabled: true, apiUrl: 'http://lodging.example.org' })).status()).toBe(400);
    expect((await api(request).put('/settings/lodging', { enabled: true, apiUrl: '' })).status()).toBe(400);
    for (const role of ['FullAccess', 'Viewer', 'DrUser'] as const) {
      expect((await api(request, role).get('/settings/lodging')).status()).toBe(403);
      expect((await api(request, role).put('/settings/lodging', off)).status()).toBe(403);
    }
  });

  test('while it is on, only an Admin adds or changes a hotel', async ({ page, request }) => {
    const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}/hotels`;
    const hotel = ((await (await api(request).get(base)).json()) as { id: number; name: string }[])[0];
    expect((await api(request).put('/settings/lodging', { enabled: true, apiUrl: 'http://127.0.0.1:9/api' })).status()).toBe(200);
    expect((await api(request, 'FullAccess').post(base, { name: 'Typed In' })).status()).toBe(403);
    expect((await api(request, 'FullAccess').put(`${base}/${hotel.id}`, { ...hotel, name: 'Renamed' })).status()).toBe(403);
    expect((await api(request).put(`${base}/${hotel.id}`, hotel)).status()).toBe(200);

    await actAs(page, 'FullAccess');
    await page.goto('/hotels');
    await expect(page.getByText('only an Admin can add or change one here')).toBeVisible();
    await expect(page.getByText(hotel.name).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'New hotel' })).toHaveCount(0);

    await api(request).put('/settings/lodging', off);
    await page.reload();
    await expect(page.getByRole('button', { name: 'New hotel' })).toBeVisible();
  });

  for (const width of [375, 768, 1280]) {
    test(`the settings card fits at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'Admin');
      await page.goto('/settings');
      await expect(page.getByText('Hotels from Disaster Lodging Management')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }

  test.describe('with a stand-in for Lodging', () => {
    // The API must reach this machine and hold this key (LodgingApi__Key), as in CI.
    const key = process.env.E2E_LODGING_KEY ?? '';
    test.skip(!key, 'Set E2E_LODGING_KEY to the key the API was started with (LodgingApi__Key).');
    const name = `Lakeside Lodge ${Date.now()}`;
    let server: Server;
    let url: string;

    test.beforeAll(async () => {
      server = createServer((req, res) => {
        if (req.headers['x-api-key'] !== key) return void res.writeHead(401).end();
        const asked = new URL(req.url!, 'http://localhost');
        if (asked.pathname === '/api/integrations/status') return void res.writeHead(204).end();
        const drNumber = asked.searchParams.get('drNumber');
        const hotels = drNumber === '466-22' ? [{ id: 51, name, city: 'Benton', stateCode: 'KY', phone: '555-0151' }] : [];
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ drNumber, drFound: hotels.length > 0, hotels }));
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    });
    test.afterAll(() => { server.close(); });

    test('an admin turns it on and tests it, and a hotel from there is picked for a person', async ({ page, request }) => {
      await actAs(page, 'Admin');
      await page.goto('/settings');
      await page.getByRole('switch', { name: /Offer Lodging Management hotels/ }).click();
      await page.getByRole('textbox', { name: /API address/ }).fill(url);
      await page.getByRole('button', { name: 'Save hotel source' }).click();
      await page.getByRole('button', { name: 'Test connection' }).click();
      await expect(page.getByText(/^Connected\./)).toBeVisible();

      const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
      const at = (number: string) => `/disaster-responses/${drs.find((d) => d.drNumber === number)!.id}`;
      const offered = async (number: string) => (await (await api(request).get(`${at(number)}/hotels/lodging`)).json()) as { hotels: { lodgingHotelId: number; name: string }[]; problem: string | null };
      // Only the DR it is on is offered the hotel.
      expect((await offered('466-22')).hotels.map((h) => h.name)).toEqual([name]);
      expect((await offered('512-27')).hotels).toEqual([]);

      await page.goto('/staff');
      await page.getByRole('button', { name: 'New person' }).click();
      await page.getByRole('textbox', { name: /^First name/ }).fill('E2E');
      await page.getByRole('textbox', { name: /^Last name/ }).fill(`Lodged ${Date.now()}`);
      await page.getByRole('combobox', { name: 'Hotel' }).click();
      await page.getByRole('option', { name: `${name}, Benton (from Lodging)` }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();
      const hotels = (await (await api(request).get(`${at('466-22')}/hotels`)).json()) as { id: number; name: string; fromLodging: boolean }[];
      const copy = hotels.find((h) => h.name === name)!;
      expect(copy.fromLodging).toBe(true);
      expect((await offered('466-22')).hotels).toEqual([]);
      expect((await request.delete(`${API_URL}${at('466-22')}/hotels/${copy.id}`, { headers: await authHeaders(request) })).status()).toBe(204);
    });

    test('when Lodging cannot be reached the page still works', async ({ request }) => {
      await api(request).put('/settings/lodging', { enabled: true, apiUrl: 'http://127.0.0.1:9/api' });
      const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
      const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
      const answer = await api(request).get(`${base}/hotels/lodging`);
      expect(answer.status()).toBe(200);
      expect(((await answer.json()) as { problem: string }).problem).toContain('could not be reached');
      expect((await api(request).get(`${base}/hotels`)).status()).toBe(200);
    });
  });
});
