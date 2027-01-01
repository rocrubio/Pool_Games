import { expect, test } from '@playwright/test';
import { go, lowQuality, watch } from './club';

test('walks up to a table with the keys and uses it', async ({ page }) => {
  const errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
  await expect(page.locator('body[data-people=ready]')).toBeAttached({ timeout: 30_000 });
  const use = page.locator('.hub .use');
  await page.keyboard.down('w');
  await expect(use).toHaveText(/Play 8-ball/);
  await page.keyboard.up('w');
  await page.keyboard.press('e');
  await expect(page.getByRole('button', { name: 'Rack them up' })).toBeVisible();
  // The keys do nothing in there, and you are still at the table afterwards.
  await page.keyboard.press('s');
  await page.keyboard.press('Escape');
  await expect(use).toHaveText(/Play 8-ball/);
  expect(errors).toEqual([]);
});

test('a drink is felt after a while, and only blurs the picture while aiming', async ({ page }) => {
  await lowQuality(page);
  await page.goto('./');
  await expect(page.locator('body[data-people=ready]')).toBeAttached({ timeout: 30_000 });
  await go(page, 'The bar');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Whisky/ }).click();
  await expect(page.locator('.feeling')).toHaveText(/soft edges/, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Step back' }).click();
  const blur = (): Promise<string> =>
    page
      .locator('canvas')
      .first()
      .evaluate((c) => (c as HTMLElement).style.filter);
  expect(await blur()).toBe('');
  await go(page, '8-ball');
  await page.getByRole('button', { name: /^Practise/ }).click();
  await expect.poll(blur).toContain('blur');
  await page.keyboard.press('Escape');
  await expect.poll(blur).toBe('');
});
