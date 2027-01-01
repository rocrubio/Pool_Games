/* Helpers for darts and foosball: the same ways in as a player takes. */
import { expect, type Page } from '@playwright/test';
import { find, LONG, type PlaceName } from './club';

export type SideName = 'Darts' | 'Foosball';

/** Finds the board or the foosball table in the room and clicks it. */
export async function visit(page: Page, name: SideName): Promise<void> {
  await page.mouse.click(...(await find(page, name as string as PlaceName)));
  await expect(page.locator('.hub')).toHaveCount(0, LONG);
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
