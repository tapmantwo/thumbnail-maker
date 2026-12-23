// Box-on-display mode, with the API faked as refusing the scan. Costs nothing.
import { chromium } from 'playwright-core';

const dir = 'tests/out';
const sample = 'samples/image.png';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
let calls = 0;
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/api/*', (route) => {
  calls++;
  route.fulfill({ status: 500, json: { error: 'Request blocked' } });
});

await page.goto('http://localhost:5173');
await page.setInputFiles('#box-load', sample);
await page.waitForSelector('#composer-editor:not([hidden])');
console.log('direct load, API calls:', calls);
await page.screenshot({ path: `${dir}/box-centre.png`, fullPage: true });
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#thumbnail-save')]);
await download.saveAs(`${dir}/${download.suggestedFilename()}`);
console.log(download.suggestedFilename());

await page.selectOption('#box-position', 'right');
await page.selectOption('#box-backdrop', 'colour');
await page.fill('#box-tilt', '-8');
await page.screenshot({ path: `${dir}/box-colour.png`, fullPage: true });

await page.reload();
await page.setInputFiles('#file', sample);
await page.waitForSelector('#upload-progress.error');
await page.click('#box-current');
await page.waitForSelector('#composer-editor:not([hidden])');
console.log('after blocked upload: box shown, centred =', await page.inputValue('#box-position'));
await page.setInputFiles('#logo-load', 'compare/out/pipeline-logo.png');
await page.waitForTimeout(500);
await page.screenshot({ path: `${dir}/box-logo.png`, fullPage: true });
console.log('errors:', errors);
await browser.close();
