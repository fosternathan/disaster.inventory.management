import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 87 to 97 in docs/test-scenarios.md, through the real API on SQL Server, plus the screen at phone, tablet and desktop widths.
// Every run creates its own items (unique numbers), so reruns do not collide with an earlier run.
interface Named { id: number; name: string }
interface Issue { id: number; itemNumber: string; returnedAtUtc: string | null }

async function setup(request: Parameters<typeof api>[0]) {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const dr = drs.find((d) => d.drNumber === '466-22')!.id;
  const locations = (await (await api(request).get(`/disaster-responses/${dr}/locations`)).json()) as { id: number; code: string; name: string }[];
  const types = (await (await api(request).get('/item-types')).json()) as Named[];
  const staff = (await (await api(request).get(`/disaster-responses/${dr}/staff`)).json()) as { id: number; lastName: string; memberNumber: string }[];
  const hq = locations.find((l) => l.code === 'DROHQ')!;
  return { dr, hq, laptopType: types.find((t) => t.name === 'LT-E5470')!.id, phoneType: types.find((t) => t.name === 'CELL-VS')!.id, person: staff.find((p) => p.lastName === 'Rivera')! };
}

async function addItem(request: Parameters<typeof api>[0], s: Awaited<ReturnType<typeof setup>>, itemNumber: string, typeId = s.laptopType) {
  const response = await api(request).post(`/disaster-responses/${s.dr}/inventory`, { itemNumber, itemTypeId: typeId, locationId: s.hq.id, accessories: 'Mouse, Cable Lock' });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: number };
}

const choose = async (page: Page, field: string, option: string) => {
  await page.getByRole('dialog').getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

test.describe('Issue and return', () => {
  test('issue, replay, return and history work on SQL Server', async ({ request }) => {
    const s = await setup(request);
    const tag = `I${Date.now()}`;
    const phone = await addItem(request, s, `E2E-${tag}-P`, s.phoneType);
    const base = `/disaster-responses/${s.dr}/issues`;
    const body = { itemIds: [phone.id], locationId: s.hq.id, groupCode: 'DisasterServicesTechnology', activityCode: 'Communications', requestId: crypto.randomUUID() };

    // A DR user gets group, activity and position through Issue and Return; the lookup administration stays closed to them.
    const gap = (await (await api(request, 'DrUser').get(`${base}/gap`)).json()) as { groups: { code: string }[] };
    expect(gap.groups.map((g) => g.code)).toContain('DisasterServicesTechnology');
    expect((await api(request, 'DrUser').post(base, body)).status()).toBe(400); // a phone needs a named person
    const issued = (await (await api(request, 'DrUser').post(base, { ...body, staffId: s.person.id })).json()) as Issue[];
    const replay = (await (await api(request, 'DrUser').post(base, { ...body, staffId: s.person.id })).json()) as Issue[];
    expect(replay.map((r) => r.id)).toEqual(issued.map((r) => r.id));
    expect((await api(request, 'Viewer').post(base, body)).status()).toBe(403);

    const back = (await (await api(request, 'DrUser').post(`${base}/return`, { issueIds: [issued[0].id], locationId: s.hq.id })).json()) as Issue[];
    expect(back[0].returnedAtUtc).not.toBeNull();
    const history = (await (await api(request).get(`${base}?itemId=${phone.id}`)).json()) as Issue[];
    expect(history).toHaveLength(1);
  });

  for (const [width, height] of [[375, 812], [768, 1024], [1280, 800]]) {
    test(`an item is issued and returned on the screen at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const number = `E2E-S${width}-${Date.now()}`;
      await addItem(request, s, number);
      await page.setViewportSize({ width, height });
      await actAs(page, 'DrUser');
      await page.goto('/issue-return');

      await page.getByRole('button', { name: 'Issue equipment' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Scan or type an item, serial or asset number').fill(number);
      await page.keyboard.press('Enter');
      await dialog.getByRole('combobox', { name: 'Location' }).click();
      await page.getByRole('option', { name: s.hq.name }).click();
      await choose(page, 'Group', 'Disaster Services Technology');
      await choose(page, 'Activity', 'Communications');
      await choose(page, 'Position', 'Service Associate');
      await expect(dialog.getByText(`${number} `, { exact: false }).first()).toBeVisible();
      await expect(dialog.getByText(/in stock and not assigned to anyone/)).toBeVisible();
      await page.screenshot({ path: `test-results/issue-dialog-${width}.png` });
      // The three dropdowns never overlap, and nothing in the dialog is wider than it.
      const boxes = await Promise.all(['Group', 'Activity', 'Position'].map(async (name) => (await dialog.getByRole('combobox', { name }).boundingBox())!));
      for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.x + a.width <= b.x || a.y + a.height <= b.y).toBe(true);
      expect(await dialog.evaluate((d) => [...d.querySelectorAll('[role="group"], [role="combobox"]')].filter((el) => el.getBoundingClientRect().right > d.getBoundingClientRect().right).length)).toBe(0);
      const ticks = dialog.getByRole('group', { name: `Accessories for ${number}` });
      await expect(ticks.getByRole('checkbox', { name: 'Mouse' })).toBeChecked();
      await ticks.getByRole('checkbox', { name: 'Cable Lock' }).uncheck();
      await page.screenshot({ path: `test-results/issue-accessories-${width}.png` });
      await dialog.getByRole('button', { name: 'Issue', exact: true }).click();
      // The issue document can be downloaded; with no named person there is no one to email.
      await expect(dialog.getByText('Equipment issued')).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Email document' })).toBeDisabled();
      const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download document' }).click()]);
      expect(download.suggestedFilename()).toMatch(/^loan-record-.*\.pdf$/);
      await download.saveAs(`test-results/loan-record-${width}.pdf`);
      // The record prints no form number or revision.
      const pdf = readFileSync(`test-results/loan-record-${width}.pdf`, 'latin1');
      expect(pdf).toContain('TECHNOLOGY EQUIPMENT LOAN RECORD');
      expect(pdf).not.toMatch(/4611C|Rev\./);
      await page.screenshot({ path: `test-results/issue-done-${width}.png` });
      await dialog.getByRole('button', { name: 'Done' }).click();
      await expect(dialog).toBeHidden();

      // Entering it again says it is already assigned, and does not add it.
      await page.getByRole('button', { name: 'Issue equipment' }).click();
      await dialog.getByLabel('Scan or type an item, serial or asset number').fill(number);
      await page.keyboard.press('Enter');
      await expect(dialog.getByText(`${number} is already assigned`, { exact: false })).toBeVisible();
      await page.screenshot({ path: `test-results/issue-assigned-${width}.png` });
      await dialog.getByRole('button', { name: 'Cancel' }).click();

      await page.getByRole('button', { name: 'Return equipment' }).click();
      await dialog.getByLabel('Scan an item, or type a name or member number').fill(number);
      await page.keyboard.press('Enter');
      await dialog.getByRole('button', { name: 'Return 1 item' }).click();
      await expect(dialog).toBeHidden();
      await page.screenshot({ path: `test-results/issue-page-${width}.png` });
      // The page itself never scrolls sideways; a wide grid scrolls inside its own frame.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('an issue made offline is saved on the device and sent when the network returns', async ({ page, context, request }) => {
    const s = await setup(request);
    const number = `E2E-OFF-${Date.now()}`;
    const item = await addItem(request, s, number);
    await actAs(page, 'DrUser');
    await page.goto('/issue-return');
    // Opening the screen saves what issuing needs on the device.
    await expect.poll(() => page.evaluate(([dr, n]) => (localStorage.getItem(`dims.offline.issue.v1.${dr}`) ?? '').includes(n as string), [s.dr, number])).toBe(true);

    await context.setOffline(true);
    await expect(page.getByText("You're offline.")).toBeVisible();
    await page.getByRole('button', { name: 'Issue equipment' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Scan or type an item, serial or asset number').fill(number);
    await page.keyboard.press('Enter');
    await dialog.getByRole('combobox', { name: 'Location' }).click();
    await page.getByRole('option', { name: s.hq.name }).click();
    await choose(page, 'Group', 'Disaster Services Technology');
    await choose(page, 'Activity', 'Communications');
    await dialog.getByRole('button', { name: 'Issue', exact: true }).click();
    await expect(page.getByText(`1 action waiting to send: issue of ${number}.`)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText(/1 saved action was sent/)).toBeVisible();
    const history = (await (await api(request).get(`/disaster-responses/${s.dr}/issues?itemId=${item.id}`)).json()) as Issue[];
    expect(history).toHaveLength(1);
  });
});
