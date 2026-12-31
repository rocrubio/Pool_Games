import { expect, test, type Page } from '@playwright/test';

const phase = (p: Page, name: string) =>
  expect(p.locator('body')).toHaveAttribute('data-phase', name, { timeout: 40_000 });

/** A shot too soft to reach any ball from behind the head string. */
async function softShot(page: Page): Promise<void> {
  await page.keyboard.press('Space');
  await expect(page.locator('body')).not.toHaveAttribute('data-phase', 'aim');
  await phase(page, 'aim');
}

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() =>
    localStorage.setItem('last-frame.settings', JSON.stringify({ quality: 'low' })),
  );
  await page.goto('./');
  await page.getByRole('button', { name: 'Match on this screen' }).click();
});
test.afterEach(() => expect(errors).toEqual([]));

test('9-ball: fouls, Why? link, warning, three fouls and a rematch', async ({ page }) => {
  await page.getByLabel('Game').selectOption('9-ball');
  await page.getByLabel('Player 1').fill('Ann');
  await page.getByRole('button', { name: 'Start match' }).click();
  await page.mouse.move(640, 200);
  await page.mouse.wheel(0, -100);
  await softShot(page);
  await expect(page.locator('#last')).toContainText('The cue ball hit nothing');
  await expect(page.locator('#hint')).toContainText('Ball in hand');

  await page.locator('.practice').getByRole('button', { name: 'Why?' }).click();
  await expect(page.getByRole('tab', { name: '9-ball' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('article.target h3')).toHaveText('Wrong ball first');
  await expect(page.locator('article.target')).toBeInViewport();
  await page.keyboard.press('Escape');

  for (let i = 0; i < 3; i++) await softShot(page);
  await expect(page.locator('#hint')).toContainText('a third loses the frame');
  await softShot(page);
  await expect(page.locator('#last')).toContainText('Third foul in a row');
  await expect(page.locator('.choice')).toContainText('won the match, 1–0');
  await page.getByRole('button', { name: 'Rematch' }).click();
  await expect(page.locator('.team b')).toHaveText(['0', '0']);
});

test('8-ball: break options, calling a ball and pocket, safety, concede', async ({ page }) => {
  await page.getByRole('button', { name: 'Start match' }).click();
  await page.mouse.move(640, 200);
  await page.mouse.wheel(0, -100);
  await softShot(page);
  await expect(page.locator('#last')).toContainText('Illegal break');
  await expect(page.locator('.choice button')).toHaveText([
    'Play the table as it is',
    'Rack and break',
    'Rack, same player breaks again',
  ]);
  await page.getByRole('button', { name: 'Play the table as it is' }).click();

  await page.keyboard.press('v');
  await page.waitForTimeout(1500);
  const canvas = page.locator('#view');
  const sweep = async (xs: number[], y: number): Promise<number> => {
    for (const x of xs) {
      await page.mouse.move(x, y);
      if ((await canvas.getAttribute('style'))?.includes('pointer')) return x;
    }
    throw new Error('nothing to click');
  };
  const range = (from: number, to: number) =>
    Array.from({ length: (to - from) / 6 }, (_, i) => from + i * 6);
  const x = await sweep(range(850, 1150), 328);
  await page.mouse.click(x + 3, 328);
  await expect(page.locator('#call')).toHaveText(/Call: the \d+, click a pocket/);
  await page.keyboard.press('Space');
  await expect(page.locator('.toast')).toHaveText('Click a pocket');
  let pocket = 0;
  for (let y = 60; y < 200 && !pocket; y += 8) {
    pocket = await sweep(range(270, 340), y).catch(() => 0);
    if (pocket) await page.mouse.click(pocket, y);
  }
  await expect(page.locator('#call')).toHaveText(/in the top left pocket/);
  await phase(page, 'aim');

  await page.keyboard.press('s');
  await expect(page.locator('#call')).toHaveText('Safety called');
  await page.getByRole('button', { name: 'Concede' }).click();
  await page.getByRole('button', { name: 'No, play on' }).click();
  await page.getByRole('button', { name: 'Concede' }).click();
  await page.getByRole('button', { name: 'Yes, concede' }).click();
  await expect(page.locator('.choice')).toContainText('won the match');
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.locator('#edit')).toBeVisible();
});
