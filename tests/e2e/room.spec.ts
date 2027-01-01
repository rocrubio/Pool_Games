import { expect, test } from '@playwright/test';
import { choose, go, home, lowQuality, watch } from './club';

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

test('a glass is sipped, put down and picked up, and blurs the picture', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
  await expect(page.locator('body[data-people=ready]')).toBeAttached({ timeout: 30_000 });
  const meter = page.getByRole('meter', { name: 'Drunkmeter' });
  await expect(meter).toBeHidden();
  const words = (text: RegExp): Promise<void> =>
    expect(meter).toHaveAttribute('aria-valuetext', text, { timeout: 30_000 });
  const order = async (): Promise<void> => {
    await go(page, 'The bar');
    await page.getByRole('button', { name: /^Whisky/ }).click();
    await page.getByRole('button', { name: 'Step back' }).click();
    await expect(page.locator('.hub')).toBeVisible();
  };

  await order();
  await words(/6 of 6 sips left/);
  await page.keyboard.press('x');
  await words(/5 of 6 sips left/);
  await page.keyboard.press('b');
  await words(/Nothing in your hand/);
  await expect(page.locator('.hub .use')).toContainText('Pick up your whisky');
  await page.keyboard.press('b');
  await words(/5 of 6 sips left/);

  // Held down, the glass is drunk up. Three of them are felt.
  for (let i = 0; i < 3; i++) {
    if (i) await order();
    await page.keyboard.down('x');
    await words(/0 of 6 sips left|Nothing in your hand/);
    await page.keyboard.up('x');
  }
  await words(/soft edges/i);

  const blur = (): Promise<string> =>
    page
      .locator('canvas')
      .first()
      .evaluate((c) => (c as HTMLElement).style.filter);
  await home(page);
  await expect.poll(blur).toContain('blur');
  await choose(page, '8-ball');
  // The room behind the picker stays blurred; what one has to read never is.
  await expect(page.locator('#ui')).toHaveCSS('filter', 'none');
  await page.getByRole('button', { name: /^Practise/ }).click();
  await expect.poll(blur).toContain('blur');
  await page.keyboard.press('Escape');
  await expect(page.locator('#ui')).toHaveCSS('filter', 'none');
  expect(errors).toEqual([]);
});
