import { test, expect } from '@playwright/test';

test('nested iframes: pay a bill through checkout → payment frames', async ({ page }) => {
  await page.goto('/?latency=off#/patient/billing');
  await page.getByRole('button', { name: 'Pay now' }).first().click();
  const checkout = page.frameLocator('iframe[title="Checkout"]');
  const payment = checkout.frameLocator('iframe[title="Card payment"]');
  await checkout.getByLabel('Name on account').fill('Maya Thompson');
  await checkout.getByLabel('Billing ZIP code').fill('95112');
  await payment.getByLabel('Card number').fill('4242424242424242');
  await payment.getByLabel('Expiry (MM/YY)').fill('1229');
  await payment.getByLabel('CVC').fill('123');
  await payment.getByRole('button', { name: 'Authorize card' }).click();
  await checkout.getByRole('button', { name: /^Pay \$/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Payment received' })).toBeVisible();
});

test('flaky API: force a 500 with page.route and assert the Retry card', async ({ page }) => {
  await page.route('**/api/prescriptions', (r) => r.fulfill({ status: 500, json: { error: 'internal_error', message: 'Upstream service failed' } }));
  await page.goto('/?latency=off#/patient/meds');
  await expect(page.getByRole('alert')).toContainText('Error 500');
  await page.unroute('**/api/prescriptions');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: /Request (refill|renewal)/ }).first()).toBeVisible();
});

test('new tab + download: visit summary PDF', async ({ page }) => {
  await page.goto('/?latency=off#/patient/appointments');
  await page.getByRole('tab', { name: 'Past' }).click();
  const [summary] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: /Visit summary/ }).first().click()]);
  await expect(summary.getByRole('heading', { name: 'After-visit summary' })).toBeVisible();
  const [download] = await Promise.all([summary.waitForEvent('download'), summary.getByRole('button', { name: 'Download PDF' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
});

test('native dialog: cancel an appointment', async ({ page }) => {
  await page.goto('/?latency=off#/patient/appointments');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Cancel visit' }).first().click();
  await expect(page.getByText('Visit cancelled.')).toBeVisible();
});
