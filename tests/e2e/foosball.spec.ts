import { expect, test } from '@playwright/test';
import { create, go, LONG, lowQuality, watch } from './club';
import { closeRoom, friends, goals, visit } from './side';

test('practice and a match against a regular, with a pause', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
  // A drink in the hand, to be refused during live play.
  await expect(page.locator('body[data-people=ready]')).toBeAttached(LONG);
  await go(page, 'The bar');
  await page.getByRole('button', { name: /^Whisky/ }).click();
  await page.getByRole('button', { name: 'Step back' }).click();
  await expect(page.locator('.hub')).toBeVisible();
  await visit(page, 'Foosball');
  await page.getByRole('button', { name: /^Practise/ }).click();
  await expect(page.locator('.foos-score')).toContainText('Practice', LONG);
  await page.keyboard.press('r');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave the table' }).click(LONG);
  await visit(page, 'Foosball');
  await page.getByRole('button', { name: 'Kick off' }).click();
  await expect.poll(() => goals(page), LONG).toHaveLength(2);
  // The ball is in after a moment, and then the glass stays down.
  await expect
    .poll(async () => {
      await page.keyboard.press('x');
      return page.locator('#foos-news').textContent();
    }, LONG)
    .toBe('Only while play is stopped');
  // Esc stops the game, and Esc again goes on with it.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeHidden();
  await expect(page.locator('#foos-big')).toBeHidden(LONG);
  expect(errors).toEqual([]);
});

test('two friends see the same goals and the same pause', async ({ browser }) => {
  test.setTimeout(720_000);
  const errors: string[] = [];
  // To 3 goals, so that the match ends soon.
  const { host, guest } = await friends(browser, errors, 'Foosball', (lobby) =>
    lobby.getByRole('radio', { name: '3', exact: true }).check({ force: true }),
  );
  for (const p of [host, guest]) await expect.poll(() => goals(p), LONG).toHaveLength(2);
  await guest.keyboard.press('Escape');
  await expect(host.locator('#foos-big')).toContainText('Paused by Bo', LONG);
  await guest.getByRole('button', { name: 'Resume' }).click(LONG);
  await expect(host.locator('#foos-big')).toBeHidden(LONG);
  // Bo swings every player back and holds them there, out of the way. Ann shoots and slides.
  const bars = ['w', 'i', 's', 'k'];
  for (const k of bars) await guest.keyboard.down(k);
  const scored = async (): Promise<boolean> => (await goals(host)).join('') !== '00';
  const until = Date.now() + 420_000;
  for (let n = 0; !(await scored()) && Date.now() < until; n++) {
    for (const k of bars) await host.keyboard.down(k);
    await host.waitForTimeout(300);
    for (const k of bars) await host.keyboard.up(k);
    for (const k of n % 2 ? ['q', 'u', 'a', 'j'] : ['e', 'o', 'd', 'l']) {
      await host.keyboard.press(k, { delay: 20 + (n % 5) * 30 });
    }
    if (await guest.getByText('Your kick-off: press S').isVisible()) {
      await guest.keyboard.up('s');
      await guest.keyboard.press('s');
      await guest.keyboard.down('s');
    }
  }
  expect(await scored()).toBe(true);
  // Play stops, so that both pages are read at the same score.
  await guest.keyboard.press('Escape');
  await expect(host.locator('#foos-big')).toContainText('Paused by Bo', LONG);
  await expect.poll(() => goals(guest), LONG).toEqual(await goals(host));
  expect((await goals(guest)).join('')).not.toBe('00');
  expect(errors).toEqual([]);
});

test('a host watches two regulars, and leaving the result keeps the room', async ({ browser }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  const { host } = await create(browser, errors, 'Ann');
  const lobby = host.locator('.lobby');
  for (const name of ['Foosball', '3']) {
    await lobby.getByRole('radio', { name, exact: true }).check({ force: true });
    await expect(lobby.getByRole('radio', { name, exact: true })).toBeChecked(LONG);
  }
  await lobby.getByRole('button', { name: 'Change seat 1' }).click();
  await lobby.getByRole('button', { name: 'Just watch' }).click();
  for (const [seat, level] of [
    [1, 'Vesper'],
    [2, 'Tilly'],
  ] as const) {
    await lobby.getByRole('button', { name: `Change seat ${seat}` }).click(LONG);
    await lobby.getByRole('button', { name: level }).click();
  }
  // With only regulars seated there is nobody to wait for.
  await lobby.getByRole('button', { name: 'Rack them up' }).click(LONG);
  await lobby.getByRole('button', { name: 'Watch', exact: true }).click(LONG);
  const done = host.locator('#foos-final');
  await expect(done).toBeVisible({ timeout: 480_000 });
  await expect(host.getByRole('button', { name: 'Change the game' })).toBeVisible();
  await host.getByRole('button', { name: 'Leave the table' }).click(LONG);
  await expect(host.locator('.side-hud')).toBeHidden(LONG);
  await expect(host.getByRole('button', { name: /^Room / })).toBeVisible(LONG);
  expect(errors).toEqual([]);
});

test('the host closes the room in the middle of a match', async ({ browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const { host, guest } = await friends(browser, errors, 'Foosball');
  await closeRoom(host, guest);
  expect(errors).toEqual([]);
});
