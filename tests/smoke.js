// Quick check: the app loads with no errors on an emulated iPad and iPhone.
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/';
(async () => {
  const browser = await chromium.launch();
  for (const dev of ['iPad (gen 7) landscape', 'iPhone 13']) {
    const ctx = await browser.newContext({ ...devices[dev], serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await page.goto(URL_);
    await page.click('#new-note');
    await page.click('.menu [data-v="t:note"]');
    await page.fill('#info-title', 'Smoke test');
    await page.click('.dlg button[value="ok"]');
    await page.waitForSelector('.tb-ta');
    await page.screenshot({ path: process.env.OUT + '/' + dev.replace(/\W+/g, '-') + '.png' });
    console.log(dev, errs.length ? errs : 'no errors');
    await ctx.close();
  }
  await browser.close();
})();
