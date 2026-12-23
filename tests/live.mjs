import { chromium } from 'playwright-core';

const dir = 'tests/out';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto('http://localhost:5173');
await page.setInputFiles('#file', 'samples/image.png');
await page.waitForSelector('#editor:not([hidden]), #status.error', { timeout: 600_000 });
console.log(await page.textContent('#status'));
await page.screenshot({ path: `${dir}/review.png` });

for (const kind of ['background', 'logo']) {
  await page.click(`#${kind}-go`);
  await page.waitForSelector(`#${kind}-image:not([hidden]), #status.error`, { timeout: 600_000 });
  console.log(await page.textContent('#status'));
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(`#${kind}-save`)]);
  await download.saveAs(`${dir}/${download.suggestedFilename()}`);
  console.log(download.suggestedFilename());
}
await page.screenshot({ path: `${dir}/results.png`, fullPage: true });
console.log('errors:', errors);
await browser.close();
