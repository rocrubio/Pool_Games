import { expect, type Page } from '@playwright/test';

export type GameName = '8-ball' | '9-ball' | 'Snooker' | 'Cutthroat';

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

/** Chooses something in the strip of the hub. */
export const go = (page: Page, name: string): Promise<void> =>
  page
    .getByRole('navigation')
    .getByRole('button', { name: new RegExp(`^(\\d )?${name}`) })
    .click();

export async function practise(page: Page, game: GameName = '8-ball'): Promise<void> {
  await go(page, game);
  await page.getByRole('button', { name: /^Practise/ }).click();
  await expect(page.locator('#edit')).toBeVisible();
}

export const rackUp = (page: Page): Promise<void> =>
  page.getByRole('button', { name: 'Rack them up' }).click();

/** Opens the picker with name plates for everyone at this computer. */
export async function sameScreen(page: Page, game: GameName): Promise<void> {
  await go(page, game);
  await page.getByRole('button', { name: /^Same screen/ }).click();
}

export const phase = (page: Page, name: string): Promise<void> =>
  expect(page.locator('body')).toHaveAttribute('data-phase', name, { timeout: 40_000 });

export async function concede(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Concede', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, concede' }).click();
}
