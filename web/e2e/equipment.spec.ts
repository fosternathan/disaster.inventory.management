import { expect, test } from '@playwright/test';
import { actAs, api, API_URL, authHeaders, type Role } from './helpers';

// Scenarios 21 to 41 in docs/test-scenarios.md, through the real API on SQL Server (the unit tests use an in-memory database, which
// cannot show SQL translation, collation or constraint behaviour), plus the screens a user reaches.
interface Dr { id: number; drNumber: string }
interface Item { id: number; itemNumber: string; status: string; locationId: number | null; childCount: number; parentCaseNumber: string | null }
interface Loc { id: number; code: string }

async function drId(request: Parameters<typeof api>[0], number: string, role: Role = 'Admin') {
  const all = (await (await api(request, role).get('/disaster-responses')).json()) as Dr[];
  return all.find((d) => d.drNumber === number)!.id;
}

test.describe('Equipment', () => {
  test('inventory filters by status, text and location on SQL Server', async ({ request }) => {
    const dr = await drId(request, '466-22');
    const issued = (await (await api(request).get(`/disaster-responses/${dr}/inventory?status=Issued`)).json()) as Item[];
    expect(issued).toHaveLength(3);
    const found = (await (await api(request).get(`/disaster-responses/${dr}/inventory?q=SN-E547-0001`)).json()) as Item[];
    expect(found.map((i) => i.itemNumber)).toEqual(['E547-0001']);
    const lookup = await api(request).get(`/disaster-responses/${dr}/inventory/lookup?number=083002`);
    expect(((await lookup.json()) as Item).itemNumber).toBe('E547-0002');
  });

  test('the same item number is allowed in another DR but not twice in one', async ({ request }) => {
    const tornado = await drId(request, '466-22');
    const wildfire = await drId(request, '512-27');
    const types = (await (await api(request).get('/item-types')).json()) as { id: number; name: string }[];
    const laptop = types.find((t) => t.name === 'LT-E5470')!.id;
    const locations = (await (await api(request).get(`/disaster-responses/${tornado}/locations`)).json()) as Loc[];
    const hq = locations.find((l) => l.code === 'DROHQ')!.id;

    const dup = await api(request).post(`/disaster-responses/${tornado}/inventory`, { itemNumber: 'E547-0001', itemTypeId: laptop, locationId: hq });
    expect(dup.status()).toBe(409);
    const wildLocations = (await (await api(request).get(`/disaster-responses/${wildfire}/locations`)).json()) as Loc[];
    const ok = await api(request).post(`/disaster-responses/${wildfire}/inventory`, { itemNumber: 'E547-0001-E2E', itemTypeId: laptop, locationId: wildLocations.find((l) => l.code === 'DROHQ')!.id });
    expect(ok.status()).toBe(201);
    const cross = await api(request).post(`/disaster-responses/${tornado}/inventory`, { itemNumber: 'E2E-X', itemTypeId: laptop, locationId: wildLocations[0].id });
    expect(cross.status()).toBe(400);
  });

  test('a count marks unscanned items missing and takes them off the shelf', async ({ request }) => {
    const dr = await drId(request, '466-22');
    const locations = (await (await api(request).get(`/disaster-responses/${dr}/locations`)).json()) as Loc[];
    const closet = locations.find((l) => l.code === 'CLOSET')!.id;
    const started = await api(request).post(`/disaster-responses/${dr}/counts`, { locationId: closet, name: 'E2E closet count' });
    expect(started.status()).toBe(201);
    const session = ((await started.json()) as { session: { id: number } }).session;

    const scanned = await api(request).post(`/disaster-responses/${dr}/counts/${session.id}/scan`, { number: 'SN-VHS-0001' });
    expect(((await scanned.json()) as { outcome: string }).outcome).toBe('Found');
    const again = await api(request).post(`/disaster-responses/${dr}/counts/${session.id}/scan`, { number: 'VHS-0001' });
    expect(((await again.json()) as { outcome: string }).outcome).toBe('Found');
    const unknown = await api(request).post(`/disaster-responses/${dr}/counts/${session.id}/scan`, { number: 'E2E-NOT-A-THING' });
    expect(((await unknown.json()) as { outcome: string }).outcome).toBe('Unexpected');

    const done = await api(request).post(`/disaster-responses/${dr}/counts/${session.id}/complete`, {});
    const detail = (await done.json()) as { session: { foundCount: number; notFoundCount: number; unexpectedCount: number } };
    expect(detail.session.foundCount).toBe(1);
    expect(detail.session.notFoundCount).toBe(4); // the closet holds a case and four hotspots; one was scanned
    expect(detail.session.unexpectedCount).toBe(1);
    const missing = (await (await api(request).get(`/disaster-responses/${dr}/inventory?status=Missing`)).json()) as Item[];
    expect(missing.map((i) => i.itemNumber)).toContain('VHS-0002');
  });

  test('a DR user reaches the assigned DR only, and a viewer cannot write', async ({ request }) => {
    const tornado = await drId(request, '466-22');
    const wildfire = await drId(request, '512-27');
    expect((await api(request, 'DrUser').get(`/disaster-responses/${tornado}/inventory`)).status()).toBe(200);
    expect((await api(request, 'DrUser').get(`/disaster-responses/${wildfire}/inventory`)).status()).toBe(404);
    const viewerWrite = await request.post(`${API_URL}/disaster-responses/${tornado}/locations`, { headers: await authHeaders(request, 'Viewer'), data: { code: 'NOPE', name: 'Nope' } });
    expect(viewerWrite.status()).toBe(403);
    const drUserWrite = await request.post(`${API_URL}/disaster-responses/${tornado}/locations`, { headers: await authHeaders(request, 'DrUser'), data: { code: 'E2EDR', name: 'E2E DR user location' } });
    expect(drUserWrite.status()).toBe(201);
  });

  test('the inventory screen lists the sample items and finds one by serial number', async ({ page }) => {
    await actAs(page, 'Admin');
    await page.goto('/inventory');
    await expect(page.getByText('E547-0001').first()).toBeVisible();
    await page.getByPlaceholder(/Item, serial/).fill('SN-VZN-0110');
    await expect(page.getByText('VZN-0110').first()).toBeVisible();
    await expect(page.getByText('E547-0001')).toHaveCount(0);
  });

  test('a DR user sees the locations screen for their DR', async ({ page }) => {
    await actAs(page, 'DrUser');
    await page.goto('/locations');
    await expect(page.getByText('Mayfield Area Chapter').first()).toBeVisible();
    await expect(page.getByText('Logistics Fulfillment Center').first()).toBeVisible();
  });

  for (const width of [375, 768, 1280]) {
    test(`barcode labels print for ticked items at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => { window.print = () => { document.body.dataset.printed = 'yes'; }; });
      await actAs(page, 'DrUser');
      await page.goto('/inventory');
      await page.getByRole('checkbox', { name: 'Select VZN-0001', exact: true }).click();
      await page.getByPlaceholder('Item, serial, asset or description').fill('E548-C01');
      await page.getByRole('checkbox', { name: 'Select E548-C01', exact: true }).click();
      await expect(page.getByText('2 ticked')).toBeVisible();
      await page.getByRole('button', { name: 'Print labels' }).click();
      await expect(page.getByRole('dialog').getByRole('img', { name: 'Barcode VZN-0001' })).toBeVisible();
      await page.screenshot({ path: `test-results/labels-preview-${width}.png` });
      await page.getByRole('button', { name: 'Print', exact: true }).click();
      await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');

      // What comes out of the printer: the labels only.
      await page.emulateMedia({ media: 'print' });
      await expect(page.locator('.label-print .label')).toHaveCount(2);
      await expect(page.locator('#root')).toBeHidden();
      if (width === 1280) {
        await page.setViewportSize({ width: 816, height: 1056 });
        await page.screenshot({ path: 'test-results/labels-printed.png' });
        const pdf = await page.pdf({ preferCSSPageSize: true });
        expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
      }
    });
  }
});

// Scenario 218: the sample radio went back from the tornado DR and is on the warehouse's shelf.
for (const width of [375, 768, 1280]) {
  test(`equipment back at the warehouse is not listed under its old DR at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/inventory');
    await page.getByPlaceholder('Item, serial, asset or description').fill('RAD-0001');
    await expect(page.getByRole('cell', { name: 'RAD-0001', exact: true })).toBeVisible();
    // Its DR is blank; its location says where it is.
    const radio = page.getByRole('row').filter({ has: page.getByRole('checkbox', { name: 'Select RAD-0001', exact: true }) });
    await expect(radio).toContainText('Logistics Fulfillment Center');
    await expect(radio).not.toContainText('466-22');
    await page.screenshot({ path: `test-results/warehouse-inventory-${width}.png` });
    await page.getByRole('combobox', { name: 'Disaster Response' }).click();
    await page.getByRole('option', { name: /466-22/ }).click();
    await expect(page.getByRole('cell', { name: 'RAD-0001', exact: true })).toHaveCount(0);
    await page.getByPlaceholder('Item, serial, asset or description').fill('E547-0001');
    await expect(page.getByRole('cell', { name: 'E547-0001', exact: true })).toBeVisible();

    const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
    const report = (await (await api(request).get(`/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}/reports/inventory`)).json()) as { rows: string[][] };
    expect(report.rows.length).toBeGreaterThan(0);
    expect(report.rows.filter((r) => r[0] === 'RAD-0001')).toEqual([]);
  });
}

test('an admin edits from the All DRs list and reads the item history', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/inventory');
  await expect(page.getByText('Showing every Disaster Response.')).toBeVisible();
  await page.getByRole('button', { name: 'Edit E547-0002', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Model', { exact: true }).fill('E2E model');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'E547-0002', exact: true }).click();
  await expect(page.getByRole('dialog').getByText(/→ E2E model/)).toBeVisible();
  await page.getByRole('dialog').screenshot({ path: 'test-results/history.png' });
});

// Scenarios 240 to 242 and 245, on the sample laptop that was on another DR and in the warehouse before this one.
for (const width of [375, 768, 1280]) {
  test(`an item shows its location, DR, maintenance and issue histories at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await actAs(page, 'DrUser');
    await page.goto('/inventory');
    await page.getByPlaceholder('Item, serial, asset or description').fill('E547-0004');
    await page.getByRole('button', { name: 'E547-0004', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('tab', { name: 'Locations' }).click();
    await expect(dialog.getByRole('listitem')).toHaveCount(4);
    await expect(dialog.getByText('Here now')).toHaveCount(1);
    await expect(dialog.getByText(/, then issued$/)).toHaveCount(1);
    await page.screenshot({ path: `test-results/history-locations-${width}.png` });
    await dialog.getByRole('tab', { name: 'Disaster Responses' }).click();
    await expect(dialog.getByRole('listitem').nth(0)).toContainText('DR 466-22');
    await expect(dialog.getByRole('listitem').nth(1)).toContainText('Back at Logistics Fulfillment Center');
    await page.screenshot({ path: `test-results/history-drs-${width}.png` });
    await dialog.getByRole('tab', { name: 'Maintenance' }).click();
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Battery does not hold a charge' })).toContainText('What was done: Replaced the battery');
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Hinge is loose' })).toContainText('Cleared');
    await page.screenshot({ path: `test-results/history-maintenance-${width}.png` });
    await dialog.getByRole('tab', { name: 'Issues and returns' }).click();
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    await expect(dialog.getByText(/^Returned /)).toBeVisible();
    await page.screenshot({ path: `test-results/history-issues-${width}.png` });
    // The window never makes the page scroll sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

// Scenarios 310 to 314.
for (const width of [375, 768, 1280]) {
  test(`the inventory is grouped on tabs, and an item opens with its details and history, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await actAs(page, 'Admin');
    await page.goto('/inventory');
    await page.getByRole('combobox', { name: 'Disaster Response' }).click();
    await page.getByRole('option', { name: /466-22/ }).click();
    const number = (name: string) => page.getByRole('button', { name, exact: true });
    const tab = (name: RegExp) => page.getByRole('tab', { name }).click();
    await expect(number('E547-0001')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: /^Vendor/ })).toHaveCount(0);
    await page.screenshot({ path: `test-results/inventory-tabs-${width}.png` });
    await tab(/^Cases \(\d+\)/);
    await expect(number('E547-C01')).toBeVisible();
    await expect(number('E547-0001')).toHaveCount(0);
    await page.screenshot({ path: `test-results/inventory-cases-${width}.png` });
    await tab(/^Items \(\d+\)/);
    await expect(number('E547-0001')).toBeVisible();
    await expect(number('E547-C01')).toHaveCount(0);
    await tab(/^Needs maintenance \(\d+\)/);
    await expect(number('AIHS-C01')).toBeVisible();
    await expect(number('RTV-0001')).toBeVisible();
    await expect(number('E547-0002')).toHaveCount(0);
    await page.screenshot({ path: `test-results/inventory-maintenance-${width}.png` });
    await tab(/^Retired/);
    await expect(number('E547-0009')).toBeVisible();
    await expect(number('VZN-C99')).toBeVisible();
    await expect(number('RTV-0001')).toHaveCount(0);
    await number('E547-0009').scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'More for E547-0009' }).click();
    await expect(page.getByRole('menuitem', { name: 'Bring back E547-0009' })).toBeVisible();
    await page.keyboard.press('Escape');

    await tab(/^All/);
    await page.getByPlaceholder('Item, serial, asset or description').fill('E547-0004');
    await number('E547-0004').click();
    const details = page.getByRole('region', { name: 'Details' });
    for (const text of ['SN-E547-0004', '083004', 'Power Supply, Mouse, Cable Lock', '$1,250.00', '466-22']) await expect(details).toContainText(text);
    await expect(page.getByRole('region', { name: 'History' }).getByRole('listitem').first()).toBeVisible();
    await page.screenshot({ path: `test-results/item-details-${width}.png`, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('dialog').getByLabel('Serial number')).toHaveValue('SN-E547-0004');
  });
}

test('a viewer sees the details of an item and not its history', async ({ page }) => {
  await actAs(page, 'Viewer');
  await page.goto('/inventory');
  await page.getByRole('button', { name: 'E547-0001', exact: true }).first().click();
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('SN-E547-0001');
  await expect(page.getByRole('region', { name: 'History' })).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Edit' })).toHaveCount(0);
});

// Scenario 243: a problem typed while packing has no note, and can still be marked fixed.
test('a problem typed while packing is in the maintenance history and can be marked fixed', async ({ request }) => {
  const dr = await drId(request, '466-22');
  const [laptop] = (await (await api(request).get(`/disaster-responses/${dr}/inventory?q=RTV-0002`)).json()) as Item[];
  const path = `/disaster-responses/${dr}/inventory/${laptop.id}`;
  type Problem = { noteId: number | null; problem: string; ended: string; done: string };
  const problems = async () => (await (await api(request).get(`${path}/history/maintenance`)).json()) as Problem[];
  const box = (await (await api(request).get(`/disaster-responses/${dr}/inventory?q=RTV-C01`)).json()) as Item[];
  const inside = (await (await api(request).get(`/disaster-responses/${dr}/inventory?q=RTV-0`)).json()) as Item[];
  const caseId = box.find((i) => i.itemNumber === 'RTV-C01')!.id;
  const problem = `E2E lid ${Date.now()}`;

  const packed = await api(request).put(`/disaster-responses/${dr}/cases/${caseId}/contents`, {
    itemIds: inside.filter((i) => i.parentCaseNumber === 'RTV-C01').map((i) => i.id), sealed: true, maintenance: { [laptop.id]: problem },
  });
  expect(packed.status()).toBe(200);
  expect((await problems()).find((p) => p.problem === problem)).toMatchObject({ noteId: null, ended: '' });
  expect((await api(request).post(`${path}/notes/fixed`, { done: 'E2E new hinge' })).status()).toBe(204);
  expect((await problems()).filter((p) => p.problem === problem)).toEqual([expect.objectContaining({ ended: 'Fixed', done: 'E2E new hinge' })]);
  expect((await api(request, 'Viewer').get(`${path}/history/maintenance`)).status()).toBe(403);
});

// Scenario 256: marking a problem fixed asks what was done and keeps it.
for (const width of [375, 768, 1280]) {
  test(`marking a problem fixed keeps what was done at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await actAs(page, 'Admin');
    await page.goto('/inventory');
    await page.getByPlaceholder('Item, serial, asset or description').fill('E547-0001');
    await page.getByRole('button', { name: 'E547-0001', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('tab', { name: 'Maintenance' }).click();
    const problem = `E2E fan ${width} ${Date.now()}`;
    await dialog.getByLabel('New problem').fill(problem);
    await dialog.getByRole('button', { name: 'Add problem' }).click();
    const row = dialog.getByRole('listitem').filter({ hasText: problem });
    await row.getByRole('button', { name: 'Mark fixed' }).click();
    await row.getByLabel('What was done').fill('Cleaned the fan');
    await page.screenshot({ path: `test-results/mark-fixed-${width}.png` });
    await row.getByRole('button', { name: 'Save as fixed' }).click();
    await expect(row).toContainText('What was done: Cleaned the fan');
    await expect(row.getByRole('button', { name: 'Mark fixed' })).toHaveCount(0);
  });
}

// Scenarios 198 to 200 in docs/test-scenarios.md.
test('a count sheet downloads for a location', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await actAs(page, 'Admin');
  await page.goto('/counts');
  await page.getByRole('combobox', { name: 'Disaster Response' }).click();
  await page.getByRole('option', { name: /466-22/ }).click();
  await page.getByRole('button', { name: 'Print count sheet' }).click();
  await page.getByRole('combobox', { name: /Location to count/ }).click();
  await page.getByRole('option', { name: /CLOSET/ }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toContain('count-sheet');
  // The sheet has a Sealed column.
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).toString('latin1')).toContain('(Sealed) Tj');
});

// Scenario 202 in docs/test-scenarios.md.
for (const [screen, width] of [['inventory', 375], ['locations', 768], ['inventory', 1280]] as const) {
  test(`a count sheet prints from the ${screen} screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await actAs(page, 'Admin');
    await page.goto(`/${screen}`);
    await page.getByRole('combobox', { name: 'Disaster Response' }).click();
    await page.getByRole('option', { name: /466-22/ }).click();
    await expect(page.getByRole('button', { name: 'New count' })).toBeInViewport();
    await page.getByRole('button', { name: 'Print count sheet' }).click();
    await page.getByRole('combobox', { name: /Location to count/ }).click();
    await page.getByRole('option', { name: /CLOSET/ }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    expect((await download).suggestedFilename()).toContain('count-sheet');
  });
}

// Scenario 203 in docs/test-scenarios.md.
for (const [width, height] of [[1920, 960], [1366, 650]]) {
  test(`the inventory grid keeps its sideways scroll bar in a ${width}x${height} window`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await actAs(page, 'Admin');
    await page.goto('/inventory');
    await page.getByRole('row').nth(3).waitFor();
    const box = page.getByRole('table').locator('..');
    await expect.poll(() => box.evaluate((e) => Math.round(e.getBoundingClientRect().bottom) <= window.innerHeight)).toBe(true);
    expect(await box.evaluate((e) => e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX === 'auto')).toBe(true);
  });
}

// Scenario 204 in docs/test-scenarios.md.
test('an admin prints a warehouse count sheet from the All DRs view', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/inventory');
  await page.getByRole('combobox', { name: 'Disaster Response' }).click();
  await page.getByRole('option', { name: 'All DRs' }).click();
  await page.getByRole('button', { name: 'Print count sheet' }).click();
  await page.getByRole('combobox', { name: /Location to count/ }).click();
  await page.getByRole('option', { name: /^LFC .*Not on a DR/ }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  expect((await download).suggestedFilename()).toContain('no-dr-LFC');
});

test('the notification bell stands out on the header', async ({ page }) => {
  await actAs(page, 'Admin');
  await page.goto('/inventory');
  const bell = page.getByRole('button', { name: /^Notifications/ });
  await expect(bell).toHaveCSS('color', 'rgb(255, 255, 255)');
  await bell.hover();
  await expect(bell.locator('.fui-Button__icon')).toHaveCSS('color', 'rgb(255, 255, 255)');
});
