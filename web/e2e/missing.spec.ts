import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 147 to 150 in docs/test-scenarios.md, through the real API on SQL Server, plus the screens at three widths.
// Each run makes its own item, so reruns do not collide with an earlier run.
for (const width of [375, 768, 1280]) {
  test(`a missing item is found by the center and confirmed on site at ${width}px`, async ({ page, request }) => {
    const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const dr = drs.find((d) => d.drNumber === '466-22')!.id;
    const locations = (await (await api(request).get(`/disaster-responses/${dr}/locations`)).json()) as { id: number; code: string }[];
    const hq = locations.find((l) => l.code === 'DROHQ')!.id;
    const types = (await (await api(request).get('/item-types')).json()) as { id: number; name: string }[];
    const number = `E2E-MS${width}-${Date.now()}`;
    expect((await api(request).post(`/disaster-responses/${dr}/inventory`, { itemNumber: number, itemTypeId: types.find((t) => t.name === 'BAR')!.id, locationId: hq })).status()).toBe(201);

    // A count that does not scan it marks it missing.
    const count = (await (await api(request).post(`/disaster-responses/${dr}/counts`, { locationId: hq })).json()) as { session: { id: number } };
    const lines = (await (await api(request).get(`/disaster-responses/${dr}/inventory?locationId=${hq}`)).json()) as { itemNumber: string }[];
    for (const line of lines.filter((l) => l.itemNumber !== number)) await api(request).post(`/disaster-responses/${dr}/counts/${count.session.id}/scan`, { number: line.itemNumber });
    expect((await api(request).post(`/disaster-responses/${dr}/counts/${count.session.id}/complete`, {})).status()).toBe(200);
    const shown = (await (await api(request).get(`/disaster-responses/${dr}/inventory?q=${number}`)).json()) as unknown[];
    expect(shown).toHaveLength(0);
    expect((await api(request, 'DrUser').get('/missing-stock')).status()).toBe(403);

    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Logistics');
    await page.goto('/missing-stock');
    await page.getByRole('button', { name: `Record where ${number} is` }).click();
    await page.getByRole('combobox', { name: 'Location' }).click();
    await page.getByRole('option', { name: /DR 466-22 – DROHQ/ }).click();
    await page.screenshot({ path: `test-results/missing-found-${width}.png` });
    await page.getByRole('button', { name: 'Record it there' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: `Record where ${number} is` })).toHaveCount(0);

    await actAs(page, 'DrUser');
    await page.goto('/inventory');
    await expect(page.getByRole('button', { name: `${number} is here` })).toBeVisible();
    await page.screenshot({ path: `test-results/missing-confirm-${width}.png` });
    await page.getByRole('button', { name: `${number} is here` }).click();
    await expect(page.getByRole('button', { name: `${number} is here` })).toHaveCount(0);
  });
}
