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
