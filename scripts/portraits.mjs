// Paints the five portraits again after a change to src/characters: node scripts/portraits.mjs
// Needs the Chromium that Playwright uses (npx playwright install chromium).
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 4304 }, logLevel: 'error' });
await server.listen();
const root = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.route('**/studio.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.goto(`${root}studio.html`);
  const pictures = await page.evaluate(async (path) => {
    const { paintPortraits } = await import(path);
    return [...(await paintPortraits())];
  }, `${root}src/characters/studio.ts`);
  for (const [level, url] of pictures) {
    const data = Buffer.from(url.split(',')[1], 'base64');
    await writeFile(new URL(`../src/characters/portraits/${level}.webp`, import.meta.url), data);
    console.log(level, data.length, 'bytes');
  }
} finally {
  await browser.close();
  await server.close();
}
