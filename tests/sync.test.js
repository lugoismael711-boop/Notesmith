// Syncing the journal and pages between a computer and an iPad, through a stand-in for Microsoft (tests/msmock.js).
// Run: node tests/sync.test.js  (with the app served on URL)
const { chromium, devices } = require('playwright');
const mock = require('./msmock');

const URL_ = process.env.URL || 'http://localhost:8765/';
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) failed++; };

(async () => {
  const ms = await mock.start();
  const browser = await chromium.launch();
  const setup = (ctx) => ctx.addInitScript((m) => {
    localStorage.setItem('cloud', 'ms');
    localStorage.setItem('msEndpoints', JSON.stringify({ auth: m + '/login/consumers/oauth2/v2.0', graph: m + '/graph/v1.0' }));
    localStorage.setItem('msClientId', '00000000-1111-2222-3333-444444444444');
  }, ms.url);
  const desk = await browser.newContext({ viewport: { width: 1300, height: 850 }, serviceWorkers: 'block' });
  const ipadCtx = await browser.newContext({ ...devices['iPad (gen 7) landscape'], serviceWorkers: 'block' });
  await setup(desk); await setup(ipadCtx);
  const errs = [];
  const dp = await desk.newPage(), ip = await ipadCtx.newPage();
  for (const p of [dp, ip]) p.on('pageerror', (e) => errs.push(e.message));
  const items = (p) => p.evaluate(() => window.__notesmith.current.items.map((i) => '  '.repeat(i.indent) + i.text));
  const day = (p) => p.evaluate(() => window.__notesmith.notes.filter((n) => n.type === 'journal').map((n) => n.items.map((i) => i.text).join('|')).join(' / '));
  const synced = (p) => p.waitForFunction(() => window.__notesmith.syncState.state === 'idle', null, { timeout: 15000 });
  const syncNow = async (p) => { await p.evaluate(() => window.__notesmith.sync()); };

  console.log('Signing in');
  await dp.goto(URL_);
  await dp.waitForSelector('#note-journal:not([hidden]) .jn-ta');
  await dp.keyboard.type('TODO Send RFI 104 to [[Glazing sub]]');
  await dp.keyboard.press('Enter');
  await dp.keyboard.type('Pour on L3 moved to Friday');
  await dp.keyboard.press('Escape');
  ok((await dp.textContent('.jn-sync')).includes('Sync'), 'not signed in: ☁ Sync on the day’s page');
  await dp.click('.jn-sync');
  await dp.click('.dlg button[value="ok"]');
  await dp.waitForSelector('.jn-sync-idle', { timeout: 15000 });
  const today = await dp.evaluate(() => window.__notesmith.current.day);
  ok(ms.drive.has(`day-${today}.json`) && JSON.parse(ms.drive.get(`day-${today}.json`).text).items.length === 2, 'signed in (Microsoft, PKCE): today’s page is in OneDrive');
  ok(!(await dp.evaluate(() => location.search)) && (await dp.textContent('#toast')).includes('Synced'), 'back in Notesmith, the address clean: “Synced”');
  await dp.click('.jn-page');
  await dp.waitForSelector('.jn-pagehead');
  await dp.click('.jn-items .jn-item');
  await dp.keyboard.type('Contact: Mike, 555-0101');
  await dp.keyboard.press('Escape');
  await syncNow(dp);
  const pageFile = [...ms.drive.keys()].find((k) => k.startsWith('page-'));
  ok(pageFile && JSON.parse(ms.drive.get(pageFile).text).title === 'Glazing sub', 'a page: synced too');

  console.log('The iPad');
  await ip.goto(URL_);
  await ip.waitForSelector('#app-menu');
  await ip.click('#app-menu');
  await ip.click('.menu [data-v="sync"]');
  await ip.click('.dlg button[value="ok"]');
  await ip.waitForFunction(() => window.__notesmith.notes.some((n) => n.type === 'page'), null, { timeout: 15000 });
  await synced(ip);
  await ip.click('#new-day');
  await ip.waitForSelector('.jn-today-pill');
  ok((await items(ip)).join('|') === 'TODO Send RFI 104 to [[Glazing sub]]|TODO Pour on L3 moved to Friday', 'signed in on the iPad: the computer’s day is there');
  await ip.click('.jn-page');
  await ip.waitForSelector('.jn-pagehead');
  ok((await items(ip)).join() === 'Contact: Mike, 555-0101' && (await ip.$$eval('.jn-rl', (l) => l.length)) === 1, '…and its page, with its linked reference');

  console.log('Both writing');
  await ip.click('#new-day');
  await ip.waitForSelector('.jn-today-pill');
  await ip.click('.jn-items .jn-item:nth-child(2) .jn-md');
  await ip.keyboard.press('End');
  await ip.keyboard.type(' (crane booked)');
  await ip.keyboard.press('Enter');
  await ip.keyboard.type('Walked L2 with the super');
  await ip.keyboard.press('Escape');
  await ip.evaluate(() => window.__notesmith.flush());
  await syncNow(ip);
  await dp.click('#new-day');
  await dp.waitForSelector('.jn-today-pill');
  await syncNow(dp);
  ok((await items(dp)).join('|') === 'TODO Send RFI 104 to [[Glazing sub]]|TODO Pour on L3 moved to Friday (crane booked)|TODO Walked L2 with the super', 'the iPad’s changes on the computer');

  // both change the same day without syncing: each one's change is kept
  await desk.setOffline(true); await ipadCtx.setOffline(true);
  await dp.click('.jn-items .jn-item:first-child .jn-box');           // done, on the computer
  await dp.click('.jn-items .jn-item:last-child .jn-md');
  await dp.keyboard.press('End'); await dp.keyboard.press('Enter');
  await dp.keyboard.type('Computer: call the inspector');
  await dp.keyboard.press('Escape');
  await ip.click('.jn-items .jn-item:nth-child(2) .jn-md');
  await ip.keyboard.press('End');
  await ip.keyboard.type(' 7am');
  await ip.keyboard.press('Escape');
  await ip.evaluate(() => window.__notesmith.flush()); await dp.evaluate(() => window.__notesmith.flush());
  await syncNow(dp);
  ok((await dp.textContent('.jn-sync')).includes('!'), 'offline: the badge says it couldn’t sync (and tries again)');
  await desk.setOffline(false); await ipadCtx.setOffline(false);
  await syncNow(ip); await syncNow(dp); await syncNow(ip);
  const want = 'DONE Send RFI 104 to [[Glazing sub]]|TODO Pour on L3 moved to Friday (crane booked) 7am|TODO Walked L2 with the super|TODO Computer: call the inspector';
  ok((await items(dp)).join('|') === want && (await items(ip)).join('|') === want, 'changed on both without syncing: both changes kept, line by line');

  // a line from another day, referred to on the iPad, shows on the computer
  const id = await dp.evaluate(() => window.__notesmith.current.items[3].id);
  await ip.click('.jn-prev');
  await ip.waitForFunction(() => !document.querySelector('.jn-today-pill'));
  await ip.click('.jn-items .jn-item');
  await ip.keyboard.type('Follow up: ((inspector');
  await ip.keyboard.press('Enter');
  await ip.keyboard.press('Escape');
  await ip.evaluate(() => window.__notesmith.flush());
  await syncNow(ip); await syncNow(dp);
  ok(await dp.evaluate((id) => window.__notesmith.notes.some((n) => n.type === 'journal' && n.items.some((i) => i.text === `Follow up: ((${id}))`)), id), '((a line)) from the iPad: on the computer too');

  console.log('Deleting, signing in again');
  // yesterday emptied on the computer: gone from OneDrive and the iPad
  await dp.click('.jn-prev');
  await dp.waitForFunction(() => !document.querySelector('.jn-today-pill'));
  await dp.click('.jn-items .jn-item .jn-md');
  await dp.keyboard.press('Control+a'); await dp.keyboard.press('Backspace');
  await dp.keyboard.press('Escape');
  await dp.click('#new-day');
  await dp.waitForSelector('.jn-today-pill');
  await syncNow(dp); await syncNow(ip);
  const yest = await dp.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); });
  ok(![...ms.drive.keys()].some((k) => k.includes(yest)) && !(await ip.evaluate((y) => window.__notesmith.notes.some((n) => n.day === y), yest)), 'a day emptied on one device: gone on the other');

  // a day away: Microsoft wants the sign-in again
  ms.expire();
  await dp.evaluate(() => { const a = JSON.parse(localStorage.getItem('msAuth')); a.exp = 0; localStorage.setItem('msAuth', JSON.stringify(a)); });
  await syncNow(dp);
  ok((await dp.textContent('.jn-sync')).includes('!') && await dp.evaluate(() => window.__notesmith.syncState.state === 'signin'), 'the sign-in ran out: the badge asks to sign in again');
  await ip.evaluate(() => { const a = JSON.parse(localStorage.getItem('msAuth')); a.exp = 0; localStorage.setItem('msAuth', JSON.stringify(a)); });
  await ip.reload();
  await ip.waitForFunction(() => window.__notesmith && window.__notesmith.syncState && window.__notesmith.syncState.state === 'idle' && !location.search, null, { timeout: 20000 });
  ok(true, 'the iPad, opened after it ran out: signs in again by itself (a quick trip to Microsoft and back)');
  await dp.click('.jn-sync');
  await dp.click('.dlg button[value="ok"]');
  await dp.waitForSelector('.jn-sync-idle', { timeout: 15000 });
  ok(true, 'the computer: ☁ ! › Sign in again');
  await dp.click('.jn-sync');
  ok((await dp.textContent('.dlg')).includes('Ismael Test'), 'Sync shows who’s signed in');
  await dp.click('.dlg button[value="out"]');
  await dp.click('.dlg button[value="ok"]');
  await dp.waitForSelector('.jn-sync-off');
  ok(await dp.evaluate(() => !localStorage.getItem('msAuth')) && (await dp.textContent('.jn-sync')).includes('Sync'), 'sign out: notes stay, syncing stops');

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  await ms.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
