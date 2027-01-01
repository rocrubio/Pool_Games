import { expect, test, type Browser, type Page } from '@playwright/test';
import { allReady, concede, create, inStep, join, LONG, phase, shot } from './club';

// Two people who press the keys are needed, so each test is a room with friends in it.
test.setTimeout(900_000);
// A control that never shows fails the test by name instead of holding it to the end.
test.use({ actionTimeout: 120_000 });
// Small windows draw faster; only the test that clicks pockets needs the large one.
const SIZE = { width: 960, height: 560 };
const LARGE = { width: 1280, height: 720 };

const errors: string[] = [];
test.beforeEach(() => void (errors.length = 0));
test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((c) => c.close()));
  expect(errors).toEqual([]);
});

/** A room with everyone in it and the game chosen, not yet started. */
async function friends(
  browser: Browser,
  names: string[],
  game: string,
  size = SIZE,
): Promise<Page[]> {
  const [first, ...rest] = names;
  const { host, code } = await create(browser, errors, first!, size);
  const pages = [host];
  for (const name of rest) {
    const p = await join(browser, errors, code, name, true, size);
    await expect(p.locator('#code')).toHaveText(code, LONG);
    pages.push(p);
  }
  // The third of cutthroat has to sit down.
  for (const p of pages.slice(2)) await p.getByRole('button', { name: 'Sit here' }).first().click();
  await host.getByRole('radio', { name: game, exact: true }).check();
  // A "ready" pressed before the latest news has arrived does not count.
  for (const p of pages) {
    await expect(p.getByRole('radio', { name: game, exact: true })).toBeChecked(LONG);
    for (const name of names) await expect(p.locator('.lobby')).toContainText(name, LONG);
  }
  return pages;
}

const start = async (pages: Page[]): Promise<void> => {
  await allReady(pages);
  await inStep(pages);
};

/** The one whose turn it is, once the news has reached that browser. */
const mine = async (pages: Page[]): Promise<Page> => {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of pages) {
        if ((await p.locator('body').getAttribute('data-turn')) === 'mine') found = p;
      }
      return !!found;
    }, LONG)
    .toBe(true);
  return found!;
};

test('9-ball: fouls, Why? link, warning, three fouls and a rematch', async ({ browser }) => {
  const pages = await friends(browser, ['Ann', 'Bo'], '9-ball');
  await start(pages);
  const [page] = pages as [Page, Page];
  await expect(page.locator('#ball-on')).toContainText('the 1');
  // The banner goes after 5 seconds, which software rendering can spend on a few pictures. It
  // stays here, so that its link can be clicked however slowly the machine draws.
  await page.evaluate(() => {
    const set = window.setTimeout.bind(window);
    window.setTimeout = ((f: () => void, ms?: number) =>
      set(f, ms === 5200 ? 600_000 : ms)) as typeof window.setTimeout;
  });
  await shot(pages);
  await expect(page.locator('.banner')).toContainText('Foul');
  await expect(page.locator('.banner')).toContainText('The cue ball hit nothing');

  await page.locator('.banner').getByRole('button', { name: 'Why?' }).click();
  await expect(page.getByRole('tab', { name: '9-ball' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('article.target h3')).toHaveText('Wrong ball first');
  await expect(page.locator('article.target')).toBeInViewport();
  await page.keyboard.press('Escape');
  // Put away as its timer would have: it lies where the next shots point and scroll.
  await page.locator('.banner').evaluate((el) => ((el as HTMLElement).hidden = true));

  for (let i = 0; i < 3; i++) await shot(pages);
  // Who breaks is drawn by lot, and the warning is for whoever shoots now.
  const loser = await mine(pages);
  await expect(loser.locator('#hint')).toContainText('A third loses the frame');
  await shot(pages);
  await expect(page.locator('#last')).toContainText('Third foul in a row');
  // "Bo takes the match" on one screen, "You take the match" on the other.
  await expect(page.locator('.choice')).toContainText(/takes? the match\s*1–0/);
  await page.getByRole('button', { name: 'Rematch' }).click();
  await pages[1]!.getByRole('button', { name: 'Rematch' }).click(LONG);
  await expect(page.locator('.team[data-score="0"]')).toHaveCount(2, LONG);
});

test('8-ball: break options, calling a ball and pocket, safety, concede', async ({ browser }) => {
  const pages = await friends(browser, ['Ann', 'Bo'], '8-ball', LARGE);
  await start(pages);
  const breaker = await shot(pages);
  const page = pages.find((p) => p !== breaker)!;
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
  // Towards the head rail, where no ball lies, however many pictures the machine draws.
  await page.waitForFunction(() => Math.cos(Number(document.body.dataset.aim)) < -0.2);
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
  await expect(page.locator('.choice')).toContainText('takes the match', LONG);
});

test('snooker: foul options, free choice of who shoots, rules link', async ({ browser }) => {
  const pages = await friends(browser, ['Ann', 'Bo'], 'Snooker');
  await pages[0]!.getByRole('radio', { name: '6', exact: true }).check();
  await start(pages);
  const striker = await mine(pages);
  const page = pages.find((p) => p !== striker)!;
  await expect(striker.locator('#hint')).toContainText('inside the D');
  await expect(striker.locator('#snooker')).toHaveText('Break 0 · 75 left · On: a red');
  await shot(pages);
  await expect(page.locator('.choice button b')).toHaveText(
    ['I shoot', 'They shoot again', 'Put them back'],
    LONG,
  );
  expect((await page.locator('.points').allTextContents()).sort()).toEqual(['0', '4']);
  await page.locator('.banner').getByRole('button', { name: 'Why?' }).click();
  await expect(page.getByRole('tab', { name: 'Snooker' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('article.target h3')).toHaveText('Foul and a miss');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Put them back/ }).click();
  await expect(striker.locator('#hint')).toContainText('inside the D', LONG);
});

test('cutthroat: three players, one concedes and two go on', async ({ browser }) => {
  const pages = await friends(browser, ['Ann', 'Bo', 'Cy'], 'Cutthroat');
  await start(pages);
  const [page, second] = pages as [Page, Page, Page];
  await expect(page.locator('.team')).toHaveCount(3);
  await expect(page.locator('.chips .ball')).toHaveCount(15);
  await concede(page);
  await expect(page.locator('.chips .ball')).toHaveCount(10, LONG);
  await concede(second);
  await expect(page.locator('.choice')).toContainText('takes the match', LONG);
});
