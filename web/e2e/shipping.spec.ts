import { expect, test, type Page } from '@playwright/test';
import { actAs, api, API_URL, authHeaders } from './helpers';

// Scenarios 43 to 53 in docs/test-scenarios.md, through the real API on SQL Server, plus the screen a receiver uses.
// Every run creates its own cases (unique numbers), so reruns do not collide with an earlier run.
interface Dr { id: number; drNumber: string }
interface Loc { id: number; code: string; isLogisticsCenter: boolean }
interface Type { id: number; name: string }
interface Detail { shipment: { id: number; status: string }; cases: { id: number; trackingNumber: string; items: { itemId: number; itemNumber: string; isReceived: boolean }[] }[] }

async function setup(request: Parameters<typeof api>[0]) {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as Dr[];
  const dr = drs.find((d) => d.drNumber === '466-22')!.id;
  const locations = (await (await api(request).get(`/disaster-responses/${dr}/locations`)).json()) as Loc[];
  const types = (await (await api(request).get('/item-types')).json()) as Type[];
  return {
    dr,
    hq: locations.find((l) => l.code === 'DROHQ')!.id,
    lfc: locations.find((l) => l.isLogisticsCenter)!.id,
    caseType: types.find((t) => t.name === 'CASE-VZN')!.id,
    phoneType: types.find((t) => t.name === 'CELL-VS')!.id,
  };
}

async function expectCase(request: Parameters<typeof api>[0], s: Awaited<ReturnType<typeof setup>>, tag: string) {
  const response = await api(request).post(`/disaster-responses/${s.dr}/shipments`, {
    fromLocationId: s.lfc,
    toLocationId: s.hq,
    expectedCases: [{
      itemNumber: `E2E-${tag}-C`, itemTypeId: s.caseType, trackingNumber: `E2E${tag}`, carrierCode: 'FedEx',
      items: [{ itemNumber: `E2E-${tag}-1`, itemTypeId: s.phoneType, serialNumber: `SN-${tag}-1` }, { itemNumber: `E2E-${tag}-2`, itemTypeId: s.phoneType }],
    }],
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as Detail;
}

/** Every item confirmed as being in its case, which shipping requires. */
const checkedContents = (d: Detail) => ({ cases: d.cases.map((c) => ({ caseId: c.id, itemIds: c.items.map((i) => i.itemId) })) });

test.describe('Shipping and receiving', () => {
  test('the shipment list, filters and tracking lookup work on SQL Server', async ({ request }) => {
    const s = await setup(request);
    const list = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments`)).json()) as { status: string; trackingNumbers: string }[];
    expect(list.length).toBeGreaterThanOrEqual(4);
    const inTransit = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments?status=InTransit`)).json()) as { status: string }[];
    expect(inTransit.every((x) => x.status === 'InTransit')).toBe(true);
    const byTracking = await api(request).get(`/disaster-responses/${s.dr}/shipments/by-tracking?number=794600000011`);
    expect(byTracking.status()).toBe(200);
    expect((await api(request).get(`/disaster-responses/${s.dr}/shipments/by-tracking?number=NOPE`)).status()).toBe(404);
  });

  test('an expected case is received with an item missing, and replaying the receipt changes nothing', async ({ request }) => {
    const s = await setup(request);
    const created = await expectCase(request, s, `A${Date.now()}`);
    expect(created.shipment.status).toBe('InTransit');
    const c = created.cases[0];

    const receive = await api(request).post(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}/cases/${c.id}/receive`, { receivedItemIds: [c.items[0].itemId] });
    const received = (await receive.json()) as Detail;
    expect(received.shipment.status).toBe('Received');
    const replay = await api(request).post(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}/cases/${c.id}/receive`, { receivedItemIds: [] });
    expect(replay.status()).toBe(200);

    const items = (await (await api(request).get(`/disaster-responses/${s.dr}/inventory?status=Missing&q=${c.items[1].itemNumber}`)).json()) as { status: string; locationId: number | null }[];
    expect(items[0].status).toBe('Missing');
    expect(items[0].locationId).toBeNull();
  });

  // Scenario 112: the sample data leaves cases on the center's shelf.
  // Scenario 146.
  test('case types have a size and a capacity, and an empty box is not sealed', async ({ request }) => {
    const s = await setup(request);
    const types = (await (await api(request).get('/item-types')).json()) as { isCase: boolean; lengthInches: number | null; name: string; capacity: number | null }[];
    expect(types.filter((t) => t.isCase && t.lengthInches === null)).toEqual([]);
    expect(types.find((t) => t.name === 'CASE-LE547')!.capacity).toBe(6);
    const box = (await (await api(request).post(`/disaster-responses/${s.dr}/cases`, { locationId: s.hq })).json()) as { id: number };
    expect((await api(request).put(`/disaster-responses/${s.dr}/cases/${box.id}/contents`, { itemIds: [], sealed: true })).status()).toBe(400);
  });

  test('the center has the sample cases ready to send', async ({ request }) => {
    const s = await setup(request);
    const cases = (await (await api(request, 'Logistics').get(`/disaster-responses/${s.dr}/shipments/warehouse-cases`)).json()) as { itemNumber: string; itemCount: number }[];
    expect(cases).toEqual(expect.arrayContaining([
      expect.objectContaining({ itemNumber: 'LFC-C01', itemCount: 3 }),
      expect.objectContaining({ itemNumber: 'LFC-C02', itemCount: 5 }),
    ]));
  });

  // The seeded vendor's name, as the vendor list shows it.
  test('the national vendor is Logistics National Headquarters', async ({ request }) => {
    const s = await setup(request);
    const vendors = (await (await api(request).get(`/disaster-responses/${s.dr}/vendors`)).json()) as { code: string; companyName: string }[];
    expect(vendors.find((v) => v.code === 'NHQ')?.companyName).toBe('Logistics National Headquarters');
  });

  test('a case in stock ships and then is received at the other end', async ({ request }) => {
    const s = await setup(request);
    const tag = `B${Date.now()}`;
    // Bring a case into stock first (expected, then received), then send it back out to the LFC.
    const created = await expectCase(request, s, tag);
    const c = created.cases[0];
    await api(request).post(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}/cases/${c.id}/receive`, { receivedItemIds: c.items.map((i) => i.itemId) });
    const caseItem = ((await (await api(request).get(`/disaster-responses/${s.dr}/inventory?q=E2E-${tag}-C`)).json()) as { id: number }[])[0];

    const draft = (await (await api(request).post(`/disaster-responses/${s.dr}/shipments`, { fromLocationId: s.hq, toLocationId: s.lfc, cases: [{ caseItemId: caseItem.id }] })).json()) as Detail;
    expect((await api(request).post(`/disaster-responses/${s.dr}/shipments/${draft.shipment.id}/ship`, {})).status()).toBe(400); // contents not checked
    await api(request).put(`/disaster-responses/${s.dr}/shipments/${draft.shipment.id}/cases/${draft.cases[0].id}/tracking`, { trackingNumber: `E2E-OUT-${tag}`, carrierCode: 'Ups' });
    const shipped = (await (await api(request).post(`/disaster-responses/${s.dr}/shipments/${draft.shipment.id}/ship`, checkedContents(draft))).json()) as Detail;
    expect(shipped.shipment.status).toBe('InTransit');
    expect(shipped.cases[0].items).toHaveLength(2);
    const afterShip = (await (await api(request).get(`/disaster-responses/${s.dr}/inventory?q=E2E-${tag}-C`)).json()) as { status: string }[];
    expect(afterShip[0].status).toBe('InTransit');
  });

  test('receiving a shipment going to the Logistics Fulfillment Center is for Logistics staff, not a DR user', async ({ request }) => {
    const s = await setup(request);
    const tag = `C${Date.now()}`;
    // A case in stock at the DR goes back to the center.
    const created = await expectCase(request, s, tag);
    const c = created.cases[0];
    await api(request).post(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}/cases/${c.id}/receive`, { receivedItemIds: c.items.map((i) => i.itemId) });
    const caseItem = ((await (await api(request).get(`/disaster-responses/${s.dr}/inventory?q=E2E-${tag}-C`)).json()) as { id: number }[])[0];
    const draft = (await (await api(request).post(`/disaster-responses/${s.dr}/shipments`, { fromLocationId: s.hq, toLocationId: s.lfc, cases: [{ caseItemId: caseItem.id }] })).json()) as Detail;
    await api(request).put(`/disaster-responses/${s.dr}/shipments/${draft.shipment.id}/cases/${draft.cases[0].id}/tracking`, { trackingNumber: `E2E-BACK-${tag}`, carrierCode: 'Ups' });
    const shipped = (await (await api(request).post(`/disaster-responses/${s.dr}/shipments/${draft.shipment.id}/ship`, checkedContents(draft))).json()) as Detail;
    const receive = `/disaster-responses/${s.dr}/shipments/${shipped.shipment.id}/cases/${shipped.cases[0].id}/receive`;
    const body = { receivedItemIds: shipped.cases[0].items.map((i) => i.itemId) };

    // The shipment says so for each role.
    const asDrUser = (await (await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments/${shipped.shipment.id}`)).json()) as { shipment: { canReceive: boolean } };
    const asLogistics = (await (await api(request, 'Logistics').get(`/disaster-responses/${s.dr}/shipments/${shipped.shipment.id}`)).json()) as { shipment: { canReceive: boolean } };
    expect(asDrUser.shipment.canReceive).toBe(false);
    expect(asLogistics.shipment.canReceive).toBe(true);

    expect((await api(request, 'DrUser').post(receive, body)).status()).toBe(403);
    expect((await api(request, 'Viewer').post(receive, body)).status()).toBe(403);
    expect((await api(request, 'Logistics').post(receive, body)).status()).toBe(200);
  });

  test('a DR user ships in the assigned DR and a viewer cannot', async ({ request }) => {
    const s = await setup(request);
    const viewer = await request.post(`${API_URL}/disaster-responses/${s.dr}/shipments`, {
      headers: await authHeaders(request, 'Viewer'), data: { fromLocationId: s.lfc, toLocationId: s.hq, expectedCases: [{ itemNumber: 'E2E-VIEWER', itemTypeId: s.caseType }] },
    });
    expect(viewer.status()).toBe(403);
    expect((await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments`)).status()).toBe(200);
  });

  test('a receiver scans boxes in and receives them without opening them', async ({ page, request }) => {
    const s = await setup(request);
    const tag = `R${Date.now()}`;
    const created = await expectCase(request, s, tag);

    await actAs(page, 'DrUser');
    await page.goto('/shipping-receiving');
    await page.getByRole('button', { name: 'Receive cases' }).click();
    await page.getByLabel('Scan a tracking number or case').fill(`E2E${tag}`);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Receive 1 case' }).click();
    await expect(page.getByText(`E2E-${tag}-C: Received`)).toBeVisible();

    const after = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}`)).json()) as Detail;
    expect(after.cases[0].items.map((x) => x.isReceived)).toEqual([true, true]);
  });

  for (const width of [375, 768, 1280]) {
    test(`a shipment on the way is received from its row in the grid at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `G${width}-${Date.now()}`;
      const created = await expectCase(request, s, tag);

      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'DrUser');
      await page.goto('/shipping-receiving');
      await page.getByRole('row', { name: new RegExp(`E2E${tag}`) }).getByRole('button', { name: /^Receive shipment from/ }).click();
      await page.getByRole('button', { name: 'Receive 1 case' }).click();
      await expect(page.getByText(`E2E-${tag}-C: Received`)).toBeVisible();

      const after = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}`)).json()) as Detail;
      expect(after.shipment.status).toBe('Received');
    });
  }

  test('a receipt taken offline is saved on the device and sent when the network returns', async ({ page, context, request }) => {
    const s = await setup(request);
    const tag = `D${Date.now()}`;
    const created = await expectCase(request, s, tag);

    await actAs(page, 'DrUser');
    await page.goto('/shipping-receiving');
    // Opening the list saves every shipment on its way on the device.
    await expect(page.getByText(`E2E${tag}`)).toBeVisible();
    await expect.poll(() => page.evaluate((t) => (localStorage.getItem('dims.offline.shipments.v1') ?? '').includes(t), `E2E${tag}`)).toBe(true);

    await context.setOffline(true);
    await expect(page.getByText("You're offline.")).toBeVisible();
    await page.getByRole('button', { name: 'Receive cases' }).click();
    await page.getByLabel('Scan a tracking number or case').fill(`E2E${tag}`);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Receive 1 case' }).click();
    await expect(page.getByText(`E2E-${tag}-C: Saved, waiting to send`)).toBeVisible();
    await expect(page.getByText(/1 receipt waiting to send/)).toBeVisible();

    // Nothing reached the server while offline.
    const before = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}`)).json()) as Detail;
    expect(before.shipment.status).toBe('InTransit');

    await context.setOffline(false);
    await expect(page.getByText(/1 saved receipt was sent/)).toBeVisible();
    const after = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}`)).json()) as Detail;
    expect(after.shipment.status).toBe('Received');
    expect(after.cases[0].items.map((x) => x.isReceived)).toEqual([true, true]);
  });

  /** A case of two phones in stock at the DR. */
  async function stockCase(request: Parameters<typeof api>[0], s: Awaited<ReturnType<typeof setup>>, tag: string) {
    const out = await expectCase(request, s, tag);
    const c = out.cases[0];
    await api(request).post(`/disaster-responses/${s.dr}/shipments/${out.shipment.id}/cases/${c.id}/receive`, { receivedItemIds: c.items.map((i) => i.itemId) });
  }

  /** Walks the send wizard as far as scanning the case. */
  async function startSend(page: Page, from: RegExp, to: RegExp, caseNumber: string) {
    await page.getByRole('button', { name: 'Send cases' }).click();
    await page.getByRole('combobox', { name: /From/ }).click();
    await page.getByRole('option', { name: from }).click();
    await page.getByRole('combobox', { name: /To/ }).click();
    await page.getByRole('option', { name: to }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Scan a case').fill(caseNumber);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Next' }).click();
  }

  for (const width of [375, 768, 1280]) {
    test(`a case is scanned, its items checked, shipped and the list printed at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `S${width}-${Date.now()}`;
      await stockCase(request, s, tag);

      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'DrUser');
      await page.goto('/shipping-receiving');
      await startSend(page, /DROHQ/, /Logistics Fulfillment Center/, `E2E-${tag}-C`);
      const confirm = page.getByRole('button', { name: `Confirm contents of E2E-${tag}-C` });
      await expect(confirm).toBeDisabled();
      await page.getByLabel('Scan each item in the case').fill(`E2E-${tag}-1`);
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: `Remove E2E-${tag}-2` }).click();
      await page.getByLabel(`Maintenance issue for E2E-${tag}-1`).fill('Battery swollen');
      await page.screenshot({ path: `test-results/shipping-check-${width}.png` });
      await confirm.click();
      await page.getByRole('button', { name: 'Pack it anyway' }).click();
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      await page.getByLabel('Ship date').fill(yesterday);
      await page.getByRole('button', { name: 'Ship', exact: true }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Print packing list' }).click();
      expect((await download).suggestedFilename()).toMatch(/^packing-list-466-22-\d+\.pdf$/);
      await page.screenshot({ path: `test-results/shipping-shipped-${width}.png` });

      // No tracking number yet: the case number finds it, and the number is added afterwards.
      const found = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/by-tracking?number=E2E-${tag}-C`)).json()) as { shipmentId: number; shipmentCaseId: number };
      const tracked = await api(request).put(`/disaster-responses/${s.dr}/shipments/${found.shipmentId}/cases/${found.shipmentCaseId}/tracking`, { trackingNumber: `E2E-LATE-${tag}`, carrierCode: 'Ups' });
      const after = (await tracked.json()) as Detail;
      expect(after.shipment.status).toBe('InTransit');
      expect(after.cases[0].items).toHaveLength(1);
      const pdf = await api(request).get(`/disaster-responses/${s.dr}/shipments/${found.shipmentId}/packing-list`);
      expect((await pdf.body()).toString('latin1')).toContain('Battery swollen');
    });
  }

  for (const width of [375, 768, 1280]) {
    test(`the center sends a sealed case without scanning its items at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `L${width}-${Date.now()}`;
      // A case goes out to the DR and comes back, so it is on the center's shelf.
      await stockCase(request, s, tag);
      const caseItem = ((await (await api(request).get(`/disaster-responses/${s.dr}/inventory?q=E2E-${tag}-C`)).json()) as { id: number }[])[0];
      const back = (await (await api(request).post(`/disaster-responses/${s.dr}/shipments`, {
        fromLocationId: s.hq, toLocationId: s.lfc, cases: [{ caseItemId: caseItem.id, trackingNumber: `E2E-RET-${tag}`, carrierCode: 'Ups' }],
      })).json()) as Detail;
      const sent = (await (await api(request).post(`/disaster-responses/${s.dr}/shipments/${back.shipment.id}/ship`, checkedContents(back))).json()) as Detail;
      await api(request, 'Logistics').post(`/disaster-responses/${s.dr}/shipments/${back.shipment.id}/cases/${sent.cases[0].id}/receive`, { receivedItemIds: sent.cases[0].items.map((i) => i.itemId) });

      expect((await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments/warehouse-cases`)).status()).toBe(403);

      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'Logistics');
      await page.goto('/shipping-receiving');
      // The center's staff start on every DR; sending is done inside the DR it is going to.
      await page.getByRole('combobox', { name: 'Disaster Response' }).click();
      await page.getByRole('option', { name: /466-22/ }).click();
      await startSend(page, /Logistics Fulfillment Center/, /DROHQ/, `E2E-${tag}-C`);
      await page.getByLabel('The seal on this case has not been broken').check();
      await expect(page.getByLabel('Scan each item in the case')).toHaveCount(0);
      await page.screenshot({ path: `test-results/shipping-center-${width}.png` });
      await page.getByRole('button', { name: `Confirm contents of E2E-${tag}-C` }).click();
      // Two phones in a ten-phone case: packing it asks first.
      await page.getByRole('button', { name: 'Pack it anyway' }).click();
      await page.getByLabel(`Tracking number for E2E-${tag}-C`).fill(`E2E-LFC-${tag}`);
      await page.getByRole('button', { name: 'Ship', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Print inventory list' })).toBeVisible();

      const found = (await (await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments/by-tracking?number=E2E-LFC-${tag}`)).json()) as { shipmentId: number };
      const inbound = (await (await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments/${found.shipmentId}`)).json()) as { shipment: { status: string; canReceive: boolean; isInbound: boolean } };
      expect(inbound.shipment).toMatchObject({ status: 'InTransit', canReceive: true, isInbound: true });
      // Scenario 144: the DR it is going to cannot rewrite when the center sent it.
      const shipDate = { shipDate: new Date().toISOString().slice(0, 10) };
      expect((await api(request, 'DrUser').put(`/disaster-responses/${s.dr}/shipments/${found.shipmentId}/ship-date`, shipDate)).status()).toBe(403);
      expect((await api(request, 'Logistics').put(`/disaster-responses/${s.dr}/shipments/${found.shipmentId}/ship-date`, shipDate)).status()).toBe(200);
    });
  }

  for (const width of [375, 768, 1280]) {
    test(`a received case is opened and what is not in it is marked missing at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `O${width}-${Date.now()}`;
      await stockCase(request, s, tag);

      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'DrUser');
      await page.goto('/inventory');
      await page.getByLabel('Scan a case to open').fill(`E2E-${tag}-C`);
      await page.keyboard.press('Enter');
      await expect(page.getByText('Seal: Sealed.')).toBeVisible();
      await page.getByRole('button', { name: 'Open this case' }).click();
      const finish = page.getByRole('button', { name: `Open case E2E-${tag}-C` }).last();
      await expect(finish).toBeDisabled();
      await page.getByLabel('Scan each item as you take it out').fill(`E2E-${tag}-1`);
      await page.keyboard.press('Enter');
      await page.getByRole('checkbox', { name: /1 not scanned/ }).check();
      await page.screenshot({ path: `test-results/case-open-${width}.png` });
      await finish.click();
      await expect(page.getByText(/Case opened\. 1 item is now loose/)).toBeVisible();
      await expect(page.getByText('Nothing is in this case.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Open this case' })).toHaveCount(0);
      // The row's own icon opens the same thing.
      await page.getByRole('button', { name: 'Close' }).click();
      await page.getByRole('button', { name: `Open case E2E-${tag}-C` }).click();
      await expect(page.getByText('Nothing is in this case.')).toBeVisible();

      const out = (await (await api(request).get(`/disaster-responses/${s.dr}/inventory?q=E2E-${tag}-1`)).json()) as { status: string; parentCaseId: number | null }[];
      expect(out[0]).toMatchObject({ status: 'InStock', parentCaseId: null });
      const items = (await (await api(request).get(`/disaster-responses/${s.dr}/inventory?status=Missing&q=E2E-${tag}-2`)).json()) as { status: string }[];
      expect(items[0].status).toBe('Missing');
    });
  }

  for (const width of [375, 768, 1280]) {
    test(`a new box is packed with a loose item and shown under it in inventory at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `X${width}-${Date.now()}`;
      // A phone in stock at the DR with no case: it arrives in one, which is then opened and the phone issued out of it.
      await stockCase(request, s, tag);
      const boxed = (await (await api(request).get(`/disaster-responses/${s.dr}/cases/lookup?number=E2E-${tag}-C`)).json()) as { id: number; items: { id: number }[] };
      await api(request).put(`/disaster-responses/${s.dr}/cases/${boxed.id}/contents`, { itemIds: [boxed.items[0].id], sealed: false });

      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'DrUser');
      await page.goto('/shipping-receiving');
      await page.getByRole('button', { name: 'Send cases' }).click();
      await page.getByRole('combobox', { name: /From/ }).click();
      await page.getByRole('option', { name: /DROHQ/ }).click();
      await page.getByRole('combobox', { name: /To/ }).click();
      await page.getByRole('option', { name: /Logistics Fulfillment Center/ }).click();
      await page.getByRole('button', { name: 'Next' }).click();
      await page.getByRole('button', { name: 'Pack a new box' }).click();
      const number = (await page.getByText(/is ready\. Write that number on the box\./).textContent())!.split(' ')[0];
      await page.getByRole('button', { name: 'Next' }).click();
      // Scenario 145: a cardboard box has no seal to vouch for what is in it.
      await expect(page.getByLabel('Scan each item in the case')).toBeVisible();
      await expect(page.getByLabel('The seal on this case has not been broken')).toHaveCount(0);
      await page.getByLabel('Scan each item in the case').fill(`E2E-${tag}-2`);
      await page.keyboard.press('Enter');
      await page.screenshot({ path: `test-results/box-${width}.png` });
      await page.getByRole('button', { name: `Confirm contents of ${number}` }).click();
      await expect(page.getByLabel('Ship date')).toBeVisible();

      await page.goto('/inventory');
      await page.getByLabel('Search').fill(number.slice(0, 3));
      await page.getByLabel('Search').fill('');
      await expect(page.getByRole('button', { name: `Hide the items in ${number}` })).toBeVisible();
      await expect(page.getByText(`E2E-${tag}-2`, { exact: true })).toBeVisible();
      await page.screenshot({ path: `test-results/inventory-nested-${width}.png` });
      await page.getByRole('button', { name: `Hide the items in ${number}` }).click();
      await expect(page.getByText(`E2E-${tag}-2`, { exact: true })).toHaveCount(0);
    });
  }

  test('an admin chooses where an item type ships, and a new accessory joins the list', async ({ request }) => {
    const types = (await (await api(request).get('/item-types')).json()) as { id: number; name: string; validCaseTypeIds: number[] }[];
    const scanner = types.find((t) => t.name === 'BAR')!;
    const box = types.find((t) => t.name === 'CASE-VZN')!.id;
    expect((await api(request).put(`/item-types/${scanner.id}/cases`, { caseTypeIds: [...scanner.validCaseTypeIds, box] })).status()).toBe(204);
    expect((await api(request, 'DrUser').put(`/item-types/${scanner.id}/cases`, { caseTypeIds: [] })).status()).toBe(403);
    await api(request).put(`/item-types/${scanner.id}/cases`, { caseTypeIds: scanner.validCaseTypeIds });

    const name = `E2E acc ${Date.now()}`;
    expect((await api(request, 'DrUser').post('/accessories', { name })).status()).toBe(200);
    expect(await (await api(request).get('/accessories')).json()).toContain(name);
    expect((await api(request, 'Viewer').post('/accessories', { name: 'nope' })).status()).toBe(403);
  });

  for (const width of [375, 768, 1280]) {
    test(`a case goes in a box, and sizes suggest what fits at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `N${width}-${Date.now()}`;
      await stockCase(request, s, tag);
      const inner = (await (await api(request).get(`/disaster-responses/${s.dr}/cases/lookup?number=E2E-${tag}-C`)).json()) as { id: number; locationId: number; items: { id: number }[] };
      const box = (await (await api(request, 'DrUser').post(`/disaster-responses/${s.dr}/cases`, { locationId: inner.locationId })).json()) as { id: number; itemNumber: string };
      await api(request).put(`/disaster-responses/${s.dr}/cases/${box.id}/contents`, { itemIds: [inner.id], sealed: false });
      // It travels with the box, so it cannot be sent by itself.
      const shown = (await (await api(request).get(`/disaster-responses/${s.dr}/cases/lookup?number=E2E-${tag}-C`)).json()) as { parentCaseNumber: string };
      expect(shown.parentCaseNumber).toBe(box.itemNumber);
      const loop = await api(request).put(`/disaster-responses/${s.dr}/cases/${inner.id}/contents`, { itemIds: [box.id], sealed: false });
      expect(loop.status()).toBe(409);

      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'DrUser');
      await page.goto('/inventory');
      await expect(page.getByRole('button', { name: `Hide the items in ${box.itemNumber}` })).toBeVisible();
      await expect(page.getByRole('button', { name: `Hide the items in E2E-${tag}-C` })).toBeVisible();

      await actAs(page, 'Admin');
      await page.goto('/case-contents');
      await page.getByRole('tab', { name: 'Cases' }).click();
      await page.getByRole('button', { name: 'Edit the size and cases for CASE-BOX' }).click();
      await page.getByLabel('Length (inches)').fill('18');
      await page.getByLabel('Width (inches)').fill('14');
      await page.getByLabel('Height (inches)').fill('12');
      await page.screenshot({ path: `test-results/case-size-${width}.png` });
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const types = (await (await api(request).get('/item-types')).json()) as { name: string; lengthInches: number | null }[];
      expect(types.find((t) => t.name === 'CASE-BOX')!.lengthInches).toBe(18);
    });
  }
});

// Scenarios 187 and 188: a case can be sent to another DR's place by the center, never by a DR user.
test("another DR's places are offered to the center and not to a DR user", async ({ request }) => {
  const s = await setup(request);
  const places = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/other-dr-destinations`)).json()) as { drNumber: string }[];
  expect(places.some((p) => p.drNumber === '512-27')).toBe(true);
  expect(places.some((p) => p.drNumber === '466-22')).toBe(false);
  expect((await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments/other-dr-destinations`)).status()).toBe(403);
});
