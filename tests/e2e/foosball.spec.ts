import { expect, test } from '@playwright/test';
import { allReady, create, join, LONG, lowQuality, watch } from './club';
import { goals, visit } from './side';

test('practice and a match against a regular, with a pause', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
  await visit(page, 'Foosball');
  await page.getByRole('button', { name: /^Practise/ }).click();
  await expect(page.locator('.foos-score')).toContainText('Practice', LONG);
  await page.keyboard.press('r');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave the table' }).click(LONG);
  await visit(page, 'Foosball');
  await page.getByRole('button', { name: 'Kick off' }).click();
  await expect.poll(() => goals(page), LONG).toHaveLength(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click(LONG);
  await expect(page.locator('#foos-big')).toBeHidden(LONG);
  expect(errors).toEqual([]);
});

test('two friends see the same goals and the same pause', async ({ browser }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  const { host, code } = await create(browser, errors, 'Ann');
  const guest = await join(browser, errors, code, 'Bo');
  await expect(guest.locator('.lobby')).toBeVisible(LONG);
  await host.locator('.lobby').getByRole('radio', { name: 'Foosball' }).check({ force: true });
  await expect(guest.locator('.lobby').getByRole('radio', { name: 'Foosball' })).toBeChecked(LONG);
  await allReady([host, guest]);
  for (const p of [host, guest]) await expect.poll(() => goals(p), LONG).toHaveLength(2);
  await guest.keyboard.press('Escape');
  await expect(host.locator('#foos-big')).toContainText('Paused by Bo', LONG);
  await guest.getByRole('button', { name: 'Resume' }).click(LONG);
  await expect(host.locator('#foos-big')).toBeHidden(LONG);
  // Nobody defends, so sooner or later a ball ends in a goal or stays where it is.
  await guest.keyboard.down('a');
  await guest.keyboard.up('a');
  await expect.poll(() => goals(host), LONG).toEqual(await goals(guest));
  expect(errors).toEqual([]);
});
