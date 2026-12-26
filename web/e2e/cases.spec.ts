import { expect, test } from '@playwright/test';
import { api } from './helpers';

// Scenario 178 in docs/test-scenarios.md.
test('items are added to and taken out of a case', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
  const get = async <T>(path: string) => (await (await api(request).get(path)).json()) as T;
  const types = await get<{ id: number; name: string; isCase: boolean }[]>('/item-types');
  const shelf = (await get<{ id: number; code: string }[]>(`${base}/locations`))
    .find((l) => l.code === 'DROHQ')!.id; // not the closet, which the count test counts
  const stamp = `CS${Date.now()}`;
  const add = async (number: string, itemTypeId: number) =>
    ((await (await api(request).post(`${base}/inventory`, { itemNumber: number, itemTypeId, description: number, locationId: shelf })).json()) as { id: number }).id;
  const box = await add(`${stamp}-BOX`, types.find((t) => t.name === 'CASE-BOX')!.id);
  const item = await add(`${stamp}-IT`, types.find((t) => !t.isCase)!.id);
  const put = async (itemIds: number[]) => {
    const response = await api(request).put(`${base}/cases/${box}/contents`, { itemIds, sealed: false });
    expect(response.status()).toBe(200);
    return ((await response.json()) as { items: { id: number }[] }).items.map((i) => i.id);
  };

  expect(await put([item])).toEqual([item]);
  expect(await put([])).toEqual([]);
});
