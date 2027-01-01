import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  allReady,
  concede,
  create as open,
  inStep,
  join as enter,
  LONG,
  shot,
  table,
} from './club';

test.setTimeout(900_000);
test.use({ actionTimeout: 120_000 });
const errors: string[] = [];
test.beforeEach(() => void (errors.length = 0));
test.afterEach(async ({ browser }) => {
  // Tables left open would slow the next test down.
  await Promise.all(browser.contexts().map((c) => c.close()));
  expect(errors).toEqual([]);
});

const create = (browser: Browser, name: string): Promise<{ host: Page; code: string }> =>
  open(browser, errors, name);
const join = (browser: Browser, code: string, name: string, byLink = true): Promise<Page> =>
  enter(browser, errors, code, name, byLink);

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
  for (const p of both) await expect(p.locator('.choice')).toContainText(/takes? the match\s*1–0/);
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
