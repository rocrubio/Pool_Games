import { expect, test, type Page } from '@playwright/test';
import { lowQuality, phase, practise, watch } from './club';

const aim = async (p: Page) => Number(await p.locator('body').getAttribute('data-aim'));
let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = watch(page);
  await lowQuality(page);
  await page.goto('./');
  await practise(page);
  await page.mouse.move(640, 200);
});
test.afterEach(() => expect(errors).toEqual([]));

/** Down and up at once, as a real tap: waiting in between would count as holding. */
const tap = (page: Page, key: string) =>
  Promise.all([page.keyboard.down(key), page.keyboard.up(key)]);

test('aims, fine-aims with Shift, and sets power, spin and elevation', async ({ page }) => {
  const turned = async (key: string) => {
    const a = await aim(page);
    await tap(page, key);
    await expect.poll(() => aim(page)).not.toBe(a);
    const b = await aim(page);
    return Math.atan2(Math.sin(b - a), Math.cos(b - a));
  };
  const coarse = await turned('d');
  expect((coarse * 180) / Math.PI).toBeCloseTo(-0.15, 3);
  expect(await turned('ArrowLeft')).toBeCloseTo(-coarse, 5);
  const before = await aim(page);
  await page.keyboard.down('Shift');
  await page.waitForTimeout(100);
  expect(await aim(page)).toBe(before);
  const fine = await turned('d');
  await page.keyboard.up('Shift');
  expect(coarse / fine).toBeCloseTo(8, 1);

  // Holding runs; the mouse alone does nothing.
  await page.keyboard.down('a');
  await page.waitForTimeout(700);
  await page.keyboard.up('a');
  // The last of the turn is applied with the next picture.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const held = await aim(page);
  expect(held - before).toBeGreaterThan(0.01);
  await page.mouse.move(900, 300);
  await page.waitForTimeout(100);
  expect(await aim(page)).toBe(held);

  await tap(page, 'w');
  await tap(page, 'ArrowUp');
  await expect(page.locator('#power')).toHaveText('2%');
  await tap(page, 's');
  await tap(page, 'ArrowDown');
  await expect(page.locator('#power')).toHaveText('0%');
  await page.mouse.wheel(0, -300);
  await expect(page.locator('#power')).toHaveText('12%');
  await page.keyboard.down('Alt');
  await page.mouse.wheel(0, -300);
  await expect(page.locator('#elevation')).toHaveText('Raised 9°');
  await page.mouse.down();
  await page.mouse.move(670, 180);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(page.locator('.dot')).not.toHaveAttribute('style', /left: 50%/);
  await phase(page, 'aim');
  await page.keyboard.press('r');
  await expect(page.locator('#elevation')).toHaveText('Level');
  await expect(page.locator('.dot')).toHaveAttribute('style', /left: 50%/);

  await page.keyboard.press('v');
  await expect(page.locator('.toast')).toHaveText('Top view');
});

test('shoots, chalks, undoes, and ignores input while balls move', async ({ page }) => {
  await page.keyboard.press('Space');
  await expect(page.locator('.toast')).toHaveText('Hold W or scroll up for power');
  await page.mouse.wheel(0, -300);
  await page.mouse.click(640, 200);
  await page.waitForTimeout(300);
  await phase(page, 'aim');
  await page.keyboard.press('Space');
  await phase(page, 'roll');
  const a = await aim(page);
  await page.keyboard.press('d');
  expect(await aim(page)).toBe(a);
  await phase(page, 'aim');
  await expect(page.locator('#chalk')).not.toHaveText('100%');
  await page.keyboard.press('c');
  await expect(page.locator('#chalk')).toHaveText('100%');
  await page.locator('#undo').click();
  await expect(page.locator('#undo')).toBeDisabled();
  await expect(page.locator('#redo')).toBeEnabled();
});

test('removes a ball, puts it back, and keeps settings after a reload', async ({ page }) => {
  await page.keyboard.press('v');
  await page.locator('#edit').click();
  await page.waitForTimeout(1500);
  // Sweep a row of the rack until a ball is under the pointer.
  const canvas = page.locator('#view');
  let found = 0;
  for (let x = 820; x < 940 && !found; x += 8) {
    await page.mouse.move(x, 350);
    if ((await canvas.getAttribute('style'))?.includes('grab')) found = x;
  }
  expect(found).toBeGreaterThan(0);
  await page.mouse.move(found + 4, 350);
  await page.mouse.down();
  await page.mouse.move(found, 100);
  await page.mouse.move(found, 12);
  await page.mouse.up();
  const back = page.getByRole('button', { name: /Put ball \d+ back/ });
  await expect(back).toHaveCount(1);
  await back.click();
  await expect(back).toHaveCount(0);

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('radio', { name: 'Full' }).check();
  await page.reload();
  await practise(page);
  await page.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('radio', { name: 'Full' })).toBeChecked();
});

test('orbits, zooms, drags the tip, lists the keys and opens the menu', async ({ page }) => {
  const picture = async () => (await page.locator('#view').screenshot()).toString('base64');
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(page.locator('.toast')).toHaveText('Free view');
  await page.waitForTimeout(2500);
  const start = await picture();
  const a = await aim(page);
  await page.mouse.down();
  await page.mouse.move(760, 230, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(1000);
  const turned = await picture();
  expect(turned).not.toBe(start);
  expect(await aim(page)).toBe(a);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await page.waitForTimeout(1000);
  expect(await picture()).not.toBe(turned);
  await expect(page.locator('#power')).toHaveText('0%');

  const dot = (await page.locator('.dot').boundingBox())!;
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await page.mouse.down();
  await page.mouse.move(dot.x + 20, dot.y, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('.dot')).not.toHaveAttribute('style', /left: 50%/);

  await expect(page.locator('.hints')).toContainText('Shoot');
  await page.keyboard.press('h');
  await expect(page.locator('.hints')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.key-list').last()).toContainText('Reset spin and elevation');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
});

test('names and marks the lowest ball in 9-ball', async ({ page }) => {
  await expect(page.locator('#ball-on')).toBeHidden();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('radio', { name: '9-ball' }).check();
  await expect(page.locator('#ball-on')).toHaveText('1Ball on: the 1');
});
