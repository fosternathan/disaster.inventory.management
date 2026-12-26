import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { actAs, api } from './helpers';

// Scenarios 165 to 167 in docs/test-scenarios.md, with the sample shipper file.
test('a shipper file is previewed and becomes an expected shipment', async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await actAs(page, 'Admin');
  await page.goto('/shipping-receiving');
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const stamp = String(Date.now() % 1_000_000);
  const file = readFileSync('../docs/features/shipper-import-sample.csv', 'utf8').replaceAll('IMP-', `I${stamp}-`).replace('794611112222', `7946${stamp}`);

  await page.getByRole('combobox', { name: 'Disaster Response' }).click();
  await page.getByRole('option', { name: /466-22/ }).click();
  await page.getByRole('button', { name: 'Import shipper file' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'sample.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await expect(dialog.getByText('1 case(s) with 2 item(s); 1 line(s) left out.')).toBeVisible();
  await dialog.getByRole('combobox', { name: /Arriving at/ }).click();
  await page.getByRole('option').first().click();
  await dialog.getByRole('button', { name: 'Create shipment' }).click();
  // The preview closes and the new shipment opens once the API has created it.
  await expect(page.getByRole('button', { name: 'Create shipment' })).toHaveCount(0);
  await expect(page.getByText(`I${stamp}-BOX-1`).first()).toBeVisible();

  const dr = drs.find((d) => d.drNumber === '466-22')!.id;
  const items = (await (await api(request).get(`/disaster-responses/${dr}/inventory`)).json()) as { itemNumber: string }[];
  expect(items.map((i) => i.itemNumber)).toContain(`I${stamp}-LT-1`);
});

// Scenario 176 in docs/test-scenarios.md.
test('a shipment downloads as a shipper file in the columns the import reads', async ({ request }) => {
  const drs = (await (await api(request).get('/disaster-responses')).json()) as { id: number; drNumber: string }[];
  const base = `/disaster-responses/${drs.find((d) => d.drNumber === '466-22')!.id}`;
  const shipments = (await (await api(request).get(`${base}/shipments`)).json()) as { id: number }[];
  const file = await api(request).get(`${base}/shipments/${shipments[0].id}/shipper-file`);
  expect(file.status()).toBe(200);
  expect(await file.text()).toContain('CaseNumber,TrackingNumber,ItemNumber,SerialNumber,Description');
});
