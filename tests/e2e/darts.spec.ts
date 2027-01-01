import { expect, test } from '@playwright/test';
import { allReady, inStep, LONG, lowQuality, watch } from './club';
import { closeRoom, dartScores, friends, throwDart, visit } from './side';

test('a visit against a regular, kept and gone on with', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
  await visit(page, 'Darts');
  await page.getByRole('button', { name: 'To the line' }).click();
  await expect(page.locator('.darts-score li')).toHaveCount(2);
  const visitLine = page.locator('#darts-visit span');
  // Whoever starts, our turn comes and our three darts count.
  await expect(page.locator('.darts-hud .side-hints')).toContainText('Draw and throw', LONG);
  for (let i = 0; i < 3; i++) await throwDart(page);
  await expect(visitLine.nth(2)).not.toHaveText('', LONG);
  await expect.poll(() => dartScores(page), LONG).not.toEqual(['501', '501']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.getByRole('button', { name: /keep the game/ }).click(LONG);
  await visit(page, 'Darts');
  await expect(page.getByRole('button', { name: /^Go on with your game/ })).toBeVisible(LONG);
  expect(errors).toEqual([]);
});

test('two friends throw and read the same score', async ({ browser }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  const { host, guest } = await friends(browser, errors, 'Darts');
  const pages = [host, guest];
  for (const p of pages) await expect(p.locator('.darts-score li')).toHaveCount(2, LONG);
  const mine = (p: (typeof pages)[number]): Promise<boolean> =>
    p
      .locator('.darts-hud .side-hints')
      .textContent()
      .then((t) => !!t?.includes('Draw and throw'));
  let thrower = host;
  await expect
    .poll(async () => {
      for (const p of pages) if (await mine(p)) return ((thrower = p), true);
      return false;
    }, LONG)
    .toBe(true);
  for (let i = 0; i < 3; i++) {
    await throwDart(thrower);
    for (const p of pages)
      await expect(p.locator('#darts-visit span').nth(i)).not.toHaveText('', LONG);
  }
  await expect.poll(() => dartScores(host), LONG).toEqual(await dartScores(guest));
  expect(errors).toEqual([]);
});

test('darts put aside, pool in the same room, and back to the darts', async ({ browser }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  const { host, guest } = await friends(browser, errors, 'Darts');
  const pages = [host, guest];
  const aside = async (name: RegExp): Promise<void> => {
    await host.keyboard.press('Escape');
    await host.getByRole('button', { name }).click(LONG);
    await expect(guest.locator('.lobby')).toBeVisible(LONG);
    await host.getByRole('button', { name: /^Room / }).click(LONG);
  };
  const choose = async (name: string): Promise<void> => {
    await guest.locator('.lobby').getByRole('radio', { name }).check({ force: true });
    await expect(host.locator('.lobby').getByRole('radio', { name })).toBeChecked(LONG);
  };
  const before = await dartScores(host);
  await aside(/^Leave the table/);
  for (const p of pages) await expect(p.locator('.side-hud')).toHaveCount(0, LONG);
  await choose('8-ball');
  await allReady(pages);
  // Pool it is, and not the board of before.
  await inStep(pages);
  for (const p of pages) await expect(p.locator('.side-hud')).toHaveCount(0);
  await aside(/^Leave the table, keep the game/);
  await choose('Darts');
  // The darts were put aside first, so they are last in the list.
  await host.getByRole('button', { name: 'Go on with it' }).last().click(LONG);
  await allReady(pages);
  for (const p of pages) await expect.poll(() => dartScores(p), LONG).toEqual(before);
  await closeRoom(host, guest);
  expect(errors).toEqual([]);
});
