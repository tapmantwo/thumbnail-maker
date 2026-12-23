// Exercises the thumbnail editor using saved files and faked API responses, so it costs nothing.
import { chromium } from 'playwright-core';
import { readFileSync, statSync } from 'node:fs';

const dir = 'tests/out';
const out = 'compare/out';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));

await page.goto('http://localhost:5173');
await page.setInputFiles('#background-load', `${out}/pipeline-background.jpg`);
await page.setInputFiles('#logo-load', `${out}/pipeline-logo.png`);
await page.waitForSelector('#composer-editor:not([hidden])');
await page.waitForTimeout(500);
await page.screenshot({ path: `${dir}/composer-default.png`, fullPage: true });

const at = async (x, y) => {
  const b = await page.locator('#thumbnail').boundingBox();
  return [b.x + (x / 1920) * b.width, b.y + (y / 1080) * b.height];
};
const dragTo = async (from, to) => {
  await page.locator('#thumbnail').scrollIntoViewIfNeeded();
  await page.mouse.move(...(await at(...from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(...to)), { steps: 10 });
  await page.mouse.up();
};
const controls = () => page.evaluate(() => ({ size: document.getElementById('logo-size').value, angle: document.getElementById('logo-angle').value }));

// Default logo is 1152 wide at the bottom centre. Drag it to the top.
const meta = await page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return i.naturalHeight / i.naturalWidth; },
  `data:image/png;base64,${readFileSync(`${out}/pipeline-logo.png`).toString('base64')}`);
const h = 1152 * meta;
await dragTo([960, 1040 - h / 2], [970, 40 + h / 2 + 8]);
// Resize from the bottom-right corner.
await dragTo([960 + 576, 40 + h], [960 + 432, 40 + h * 0.875]);
console.log('after resize', await controls());
await page.fill('#logo-angle', '-8');
await page.check('#shadow');
await page.check('#outline');
await page.fill('#dim', '55');
await page.fill('#blur', '10');
console.log('after effects', await controls());
await page.screenshot({ path: `${dir}/composer-effects.png`, fullPage: true });

const [download] = await Promise.all([page.waitForEvent('download'), page.click('#thumbnail-save')]);
await download.saveAs(`${dir}/${download.suggestedFilename()}`);
console.log(download.suggestedFilename(), statSync(`${dir}/${download.suggestedFilename()}`).size);

// Rotate handle, then whole-background mode.
await page.selectOption('#dim-area', 'all');
await page.screenshot({ path: `${dir}/composer-all.png`, fullPage: true });

// Freshly generated images should reach the editor and keep placement on regeneration.
const bg = `data:image/jpeg;base64,${readFileSync(`${out}/pipeline-background.jpg`).toString('base64')}`;
const lg = `data:image/png;base64,${readFileSync(`${out}/pipeline-logo.png`).toString('base64')}`;
const box = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
await page.route('**/api/*', (route) => {
  const url = route.request().url();
  route.fulfill({ json: url.endsWith('/scan') ? { preview: lg, upscaled: false, detection: { artArea: box, logo: box, remove: [] } } : { image: url.endsWith('/logo') ? lg : bg } });
});
await page.setInputFiles('#file', 'samples/image.png');
await page.waitForSelector('#editor:not([hidden])');
console.log('new scan clears editor:', await page.isHidden('#composer-editor'));
await page.click('#background-go');
await page.waitForSelector('#composer-editor:not([hidden])');
await page.click('#logo-go');
await page.waitForSelector('#logo-image:not([hidden])');
console.log('fresh game', await controls(), 'shadow', await page.isChecked('#shadow'));
await page.fill('#logo-size', '40');
await page.click('#logo-go');
await page.waitForSelector('#logo-image:not([hidden])');
console.log('after regenerate', await controls());
console.log('errors:', errors);
await browser.close();
