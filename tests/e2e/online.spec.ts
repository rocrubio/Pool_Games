import { expect, test, type Browser, type Page } from '@playwright/test';
import { concede, go } from './club';

test.setTimeout(150_000);
const LONG = { timeout: 40_000 };

const errors: string[] = [];
test.beforeEach(() => void (errors.length = 0));
test.afterEach(async ({ browser }) => {
  // Tables left open would slow the next test down.
  await Promise.all(browser.contexts().map((c) => c.close()));
  expect(errors).toEqual([]);
});

/** A separate browser profile, like a friend on another computer. */
async function person(browser: Browser, url = './'): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 960, height: 560 } });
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

async function create(browser: Browser, name: string): Promise<{ host: Page; code: string }> {
  const host = await person(browser);
  await go(host, 'Online');
  await host.getByLabel('Your name').fill(name);
  await host.getByRole('button', { name: 'Create a room' }).click();
  await expect(host.locator('#code')).toHaveText(/^[A-Z0-9]{6}$/);
  await expect(host.locator('#room-status')).toHaveCount(0, LONG);
  return { host, code: (await host.locator('#code').textContent())! };
}

async function join(browser: Browser, code: string, name: string, byLink = true): Promise<Page> {
  const page = await person(browser, byLink ? `./#room=${code}` : './');
  if (!byLink) {
    await go(page, 'Online');
    await page.getByLabel('Room code').fill(code.toLowerCase());
  }
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join room' }).click();
  return page;
}

const table = (p: Page) => p.locator('body').getAttribute('data-table');

async function inStep(pages: Page[]): Promise<void> {
  for (const p of pages) await expect(p.locator('body')).toHaveAttribute('data-phase', 'aim', LONG);
  await expect.poll(async () => new Set(await Promise.all(pages.map(table))).size, LONG).toBe(1);
}

/** The player at the table plays a soft shot; everyone must end on the same table. */
async function shot(pages: Page[], power = 1): Promise<void> {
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
  await shooter!.mouse.move(480, 170);
  for (let i = 0; i < power; i++) await shooter!.mouse.wheel(0, -100);
  await shooter!.keyboard.press('Space');
  for (const p of pages)
    await expect(p.locator('body')).not.toHaveAttribute('data-table', before!, LONG);
  await inStep(pages);
}

/** Everyone who has a seat presses "I'm ready". */
async function allReady(pages: Page[]): Promise<void> {
  for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click(LONG);
}

/** After a match somebody asks for another game, and the panel is open for everyone again. */
async function another(who: Page, pages: Page[]): Promise<void> {
  await who.getByRole('button', { name: 'Choose another game' }).click();
  for (const p of pages) if (p !== who) await expect(p.locator('.lobby')).toBeVisible(LONG);
  await who.getByRole('button', { name: /^Room / }).click();
}

const choose = (p: Page, name: string) => p.getByRole('radio', { name, exact: true }).check();

test('two browsers play every game in step, by code and by link', async ({ browser }) => {
  const { host, code } = await create(browser, 'Ann');
  const guest = await join(browser, code, 'Bo', false);
  await expect(guest.getByRole('button', { name: 'Leave the room' })).toBeVisible(LONG);
  const both = [host, guest];

  await choose(host, '9-ball');
  await choose(host, 'Line');
  await expect(guest.locator('.lobby')).toContainText('9-ball');
  await expect(guest.locator('#room-news')).toContainText('Ann would like');
  await allReady(both);
  await inStep(both);
  // Two fouls each and a third by the first player: the frame is over.
  for (let i = 0; i < 5; i++) await shot(both);
  for (const p of both) await expect(p.locator('.choice')).toContainText(/takes the match\s*1–0/);
  await another(guest, both);

  for (const game of ['8-ball', 'Snooker']) {
    await choose(guest, game);
    if (game === 'Snooker') await choose(guest, '6');
    await expect(host.locator('#room-news')).toContainText(`Bo would like ${game}`);
    await allReady(both);
    await inStep(both);
    await shot(both, 18);
    await concede(guest);
    for (const p of both)
      await expect(p.locator('.choice')).toContainText(/(Ann takes|You take) the match/, LONG);
    await inStep(both);
    await another(host, both);
  }

  await host.getByRole('button', { name: 'Close the room' }).click();
  await host.getByRole('button', { name: /^Really\?/ }).click();
  await expect(guest.locator('#online-message')).toHaveText('The host closed the room.', LONG);
});

test('four people: 2v2, cutthroat with a watcher, and no fifth', async ({ browser }) => {
  const { host, code } = await create(browser, 'Ann');
  const all = [host];
  for (const name of ['Bo', 'Cy', 'Di']) {
    const p = await join(browser, code, name);
    await expect(p.locator('#code')).toHaveText(code, LONG);
    all.push(p);
  }
  // Two can already start, so the others look on until they sit down.
  await expect(host.locator('#watchers')).toHaveText('Watching: Cy, Di', LONG);
  for (const p of all.slice(2)) await p.getByRole('button', { name: 'Sit here' }).first().click();
  const fifth = await join(browser, code, 'Ed');
  await expect(fifth.locator('#online-message')).toContainText('at most 4 people', LONG);
  await fifth.context().close();

  await allReady(all);
  await inStep(all);
  await expect(host.locator('.team')).toHaveCount(2);
  await shot(all);
  await concede(host);
  await expect(all[1]!.locator('.choice')).toContainText('Waiting for Cy', LONG);
  await all[2]!.getByRole('button', { name: 'Yes, agree' }).click();
  await expect(all[3]!.locator('.choice')).toContainText('Bo & Di take the match', LONG);
  await another(host, all);

  await choose(host, 'Cutthroat');
  await expect(host.getByRole('button', { name: 'Needs exactly 3 players' })).toBeDisabled();
  await all[3]!.getByRole('button', { name: 'Change seat 4' }).click();
  await all[3]!.getByRole('button', { name: 'Just watch' }).click();
  await expect(host.locator('#watchers')).toHaveText('Watching: Di');
  await allReady(all.slice(0, 3));
  await all[3]!.locator('.lobby').getByRole('button', { name: 'Watch', exact: true }).click(LONG);
  await inStep(all);
  await expect(all[3]!.locator('.team')).toHaveCount(3);
  const before = await table(host);
  await all[3]!.mouse.move(480, 170);
  await all[3]!.mouse.wheel(0, -300);
  await all[3]!.keyboard.press('Space');
  await all[3]!.waitForTimeout(800);
  expect(await table(host)).toBe(before);
  await shot(all);
});

test('chat, a guest reload and a host reload', async ({ browser }) => {
  const { host, code } = await create(browser, 'Ann');
  const guest = await join(browser, code, 'Bo');
  await expect(guest.locator('#code')).toHaveText(code, LONG);
  const both = [host, guest];
  await choose(host, '9-ball');
  await allReady(both);
  await inStep(both);
  await shot(both);

  const attack = '<img src=x onerror="document.title=1"><b>hi</b>';
  await guest.keyboard.press('Enter');
  await guest.getByLabel('Message').fill(attack);
  await guest.keyboard.press('Enter');
  await expect(host.locator('.log')).toContainText(attack, LONG);
  expect(await host.locator('.log img').count()).toBe(0);
  await expect(guest.getByLabel('Message')).toBeHidden();

  const state = await table(host);
  await guest.reload();
  await expect(guest.locator('.team')).toHaveCount(2, LONG);
  await inStep(both);
  expect(await table(guest)).toBe(state);

  await host.reload();
  await expect(guest.locator('.choice')).toContainText('Waiting for the host', LONG);
  await expect(host.locator('.team')).toHaveCount(2, LONG);
  await expect(guest.locator('.choice')).toBeHidden(LONG);
  await expect(host.locator('.choice')).toBeHidden(LONG);
  await inStep(both);
  expect(await table(guest)).toBe(state);
  await shot(both);
});

test('leaving the table keeps the game and the room', async ({ browser }) => {
  const { host, code } = await create(browser, 'Ann');
  const guest = await join(browser, code, 'Bo');
  await expect(guest.locator('#code')).toHaveText(code, LONG);
  const both = [host, guest];
  await choose(host, '9-ball');
  await allReady(both);
  await inStep(both);
  await shot(both, 3);
  const state = await table(host);

  await guest.keyboard.press('Escape');
  await guest.getByRole('button', { name: 'Leave the table, keep the game' }).click();
  await expect(host.locator('#room-news')).toContainText('Bo left the table', LONG);
  // Whoever left walks about and can answer from there.
  const bar = guest.locator('.room-bar');
  await expect(bar).toContainText(code);
  await choose(host, '8-ball');
  await host.getByRole('button', { name: "I'm ready" }).click();
  await expect(bar).toContainText('Ann would like 8-ball');
  await bar.getByRole('button', { name: "I'm ready" }).click();
  await inStep(both);
  expect(await table(host)).not.toBe(state);

  await host.keyboard.press('Escape');
  await host.getByRole('button', { name: 'Leave the table, keep the game' }).click();
  await expect(guest.locator('.left-games li')).toHaveCount(2, LONG);
  await guest
    .locator('.left-games li', { hasText: '9-ball' })
    .getByRole('button', { name: 'Go on with it' })
    .click();
  await guest.getByRole('button', { name: "I'm ready" }).click();
  await host.locator('.room-bar').getByRole('button', { name: "I'm ready" }).click(LONG);
  await inStep(both);
  expect(await table(host)).toBe(state);
  await shot(both);
});
