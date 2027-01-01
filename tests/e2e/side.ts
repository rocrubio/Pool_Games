/* Helpers for darts and foosball: the same ways in as a player takes. */
import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { allReady, create, find, home, join, LONG, type PlaceName } from './club';

export type SideName = 'Darts' | 'Foosball';

/** Finds the board or the foosball table in the room and clicks it. */
export async function visit(page: Page, name: SideName): Promise<void> {
  const there = page.getByRole('region', { name: `New game: ${name}`, exact: true });
  // A view still on its way back can put something else, or nothing, under the click.
  for (let tries = 0; tries < 3; tries++) {
    await page.mouse.click(...(await find(page, name as string as PlaceName)));
    const opened = await there.waitFor({ timeout: 8000 }).then(
      () => true,
      () => false,
    );
    if (opened) break;
    await home(page);
    await page.waitForTimeout(700);
  }
  await expect(there).toBeVisible(LONG);
}

/** Throws one dart at whatever is under the middle of the picture. */
export async function throwDart(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height * 0.45);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
}

export const dartScores = (page: Page): Promise<string[]> =>
  page.locator('.darts-score li strong').allTextContents();

export const goals = (page: Page): Promise<string[]> =>
  page.locator('.foos-score .goals').allTextContents();

/** Two friends in a room, at a match of one against one of the kind named. */
export async function friends(
  browser: Browser,
  errors: string[],
  name: SideName,
  /** Sets the terms in the host's panel. */
  terms?: (lobby: Locator) => Promise<void>,
): Promise<{ host: Page; guest: Page }> {
  const { host, code } = await create(browser, errors, 'Ann');
  const guest = await join(browser, errors, code, 'Bo');
  await expect(guest.locator('.lobby')).toBeVisible(LONG);
  await host.locator('.lobby').getByRole('radio', { name }).check({ force: true });
  await expect(guest.locator('.lobby').getByRole('radio', { name })).toBeChecked(LONG);
  await terms?.(host.locator('.lobby'));
  await allReady([host, guest]);
  for (const p of [host, guest]) await expect(p.locator('.side-hud')).toBeVisible(LONG);
  return { host, guest };
}

/** The host leaves the room: nothing of the match may stay on the guest's screen. */
export async function closeRoom(host: Page, guest: Page): Promise<void> {
  await host.keyboard.press('Escape');
  await host.getByRole('button', { name: 'Leave the room' }).click(LONG);
  await host.getByRole('button', { name: /This closes it for everyone/ }).click(LONG);
  await expect(guest.getByLabel('Your name')).toBeVisible(LONG);
  for (const p of [host, guest]) await expect(p.locator('.side-hud')).toHaveCount(0, LONG);
}
