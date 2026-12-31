import { expect, test, type Page } from '@playwright/test';

const aim = async (p: Page) => Number(await p.locator('body').getAttribute('data-aim'));
const phase = (p: Page, name: string) =>
  expect(p.locator('body')).toHaveAttribute('data-phase', name, { timeout: 40_000 });

let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    if (!localStorage.getItem('last-frame.settings')) {
      localStorage.setItem('last-frame.settings', JSON.stringify({ quality: 'low' }));
    }
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Practice' }).click();
  await page.mouse.move(640, 200);
});
test.afterEach(() => expect(errors).toEqual([]));

test('aims, fine-aims with Shift, and sets power, spin and elevation', async ({ page }) => {
  const turned = async (px: number) => {
    const a = await aim(page);
    const at = 640;
    await page.mouse.move(at + px, 200);
    await expect.poll(() => aim(page)).not.toBe(a);
    const b = await aim(page);
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  };
  const coarse = await turned(80);
  const before = await aim(page);
  await page.keyboard.down('Shift');
  await page.waitForTimeout(100);
  expect(await aim(page)).toBe(before);
  const fine = await turned(0);
  const held = await aim(page);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(100);
  expect(await aim(page)).toBe(held);
  expect(coarse / fine).toBeCloseTo(8, 1);

  await page.mouse.wheel(0, -300);
  await expect(page.locator('#power')).toHaveText('12%');
  await page.keyboard.down('Alt');
  await page.mouse.wheel(0, -300);
  await expect(page.locator('#elevation')).toHaveText('9°');
  await page.mouse.down();
  await page.mouse.move(670, 180);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(page.locator('.dot')).not.toHaveAttribute('style', /left: 50%/);
  await phase(page, 'aim');
  await page.keyboard.press('r');
  await expect(page.locator('#elevation')).toHaveText('0°');
  await expect(page.locator('.dot')).toHaveAttribute('style', /left: 50%/);

  await page.keyboard.press('v');
  await expect(page.locator('.toast')).toHaveText('Top view');
});

test('shoots, chalks, undoes, and ignores input while balls move', async ({ page }) => {
  await page.keyboard.press('Space');
  await expect(page.locator('.toast')).toHaveText('Scroll up to add power');
  await page.mouse.wheel(0, -300);
  await page.mouse.click(640, 200);
  await phase(page, 'roll');
  const a = await aim(page);
  await page.mouse.move(700, 200);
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
  for (let x = 850; x < 1100 && !found; x += 8) {
    await page.mouse.move(x, 328);
    if ((await canvas.getAttribute('style'))?.includes('grab')) found = x;
  }
  expect(found).toBeGreaterThan(0);
  await page.mouse.move(found + 4, 328);
  await page.mouse.down();
  await page.mouse.move(found, 100);
  await page.mouse.move(found, 12);
  await page.mouse.up();
  const back = page.getByRole('button', { name: /Put ball \d+ back/ });
  await expect(back).toHaveCount(1);
  await back.click();
  await expect(back).toHaveCount(0);

  await page.getByLabel('Aim help').selectOption('5');
  await page.reload();
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.getByLabel('Aim help')).toHaveValue('5');
});

test('orbits, zooms, drags the tip, lists the keys and opens the menu', async ({ page }) => {
  const picture = async () => (await page.locator('#view').screenshot()).toString('base64');
  await page.keyboard.press('v');
  await page.keyboard.press('v');
  await expect(page.locator('.toast')).toHaveText('Free view');
  await page.waitForTimeout(2500);
  const start = await picture();
  const a = await aim(page);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(760, 230, { steps: 4 });
  await page.mouse.up({ button: 'right' });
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

  await page.getByRole('button', { name: 'Controls' }).click();
  await expect(page.locator('body')).toContainText('Reset spin and elevation');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
});
