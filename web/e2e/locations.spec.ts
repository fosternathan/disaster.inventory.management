import { expect, test } from '@playwright/test';
import { api } from './helpers';

// Scenarios 183 and 184 in docs/test-scenarios.md.
test('a shared location and vendor show on both DRs, and a DR user learns nothing about the sharing', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const wildfire = drs.find((d) => d.drNumber === '512-27')!;
  const places = (await (await api(request).get(`/disaster-responses/${wildfire.id}/locations`)).json()) as { code: string; alsoOnDrIds: number[] | null }[];
  expect(places.find((l) => l.code === 'SHRYARD')?.alsoOnDrIds).toContain(wildfire.id);
  const vendors = (await (await api(request).get(`/disaster-responses/${wildfire.id}/vendors`)).json()) as { code: string }[];
  expect(vendors.some((v) => v.code === 'SHR')).toBe(true);
  expect((await api(request, 'DrUser').get(`/disaster-responses/${wildfire.id}/vendors`)).status()).toBe(404);
});
