// Checks the progress and error states with faked API responses, so it costs nothing.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const dir = 'tests/out';
const png = `data:image/png;base64,${readFileSync('compare/out/pipeline-logo.png').toString('base64')}`;
const box = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = false;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/api/*', async (route) => {
  await wait(2500);
  if (fail) return route.fulfill({ status: 500, json: { error: 'Model is busy' } });
  const scan = route.request().url().endsWith('/scan');
  await route.fulfill({ json: scan ? { preview: png, upscaled: false, detection: { artArea: box, logo: box, remove: [] } } : { image: png } });
});
const state = (kind) => page.evaluate((k) => ({
  progress: document.getElementById(`${k}-progress`).hidden ? null : document.getElementById(`${k}-progress`).textContent,
  image: !document.getElementById(`${k}-image`).hidden,
  button: document.getElementById(`${k}-go`).textContent,
}), kind);

await page.goto('http://localhost:5173');
await page.setInputFiles('#file', 'samples/image.png');
await wait(1500);
console.log('uploading:', await page.textContent('#upload-progress'));
await page.waitForSelector('#editor:not([hidden])');
console.log('upload hidden after:', await page.isHidden('#upload-progress'));

await page.click('#background-go');
await wait(1500);
console.log('working:', await state('background'));
await page.locator('#background-progress').screenshot({ path: `${dir}/progress.png` });
await page.waitForSelector('#background-image:not([hidden])');
console.log('done:', await state('background'));

fail = true;
await page.click('#background-go');
await page.waitForSelector('#background-progress.error');
console.log('failed:', await state('background'));
console.log('errors:', errors);
await browser.close();
