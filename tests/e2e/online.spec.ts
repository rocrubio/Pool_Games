import { expect, test, type Browser, type Page } from '@playwright/test';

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
  await host.getByRole('button', { name: 'Play with friends online' }).click();
  await host.getByLabel('Your name').fill(name);
  await host.getByRole('button', { name: 'Create a room' }).click();
  await expect(host.locator('#code')).toHaveText(/^[A-Z0-9]{6}$/);
  await expect(host.locator('#room-status')).toHaveCount(0, LONG);
  return { host, code: (await host.locator('#code').textContent())! };
}

async function join(browser: Browser, code: string, name: string, byLink = true): Promise<Page> {
  const page = await person(browser, byLink ? `./#room=${code}` : './');
  if (!byLink) {
    await page.getByRole('button', { name: 'Play with friends online' }).click();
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

async function concede(p: Page): Promise<void> {
  await p.getByRole('button', { name: 'Concede', exact: true }).click();
  await p.getByRole('button', { name: 'Yes, concede' }).click();
}

test('two browsers play every game in step, by code and by link', async ({ browser }) => {
  const { host, code } = await create(browser, 'Ann');
  const guest = await join(browser, code, 'Bo', false);
  await expect(guest.getByRole('button', { name: 'Leave the room' })).toBeVisible(LONG);
  const both = [host, guest];

  await host.getByLabel('Game').selectOption('9-ball');
  await host.locator('.lobby').getByLabel('Aim help').selectOption('Line');
  await expect(guest.locator('.lobby')).toContainText('9-ball');
  await host.getByRole('button', { name: 'Start match' }).click();
  await inStep(both);
  // Two fouls each and a third by the first player: the frame is over.
  for (let i = 0; i < 5; i++) await shot(both);
  for (const p of both) await expect(p.locator('.choice')).toContainText('won the match, 1–0');
  await host.getByRole('button', { name: 'Back to the lobby' }).click();

  for (const game of ['8-ball', 'snooker']) {
    await host.getByLabel('Game').selectOption(game);
    if (game === 'snooker') await host.getByLabel('Reds').selectOption('6 reds');
    await host.getByRole('button', { name: 'Start match' }).click();
    await inStep(both);
    await shot(both, 18);
    await concede(guest);
    for (const p of both)
      await expect(p.locator('.choice')).toContainText('Ann won the match', LONG);
    await inStep(both);
    await host.getByRole('button', { name: 'Back to the lobby' }).click();
  }

  await host.getByRole('button', { name: 'Close the room' }).click();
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
  const fifth = await join(browser, code, 'Ed');
  await expect(fifth.locator('#online-message')).toContainText('at most 4 people', LONG);
  await fifth.context().close();

  await host.getByRole('button', { name: 'Start match' }).click();
  await inStep(all);
  await expect(host.locator('.team')).toHaveCount(2);
  await shot(all);
  await concede(host);
  await expect(all[1]!.locator('.choice')).toContainText('Waiting for Cy', LONG);
  await all[2]!.getByRole('button', { name: 'Yes, agree' }).click();
  await expect(all[3]!.locator('.choice')).toContainText('Bo & Di won the match', LONG);
  await host.getByRole('button', { name: 'Back to the lobby' }).click();

  await host.getByLabel('Game').selectOption('cutthroat');
  await expect(host.getByRole('button', { name: 'Needs exactly 3 players' })).toBeDisabled();
  await all[3]!.getByRole('button', { name: 'Watch' }).click();
  await expect(host.locator('#watchers')).toHaveText('Watching: Di');
  await host.getByRole('button', { name: 'Start match' }).click();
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
  await host.getByLabel('Game').selectOption('9-ball');
  await host.getByRole('button', { name: 'Start match' }).click();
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
