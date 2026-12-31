import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const tray = (page: Page, name: string) => page.getByRole('region', { name: `Tray ${name}` });
const agree = (page: Page) => page.getByText('Both trays show the same orders.');

test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto('/');
  await expect(tray(page, 'A').getByText('Online. Everything is sent.')).toBeVisible();
  expect(problems).toEqual([]);
});

test('an order from one tray appears on the other', async ({ page }) => {
  await tray(page, 'A').getByRole('button', { name: 'Add one Leek soup' }).click();
  await expect(tray(page, 'B').getByRole('button', { name: 'Take $6.50' })).toBeVisible();
  await expect(agree(page)).toBeVisible();
});

test('the example shows the three rules and ends equal', async ({ page }) => {
  await page.getByRole('button', { name: 'Play the example' }).click();
  await expect(page.getByText('The trays show different orders.')).toBeVisible();
  await expect(tray(page, 'A').getByText('Offline. 2 changes saved here, not sent.')).toBeVisible();
  await expect(tray(page, 'A').getByText('Paid in full')).toBeVisible();

  await page.getByRole('button', { name: 'Reconnect both trays' }).click();
  await expect(agree(page)).toBeVisible();
  for (const name of ['A', 'B']) {
    await expect(tray(page, name).getByText('$11.50 is left to pay')).toBeVisible();
    await expect(tray(page, name).getByRole('button', { name: /Nut allergy/ })).toBeVisible();
    await expect(tray(page, name).getByRole('button', { name: /In a hurry/ })).toBeVisible();
  }

  await tray(page, 'B').getByRole('button', { name: /Nut allergy/ }).click();
  await expect(tray(page, 'A').getByRole('combobox', { name: 'Note' })).toHaveValue('Nut allergy');
  await tray(page, 'A').getByRole('button', { name: 'Take $11.50' }).click();
  await expect(tray(page, 'B').getByText('Paid in full')).toBeVisible();
});

test('opens and takes orders with the network really gone', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.reload();
  await tray(page, 'A').getByRole('button', { name: 'Add one Plum cake' }).click();
  await expect(tray(page, 'A').getByText(/The server cannot be reached. 1 change saved here/)).toBeVisible();
  await page.reload();
  await expect(tray(page, 'A').getByRole('button', { name: 'Take $7.00' })).toBeVisible();

  await context.setOffline(false);
  await expect(tray(page, 'B').getByRole('button', { name: 'Take $7.00' })).toBeVisible({ timeout: 10_000 });
});

test('a third tray opens on its own and joins the same shop', async ({ page, context }) => {
  await tray(page, 'A').getByRole('button', { name: 'Add one Smash burger' }).click();
  const opened = context.waitForEvent('page');
  await page.getByRole('link', { name: /Open a third tray/ }).click();
  const third = await opened;
  await expect(tray(third, 'C').getByRole('button', { name: 'Take $14.00' })).toBeVisible();
  await expect(tray(third, 'A')).toHaveCount(0);
  await tray(third, 'C').getByRole('button', { name: 'Add one Lemonade' }).click();
  await expect(tray(page, 'B').getByRole('button', { name: 'Take $18.50' })).toBeVisible();
});

test('works with the keyboard, has no accessibility errors and fits the screen', async ({ page }) => {
  const wifi = page.getByRole('switch', { name: 'Wi-Fi of tray B' });
  await wifi.focus();
  await page.keyboard.press('Space');
  await expect(wifi).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'Reconnect tray B' }).click();
  await page.getByRole('button', { name: 'Play the example' }).click();
  await page.getByRole('button', { name: 'Reconnect both trays' }).click();
  await expect(agree(page)).toBeVisible();

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
