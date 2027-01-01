import { expect, test, type Page } from '@playwright/test';
import { concede, lowQuality, phase, practise, rackUp, sameScreen, watch } from './club';

/** A shot too soft to reach any ball from behind the head string. */
async function softShot(page: Page): Promise<void> {
  await page.keyboard.press('Space');
  await expect(page.locator('body')).not.toHaveAttribute('data-phase', 'aim');
  await phase(page, 'aim');
}

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
});
test.afterEach(() => expect(errors).toEqual([]));

test('9-ball: fouls, Why? link, warning, three fouls and a rematch', async ({ page }) => {
  await sameScreen(page, '9-ball');
  await page.getByLabel('Player 1').fill('Ann');
  await rackUp(page);
  await expect(page.locator('#ball-on')).toContainText('the 1');
  await page.mouse.move(640, 200);
  await page.mouse.wheel(0, -100);
  await softShot(page);
  await expect(page.locator('.banner')).toContainText('Foul');
  await expect(page.locator('.banner')).toContainText('The cue ball hit nothing');
  await expect(page.locator('#hint')).toContainText('Ball in hand');

  await page.locator('.banner').getByRole('button', { name: 'Why?' }).click();
  await expect(page.getByRole('tab', { name: '9-ball' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('article.target h3')).toHaveText('Wrong ball first');
  await expect(page.locator('article.target')).toBeInViewport();
  await page.keyboard.press('Escape');

  for (let i = 0; i < 3; i++) await softShot(page);
  await expect(page.locator('#hint')).toContainText('A third loses the frame');
  await softShot(page);
  await expect(page.locator('#last')).toContainText('Third foul in a row');
  await expect(page.locator('.choice')).toContainText(/takes the match\s*1–0/);
  await page.getByRole('button', { name: 'Rematch' }).click();
  await expect(page.locator('.team[data-score="0"]')).toHaveCount(2);
});

test('8-ball: break options, calling a ball and pocket, safety, concede', async ({ page }) => {
  await sameScreen(page, '8-ball');
  await rackUp(page);
  await page.mouse.move(640, 200);
  await page.mouse.wheel(0, -100);
  await softShot(page);
  await expect(page.locator('.banner')).toContainText('Illegal break');
  await expect(page.locator('.choice button b')).toHaveText([
    'Play on',
    'Rack and break',
    'Break again',
  ]);
  await page.getByRole('button', { name: /^Play on/ }).click();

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
  // Aims past the balls, or the game would fill in the pocket by itself.
  await page.keyboard.down('d');
  await page.waitForTimeout(1200);
  await page.keyboard.up('d');
  await expect(page.locator('#call')).toHaveText('Call: click a ball');
  const x = await sweep(range(820, 940), 350);
  await page.mouse.click(x + 3, 350);
  await expect(page.locator('#call')).toHaveText(/Call: the \d+, click a pocket/);
  await page.keyboard.press('Space');
  await expect(page.locator('.toast')).toHaveText('Click a pocket');
  let pocket = 0;
  for (let y = 60; y < 200 && !pocket; y += 8) {
    pocket = await sweep(range(190, 240), y).catch(() => 0);
    if (pocket) await page.mouse.click(pocket, y);
  }
  await expect(page.locator('#call')).toHaveText(/in the top left pocket/);
  await phase(page, 'aim');

  await page.keyboard.press('f');
  await expect(page.locator('#call')).toHaveText('Safety called');
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Concede', exact: true }).click();
  await page.getByRole('button', { name: 'No, play on' }).click();
  await concede(page);
  await expect(page.locator('.choice')).toContainText('takes the match');
  await page.getByRole('button', { name: 'Back to the club' }).click();
  await practise(page);
});

test('snooker: foul options, free choice of who shoots, rules link', async ({ page }) => {
  await sameScreen(page, 'Snooker');
  await page.getByRole('radio', { name: '6', exact: true }).check();
  await rackUp(page);
  await expect(page.locator('#hint')).toContainText('inside the D');
  await expect(page.locator('#snooker')).toHaveText('Break 0 · 75 left · On: a red');
  await page.mouse.move(640, 200);
  await page.mouse.wheel(0, -100);
  await page.keyboard.press('Space');
  await expect(page.locator('.choice button b')).toHaveText(
    ['I shoot', 'They shoot again', 'Put them back'],
    { timeout: 40_000 },
  );
  expect((await page.locator('.points').allTextContents()).sort()).toEqual(['0', '4']);
  await page.locator('.banner').getByRole('button', { name: 'Why?' }).click();
  await expect(page.getByRole('tab', { name: 'Snooker' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('article.target h3')).toHaveText('Foul and a miss');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Put them back/ }).click();
  await expect(page.locator('#hint')).toContainText('inside the D');
});

test('cutthroat: three players, one concedes and two go on', async ({ page }) => {
  await sameScreen(page, 'Cutthroat');
  await expect(page.getByRole('textbox')).toHaveCount(3);
  await rackUp(page);
  await expect(page.locator('.team')).toHaveCount(3);
  await expect(page.locator('.chips .ball')).toHaveCount(15);
  await concede(page);
  await expect(page.locator('.chips .ball')).toHaveCount(10);
  await concede(page);
  await expect(page.locator('.choice')).toContainText('takes the match');
});
