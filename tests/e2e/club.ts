import { expect, type Browser, type Page } from '@playwright/test';

export type GameName = '8-ball' | '9-ball' | 'Snooker' | 'Cutthroat';

/** What the name tags in the room call the places. */
export type PlaceName =
  | '8-ball'
  | '9-ball'
  | 'Snooker'
  | 'The phone'
  | 'Jukebox'
  | 'House book'
  | 'Your cue'
  | 'The bar'
  | 'You'
  | 'Notice board';

/** Low quality: the software renderer is slow. Keeps what is saved later. */
export const lowQuality = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    if (!localStorage.getItem('last-frame.settings')) {
      localStorage.setItem('last-frame.settings', JSON.stringify({ quality: 'low' }));
    }
  });

/** Collects everything that goes wrong in the page. */
export function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** Whether the tag at the pointer carries this name. */
const named = (page: Page, name: PlaceName): Promise<boolean> =>
  page
    .locator('.place-tag')
    .evaluate(
      (el, n) => !(el as HTMLElement).hidden && el.querySelector('b')?.textContent === n,
      name,
    );

/**
 * Where on the screen the name tag of a place comes up, looking the way one looks now. The sweep
 * runs in the page, one pointer move after another: the software renderer takes a whole frame
 * for each move of the real mouse. What is found is then pointed at with the mouse.
 */
async function spot(page: Page, name: PlaceName): Promise<[number, number] | undefined> {
  const found = await page.evaluate((wanted) => {
    const view = document.querySelector('#view')!;
    const tag = document.querySelector<HTMLElement>('.place-tag')!;
    // Rows from the middle outwards: that is where the things of the room are.
    for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.9]) {
      for (let fx = 0.04; fx < 0.97; fx += 0.04) {
        const [x, y] = [Math.round(innerWidth * fx), Math.round(innerHeight * fy)];
        if (document.elementFromPoint(x, y) !== view) continue;
        view.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
        if (!tag.hidden && tag.querySelector('b')?.textContent === wanted) {
          return [x, y] as const;
        }
      }
    }
    return undefined;
  }, name);
  if (!found) return undefined;
  const [x, y] = found;
  // The view may still be on its way back from somewhere: look again once it has stood.
  await page.waitForTimeout(700);
  await page.mouse.move(x + 1, y);
  await page.mouse.move(x, y);
  return (await named(page, name)) ? [x, y] : undefined;
}

/** Turns the view by dragging across the room, about a quarter turn. */
async function turn(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * 0.65, height * 0.45);
  await page.mouse.down();
  await page.mouse.move(width * 0.65 - 374, height * 0.45, { steps: 6 });
  await page.mouse.up();
}

/** A few steps in the direction one faces. */
async function walk(page: Page): Promise<void> {
  await page.keyboard.down('w');
  await page.waitForTimeout(2000);
  await page.keyboard.up('w');
}

/** Looks for a thing in the room, turning and walking if need be, and points at it. */
export async function find(page: Page, name: PlaceName): Promise<[number, number]> {
  await expect(page.locator('.hub')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('body')).toHaveAttribute('data-room', 'ready', { timeout: 40_000 });
  // The sign of the opening lies over the room for a moment.
  await expect(page.locator('#opening')).toHaveCount(0, { timeout: 40_000 });
  for (let look = 0; look < 24; look++) {
    const at = await spot(page, name);
    if (at) return at;
    // Nothing after a good look round: walk on a few steps and look again.
    if (look % 5 === 4) await walk(page);
    await turn(page);
  }
  throw new Error(`Nothing called ${name} to be seen in the club`);
}

/** What opens at each place. */
const OPENS: Record<PlaceName, RegExp> = {
  '8-ball': /^New game: 8-ball$/,
  '9-ball': /^New game: (9-ball|Cutthroat)$/,
  Snooker: /^New game: Snooker$/,
  'The phone': /^(Play online|Lobby)$/,
  Jukebox: /^Jukebox$/,
  'House book': /^House book$/,
  'Your cue': /^Your cue$/,
  'The bar': /^The bar$/,
  You: /^You$/,
  'Notice board': /^Notice board$/,
};

/** Goes somewhere as a player does: finds it and clicks it once its name shows. */
export async function go(page: Page, name: PlaceName): Promise<void> {
  const there = page.getByRole('region', { name: OPENS[name] }).first();
  // A view that was still moving can put something else under the click: step back and again.
  for (let tries = 0; ; tries++) {
    await page.mouse.click(...(await find(page, name)));
    await expect(page.locator('.hub')).toHaveCount(0);
    if (tries === 2 || (await there.isVisible())) break;
    await home(page);
  }
  await expect(there).toBeVisible();
}

/** Back to walking about, one step at a time. */
export async function home(page: Page): Promise<void> {
  for (let i = 0; i < 3 && !(await page.locator('.hub').count()); i++) {
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('.hub')).toBeVisible();
}

/** Opens one of the notices on the board by the way in. */
export async function notice(page: Page, name: 'Settings' | 'How to play'): Promise<void> {
  await go(page, 'Notice board');
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

export async function practise(page: Page, game: GameName = '8-ball'): Promise<void> {
  await choose(page, game);
  await page.getByRole('button', { name: /^Practise/ }).click();
  await expect(page.locator('#edit')).toBeVisible();
}

/** Opens the picker of a game. Cutthroat shares the purple table with 9-ball. */
export async function choose(page: Page, game: GameName): Promise<void> {
  await go(page, game === 'Cutthroat' ? '9-ball' : game);
  const purple = page.getByRole('radiogroup', { name: 'Game on this table' });
  if (game === '9-ball' || game === 'Cutthroat') {
    await purple.getByRole('radio', { name: game }).check({ force: true });
    await expect(page.getByRole('region', { name: `New game: ${game}` })).toBeVisible();
  }
}

export const rackUp = (page: Page): Promise<void> =>
  page.getByRole('button', { name: 'Rack them up' }).click();

export const phase = (page: Page, name: string): Promise<void> =>
  expect(page.locator('body')).toHaveAttribute('data-phase', name, { timeout: 40_000 });

export async function concede(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Concede', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede' }).click();
}

// --- friends: each in a browser of their own ----------------------------------------------

export const LONG = { timeout: 120_000 };

/** A separate browser profile, like a friend on another computer. */
export async function person(
  browser: Browser,
  errors: string[],
  url = './',
  viewport = { width: 960, height: 560 },
): Promise<Page> {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    // Several software-rendered tables share this machine, so each draws fewer frames.
    const next = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => window.setTimeout(() => next(f), 80);
    if (!localStorage.getItem('last-frame.settings')) {
      localStorage.setItem('last-frame.settings', JSON.stringify({ quality: 'low' }));
    }
  });
  await page.goto(url);
  return page;
}

export async function create(
  browser: Browser,
  errors: string[],
  name: string,
  viewport?: { width: number; height: number },
): Promise<{ host: Page; code: string }> {
  const host = await person(browser, errors, './', viewport);
  await go(host, 'The phone');
  await host.getByLabel('Your name').fill(name);
  await host.getByRole('button', { name: 'Create a room' }).click();
  await expect(host.locator('#code')).toHaveText(/^[A-Z0-9]{6}$/, LONG);
  await expect(host.locator('#room-status')).toHaveCount(0, LONG);
  return { host, code: (await host.locator('#code').textContent())! };
}

export async function join(
  browser: Browser,
  errors: string[],
  code: string,
  name: string,
  byLink = true,
  viewport?: { width: number; height: number },
): Promise<Page> {
  const url = byLink ? `./#room=${code}` : './';
  const page = await person(browser, errors, url, viewport);
  if (!byLink) {
    await go(page, 'The phone');
    await page.getByLabel('Room code').fill(code.toLowerCase());
  }
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join room' }).click();
  return page;
}

export const table = (p: Page): Promise<string | null> =>
  p.locator('body').getAttribute('data-table');

export async function inStep(pages: Page[]): Promise<void> {
  for (const p of pages) await expect(p.locator('body')).toHaveAttribute('data-phase', 'aim', LONG);
  // A page that has no match yet has no table to compare.
  await expect
    .poll(async () => {
      const seen = new Set(await Promise.all(pages.map(table)));
      return seen.size === 1 && !seen.has('');
    }, LONG)
    .toBe(true);
}

/** The player at the table plays a soft shot; everyone must end on the same table. */
export async function shot(pages: Page[], power = 1): Promise<Page> {
  const before = await table(pages[0]!);
  let shooter: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of pages) {
        if ((await p.locator('body').getAttribute('data-turn')) === 'mine') shooter = p;
      }
      return !!shooter;
    }, LONG)
    .toBe(true);
  const { width, height } = shooter!.viewportSize()!;
  await shooter!.mouse.move(width / 2, height * 0.3);
  for (let i = 0; i < power; i++) await shooter!.mouse.wheel(0, -100);
  await shooter!.keyboard.press('Space');
  for (const p of pages)
    await expect(p.locator('body')).not.toHaveAttribute('data-table', before!, LONG);
  await inStep(pages);
  return shooter!;
}

/**
 * Everyone who has a seat presses "I'm ready", until the game is on. A press made before the latest
 * news has arrived does not count, and the button then comes back.
 */
export async function allReady(pages: Page[]): Promise<void> {
  for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click(LONG);
  await expect
    .poll(async () => {
      let waiting = false;
      for (const p of pages) {
        if (!(await p.locator('.lobby').isVisible())) continue;
        waiting = true;
        const again = p.getByRole('button', { name: "I'm ready" });
        if (await again.isVisible()) await again.click({ timeout: 5000 }).catch(() => undefined);
      }
      return waiting;
    }, LONG)
    .toBe(false);
}
