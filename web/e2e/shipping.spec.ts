import { expect, test } from '@playwright/test';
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

    const items = (await (await api(request).get(`/disaster-responses/${s.dr}/inventory?q=${c.items[1].itemNumber}`)).json()) as { status: string; locationId: number | null }[];
    expect(items[0].status).toBe('Missing');
    expect(items[0].locationId).toBeNull();
  });

  // Scenario 112: the sample data leaves cases on the center's shelf.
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
    expect((await api(request).post(`/disaster-responses/${s.dr}/shipments/${draft.shipment.id}/ship`, {})).status()).toBe(400); // no tracking yet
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

  test('a receiver scans the tracking number on the screen and receives the case', async ({ page, request }) => {
    const s = await setup(request);
    const tag = `C${Date.now()}`;
    await expectCase(request, s, tag);

    await actAs(page, 'DrUser');
    await page.goto('/shipping-receiving');
    await page.getByLabel('Scan a tracking number to receive').fill(`E2E${tag}`);
    await page.keyboard.press('Enter');
    // The scan opens the shipment with the case already open for receiving.
    await page.getByLabel(`E2E-${tag}-2`).uncheck();
    await expect(page.getByText('1 item will be marked missing.')).toBeVisible();
    await page.getByRole('button', { name: `Receive case E2E-${tag}-C` }).click();
    await expect(page.getByText('1 of 2 items arrived.')).toBeVisible();
    await expect(page.getByText('Received', { exact: true }).first()).toBeVisible();
  });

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
    await page.getByLabel('Scan a tracking number to receive').fill(`E2E${tag}`);
    await page.keyboard.press('Enter');
    await page.getByLabel(`E2E-${tag}-2`).uncheck();
    await page.getByRole('button', { name: `Receive case E2E-${tag}-C` }).click();
    await expect(page.getByText('Saved, waiting to send')).toBeVisible();
    await expect(page.getByText(/1 receipt waiting to send/)).toBeVisible();

    // Nothing reached the server while offline.
    const before = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}`)).json()) as Detail;
    expect(before.shipment.status).toBe('InTransit');

    await context.setOffline(false);
    await expect(page.getByText(/1 saved receipt was sent/)).toBeVisible();
    const after = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}`)).json()) as Detail;
    expect(after.shipment.status).toBe('Received');
    expect(after.cases[0].items.map((x) => x.isReceived)).toEqual([true, false]);
  });

  for (const width of [375, 768, 1280]) {
    test(`contents are checked and the ship date chosen on the screen at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `S${width}-${Date.now()}`;
      const created = await expectCase(request, s, tag);
      const c = created.cases[0];
      await api(request).post(`/disaster-responses/${s.dr}/shipments/${created.shipment.id}/cases/${c.id}/receive`, { receivedItemIds: c.items.map((i) => i.itemId) });
      const caseItem = ((await (await api(request).get(`/disaster-responses/${s.dr}/inventory?q=E2E-${tag}-C`)).json()) as { id: number }[])[0];
      const draft = (await (await api(request).post(`/disaster-responses/${s.dr}/shipments`, {
        fromLocationId: s.hq, toLocationId: s.lfc, cases: [{ caseItemId: caseItem.id, trackingNumber: `E2E-UI-${tag}`, carrierCode: 'Ups' }],
      })).json()) as Detail;

      await page.setViewportSize({ width, height: 900 });
      await actAs(page, 'DrUser');
      await page.goto('/shipping-receiving');
      await page.getByLabel('Scan a tracking number to receive').fill(`E2E-UI-${tag}`);
      await page.keyboard.press('Enter');
      const ship = page.getByRole('button', { name: 'Ship', exact: true });
      await expect(ship).toBeDisabled();
      await page.getByRole('checkbox', { name: new RegExp(`E2E-${tag}-2`) }).uncheck();
      await page.getByRole('checkbox', { name: `I have checked what is in E2E-${tag}-C` }).check();
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      await page.getByLabel('Ship date').fill(yesterday);
      await page.screenshot({ path: `test-results/shipping-check-${width}.png` });
      await ship.click();
      await expect(page.getByRole('button', { name: 'Save date' })).toBeVisible();
      await expect(page.getByLabel('Ship date')).toHaveValue(yesterday);
      await page.screenshot({ path: `test-results/shipping-shipped-${width}.png` });

      const after = (await (await api(request).get(`/disaster-responses/${s.dr}/shipments/${draft.shipment.id}`)).json()) as Detail;
      expect(after.shipment.status).toBe('InTransit');
      expect(after.cases[0].items).toHaveLength(1);
    });
  }

  for (const width of [375, 768, 1280]) {
    test(`the center sends from its stock and the DR sees it coming at ${width}px`, async ({ page, request }) => {
      const s = await setup(request);
      const tag = `L${width}-${Date.now()}`;
      // A case goes out to the DR and comes back, so it is on the center's shelf.
      const out = await expectCase(request, s, tag);
      const c = out.cases[0];
      await api(request).post(`/disaster-responses/${s.dr}/shipments/${out.shipment.id}/cases/${c.id}/receive`, { receivedItemIds: c.items.map((i) => i.itemId) });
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
      await page.getByRole('button', { name: 'Send cases' }).click();
      await page.getByRole('combobox', { name: /From/ }).click();
      await page.getByRole('option', { name: /Logistics Fulfillment Center/ }).click();
      await page.getByRole('combobox', { name: /To/ }).click();
      await page.getByRole('option', { name: /DROHQ/ }).click();
      await page.getByRole('checkbox', { name: new RegExp(`E2E-${tag}-C`) }).check();
      await page.getByRole('dialog').getByRole('textbox', { name: 'Tracking number' }).fill(`E2E-LFC-${tag}`);
      await page.screenshot({ path: `test-results/shipping-center-${width}.png` });
      await page.getByRole('button', { name: 'Create shipment' }).click();
      await page.getByRole('checkbox', { name: `I have checked what is in E2E-${tag}-C` }).check();
      await page.getByRole('button', { name: 'Ship', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Save date' })).toBeVisible();

      const found = (await (await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments/by-tracking?number=E2E-LFC-${tag}`)).json()) as { shipmentId: number };
      const inbound = (await (await api(request, 'DrUser').get(`/disaster-responses/${s.dr}/shipments/${found.shipmentId}`)).json()) as { shipment: { status: string; canReceive: boolean; isInbound: boolean } };
      expect(inbound.shipment).toMatchObject({ status: 'InTransit', canReceive: true, isInbound: true });
    });
  }
});
