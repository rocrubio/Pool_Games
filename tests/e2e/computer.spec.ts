import { expect, test } from '@playwright/test';
import { concede, go, lowQuality, rackUp, watch } from './club';

// Few pixels: the software renderer is slow.
test.use({ viewport: { width: 800, height: 500 } });
test.beforeEach(({ page }) => lowQuality(page));

test('plays the computer with the network switched off', async ({ page, context }) => {
  const errors = watch(page);
  await page.goto('./', { waitUntil: 'networkidle' });
  await context.setOffline(true);
  await go(page, '9-ball');
  await expect(page.getByRole('radio', { name: 'Noor' })).toBeChecked();
  await page.getByRole('radio', { name: 'Vesper' }).click();
  await rackUp(page);
  await expect(page.locator('.team').nth(1)).toContainText('Vesper');

  // One soft foul at most, if the person breaks. Then the computer plays its own shot.
  const mine = page.locator('body[data-turn="mine"][data-phase="aim"]');
  const rolling = page.locator('body[data-turn="theirs"][data-phase="roll"]');
  await expect(mine.or(rolling)).toBeAttached({ timeout: 30_000 });
  if (await mine.count()) {
    await page.mouse.move(400, 150);
    await page.mouse.wheel(0, -100);
    await page.keyboard.press('Space');
    await expect(page.locator('body[data-turn="theirs"][data-phase="aim"]')).toBeAttached({
      timeout: 30_000,
    });
    await expect(rolling).toBeAttached({ timeout: 30_000 });
  }
  expect(errors).toEqual([]);
});

test('shows who you are and who you play, and lets you change yourself', async ({ page }) => {
  await page.goto('./');
  await go(page, '8-ball');
  await expect(
    page.getByRole('heading', { name: 'Who do you want to play against?' }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Vesper, Expert' })).toBeVisible();
  await page.getByRole('button', { name: 'Change your look' }).click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ann');
  await page.getByRole('tab', { name: 'Face' }).press('ArrowRight');
  await page.getByRole('radio', { name: 'Afro' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  const own = page.getByRole('region', { name: 'You' });
  await expect(own).toContainText('Ann');
  await expect(own.locator('.face')).toHaveAttribute('data-look', /"hair":"afro"/);

  // In pairs it is clear who is on which side.
  await page.getByRole('radio', { name: '2 v 2' }).check();
  await page.getByRole('button', { name: /^On your side/ }).click();
  await expect(page.getByRole('heading', { name: 'Who do you want on your side?' })).toBeVisible();
  await page.getByRole('radio', { name: 'Tilly' }).click();
  await rackUp(page);
  await expect(page.locator('.team').first()).toContainText('Your side');
  await expect(page.locator('.team').first()).toContainText('Tilly');
  await expect(page.locator('.team').first().locator('[data-look]')).toHaveCount(1);
});

test('keeps the house book and sound settings, and clears everything', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Mute music').check();
  await page.getByRole('button', { name: 'Done' }).click();
  await go(page, '8-ball');
  await rackUp(page);
  await concede(page);
  await expect(page.locator('.choice')).toContainText('Noor takes the match');
  await page.getByRole('button', { name: 'Back to the club' }).click();

  await page.reload();
  await go(page, 'House book');
  await expect(page.getByRole('row', { name: /^8-ball/ })).toContainText('0–1');
  await expect(page.getByRole('row', { name: /^Noor/ })).toContainText('0%');
  await expect(page.getByRole('img', { name: 'Noor, 8-ball: not yet' })).toBeVisible();
  await expect(page.locator('.past li')).toContainText('Lost');
  await page.getByRole('button', { name: 'Clear all saved data' }).click();
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('button', { name: /^Really\?/ }).click(),
  ]);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Mute music')).not.toBeChecked();
  await page.keyboard.press('Escape');
  await go(page, 'House book');
  await expect(page.locator('.book')).toContainText('Nothing written yet');
});
