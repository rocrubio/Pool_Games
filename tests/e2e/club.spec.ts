import { expect, test, type Page } from '@playwright/test';
import {
  choose,
  find,
  go,
  home,
  lowQuality,
  notice,
  phase,
  practise,
  rackUp,
  watch,
  type PlaceName,
} from './club';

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

const SCREENS: readonly (readonly [PlaceName, string])[] = [
  ['8-ball', 'New game: 8-ball'],
  ['9-ball', 'New game: 9-ball'],
  ['Snooker', 'New game: Snooker'],
  ['The phone', 'Play online'],
  ['Jukebox', 'Jukebox'],
  ['House book', 'House book'],
  ['Your cue', 'Your cue'],
  ['The bar', 'The bar'],
  ['You', 'You'],
  ['Notice board', 'Notice board'],
];

test('everything in the room can be clicked, and Esc leads back', async ({ page }) => {
  test.setTimeout(240_000);
  await expect(page.locator('.welcome')).toContainText('Walk with W A S D');
  await fits(page, 'hub');
  // No menu and no number keys; Esc has nothing to do.
  await page.keyboard.press('1');
  await page.keyboard.press('Escape');
  await expect(page.locator('.hub')).toBeVisible();
  for (const [place, name] of SCREENS) {
    await go(page, place);
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
    await fits(page, name);
    await page.keyboard.press('Escape');
    await expect(page.locator('.hub')).toBeVisible();
    await expect(page.locator('.welcome')).toHaveCount(0);
  }
  for (const name of ['Settings', 'How to play'] as const) {
    await notice(page, name);
    await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
    await fits(page, name);
    if (name === 'How to play') {
      await page.getByRole('button', { name: 'All the rules' }).click();
      await expect(page.getByRole('region', { name: 'Rules', exact: true })).toBeVisible();
      await fits(page, 'rules');
    }
    await home(page);
  }
});

test('the purple table takes 9-ball and cutthroat, and every game has its rules', async ({
  page,
}) => {
  await choose(page, 'Cutthroat');
  await fits(page, 'cutthroat');
  await page.getByRole('button', { name: /^Rules/ }).click();
  await expect(page.getByRole('tab', { name: 'Cutthroat' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: '9-ball' }).check({ force: true });
  await expect(page.getByRole('region', { name: 'New game: 9-ball' })).toBeVisible();
});

test('picks a regular with the arrows and starts with Enter', async ({ page }) => {
  await choose(page, '8-ball');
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
  await choose(page, 'Snooker');
  await page.getByRole('radio', { name: '2 v 2' }).check();
  await fits(page, 'snooker for four');
  await page.getByRole('button', { name: /^On your side/ }).click();
  await page.getByRole('radio', { name: 'Tilly' }).click();
  await expect(page.getByRole('button', { name: 'On your side: Tilly' })).toBeVisible();
  await rackUp(page);
  await expect(page.locator('.team').first()).toContainText('Tilly');
  await fits(page, 'snooker match');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await choose(page, 'Cutthroat');
  await expect(page.getByRole('button', { name: /^Against you:/ })).toHaveCount(2);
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

  await home(page);
  await choose(page, 'Snooker');
  await fits(page, 'picker');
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
  await find(page, 'Your cue');
  await expect(page.locator('.place-tag')).toContainText('Made to measure');
  await page.reload();
  await go(page, 'Your cue');
  await expect(page.getByRole('radio', { name: 'Checks' })).toBeChecked();
});
