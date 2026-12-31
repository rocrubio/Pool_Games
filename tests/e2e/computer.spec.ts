import { expect, test } from '@playwright/test';

// Few pixels: the software renderer is slow.
test.use({ viewport: { width: 800, height: 500 } });

test('plays the computer with the network switched off', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() =>
    localStorage.setItem('last-frame.settings', JSON.stringify({ quality: 'low' })),
  );
  await page.goto('./', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Play the computer' }).click();
  await context.setOffline(true);
  await page.getByLabel('Game').selectOption('9-ball');
  await expect(page.getByLabel('Seat 2 is')).toHaveValue('medium');
  await page.getByLabel('Seat 2 is').selectOption('hard');
  await page.getByRole('button', { name: 'Start match' }).click();
  await expect(page.locator('.team').nth(1)).toContainText('Computer (Hard)');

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

test('keeps statistics and sound settings, and clears everything', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Mute music').check();
  await page.getByLabel('Graphics').selectOption('low');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Play the computer' }).click();
  await page.getByRole('button', { name: 'Start match' }).click();
  await page.getByRole('button', { name: 'Concede', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede' }).click();
  await expect(page.locator('.choice')).toContainText('Computer (Medium) won the match');
  await page.getByRole('button', { name: 'Main menu' }).click();

  await page.reload();
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByRole('row', { name: /^8-ball/ })).toContainText('0–1');
  await expect(page.getByRole('row', { name: /^Computer \(Medium\)/ })).toContainText('0%');
  await expect(page.locator('.past li')).toContainText('Lost');
  await page.getByRole('button', { name: 'Clear all saved data' }).click();
  await page.getByRole('button', { name: /^Really\?/ }).click();
  await page.waitForLoadState();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Mute music')).not.toBeChecked();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.locator('.stats')).toContainText('it will show up here');
});
