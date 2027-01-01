import { expect, test, type Page } from '@playwright/test';
import { go, lowQuality, phase, practise, rackUp, sameScreen, watch } from './club';

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
  await expect(page.locator('.hub')).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));

/** Everything with text or a control must lie inside the window. */
async function fits(page: Page, where: string): Promise<void> {
  const out = await page.evaluate(() => {
    const scrolled = (el: Element): boolean => !!el.closest('.scroll');
    return [...document.querySelectorAll('#ui :is(button, input, h1, h2, h3, b, small, p, output)')]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !scrolled(el))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width && r.height)
      .filter(
        ({ r }) =>
          r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1,
      )
      .map(({ el }) => `${el.tagName} ${el.textContent}`);
  });
  expect(out, where).toEqual([]);
}

/** Two parts of the table screen that must never lie on top of each other. */
async function apart(page: Page, selectors: string[]): Promise<void> {
  const boxes = await Promise.all(
    selectors.map(async (s) => ({ s, r: await page.locator(s).first().boundingBox() })),
  );
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      if (!a.r || !b.r) continue;
      const clear =
        a.r.x + a.r.width <= b.r.x + 1 ||
        b.r.x + b.r.width <= a.r.x + 1 ||
        a.r.y + a.r.height <= b.r.y + 1 ||
        b.r.y + b.r.height <= a.r.y + 1;
      expect(clear, `${a.s} over ${b.s}`).toBe(true);
    }
  }
}

const SCREENS = [
  ['1', 'New game: 8-ball'],
  ['2', 'New game: 9-ball'],
  ['3', 'New game: Snooker'],
  ['4', 'New game: Cutthroat'],
  ['5', 'Play online'],
  ['6', 'Jukebox'],
  ['7', 'House book'],
  ['8', 'Your cue'],
  ['9', 'The bar'],
  ['0', 'You'],
] as const;

test('the number keys open every screen, and Esc leads back', async ({ page }) => {
  await fits(page, 'hub');
  for (const [key, name] of SCREENS) {
    await page.keyboard.press(key);
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
    await expect(page.locator('.hub')).toHaveCount(0);
    await fits(page, name);
    await page.keyboard.press('Escape');
    await expect(page.locator('.hub')).toBeVisible();
  }
  for (const name of ['Settings', 'How to play', 'Rules']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
    await fits(page, name);
    await page.keyboard.press('Escape');
    await expect(page.locator('.hub')).toBeVisible();
  }
});

test('picks a regular with the arrows and starts with Enter', async ({ page }) => {
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', { name: 'Noor' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Baptiste' })).toBeChecked();
  await page.keyboard.press('Enter');
  await expect(page.locator('.team')).toHaveCount(2);
  await expect(page.locator('.team').nth(1)).toContainText('Baptiste');
  await fits(page, 'match');

  // The choice is still there the next time.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await go(page, '9-ball');
  await expect(page.getByRole('radio', { name: 'Baptiste' })).toBeChecked();
});

test('seats two pairs, and three in cutthroat', async ({ page }) => {
  await go(page, 'Snooker');
  await page.getByRole('radio', { name: '2 v 2' }).check();
  await fits(page, 'snooker for four');
  await page.getByRole('button', { name: /^On your side/ }).click();
  await page.getByRole('button', { name: 'A friend at this computer' }).click();
  await expect(page.getByRole('button', { name: /^On your side: Player 3/ })).toBeVisible();
  await rackUp(page);
  await expect(page.locator('.team').first().locator('.name')).toHaveCount(2);
  await fits(page, 'snooker match');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await go(page, 'Cutthroat');
  // The person stays on their seat, so one regular is left.
  await expect(page.locator('.seat-mark')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Against you: Player 3/ })).toBeVisible();
});

test('nothing lies on top of anything else at the table', async ({ page }) => {
  await practise(page);
  const parts = ['.shot', '.actions', '.hints', '.deck-right', '.badge'];
  await apart(page, parts);
  await fits(page, 'practice');
  await page.keyboard.press('v');
  await apart(page, parts);
  await fits(page, 'practice from above');
  await page.keyboard.press('Escape');
  await fits(page, 'pause');
  await page.getByRole('button', { name: 'Leave the table' }).click();

  await sameScreen(page, 'Snooker');
  await fits(page, 'name plates');
  await rackUp(page);
  await phase(page, 'aim');
  await apart(page, ['.messages', ...parts]);
  await page.keyboard.press('v');
  await apart(page, ['.messages', ...parts]);
});

test('a cue of your own is still there after a reload', async ({ page }) => {
  await go(page, 'Your cue');
  await page.getByRole('button', { name: /Deep end/ }).click();
  await page.getByRole('radio', { name: 'Checks' }).check();
  await page.getByRole('button', { name: 'Take it' }).click();
  await expect(page.locator('.hub .places')).toContainText('Made to measure');
  await page.reload();
  await go(page, 'Your cue');
  await expect(page.getByRole('radio', { name: 'Checks' })).toBeChecked();
});
