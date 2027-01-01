// A project's logs: RFIs and submittals (who has each one, and for how long), and changes with their prices.
// Run: node tests/logs.test.js [words|making|changes|places|phone]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };
const seed = (p) => p.evaluate(async () => {
  const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); }, iso = (k) => new Date(`${day(k)}T10:00`).toISOString();
  const A = (o) => ({ status: 'open', done: false, due: '', created: day(-9), note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], ...o }), ppl = [['Dana Cole', 'Architect'], ['Maria Lopez', 'Apex Electric'], ['Sam Hill', 'Builder']].map(([name, company]) => ({ name, company }));
  const notes = [{ id: 'o14', type: 'meeting', title: 'OAC meeting #14', project: 'Maple St', created: iso(-10), updated: iso(-10), blocks: [{ id: 'b1', type: 'text', head: 'Schedule', text: '• Steel is on time\n• Roof drain size isn’t on the drawings\n\t◦ Ask the architect' }], meeting: { series: 'OAC meeting', number: 14, when: iso(-10), attendees: ppl, dropped: [], location: '', purpose: '', next: '', actionsAt: '', actions: [A({ id: 'x1', seq: 1, text: 'Reframe the stair landing', owner: 'Dana Cole', due: day(6) })] } },
    { id: 'n1', type: 'note', title: 'Lobby', project: 'Maple St', created: iso(-3), updated: iso(-3), blocks: [{ id: 'b2', type: 'text', text: 'Tile' }] }];
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res) => { tx.oncomplete = res; }); db.close();
});
async function start(browser, o, prefs = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/New_York', ...o });
  await c.addInitScript((prefs) => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false', ...prefs })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, prefs);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack || e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_ + '#/p/Maple%20St'); await p.waitForSelector('.rl-start');
  return { c, p, errs };
}
const day = (p, k) => p.evaluate((k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); }, k);
const recs = (p) => p.evaluate(() => window.__notesmith.notes.filter((n) => n.rec).map((n) => JSON.parse(JSON.stringify(n))));
const rows = (p, card) => p.$$eval(`[data-card="${card}"] .rl-r`, (e) => e.map((x) => [x.querySelector('.pp-t').textContent, (x.querySelector('small') || {}).textContent || '', [...x.querySelectorAll('.rl-e > *')].map((y) => y.textContent).join(' ')]));
const gone = (p) => p.waitForSelector('.rl-dlg', { state: 'detached' });
const save = async (p) => { await p.click('.rl-dlg button[value="ok"]'); await gone(p); };
const fill = async (p, f) => { for (const [k, v] of Object.entries(f)) await p.fill(`.rl-dlg [name="${k}"]`, v); };
const add = async (p, kind, f = {}, tap = []) => {
  if (await p.$('.rl-start')) await p.click(`[data-do="record-new:${kind}"]`); else if (kind === 'change') await p.click('[data-do="record-new:change"]'); else { await p.click('[data-card="asks"] [data-do="record-new:"]'); await p.click(`.menu [data-v="${kind}"]`); }
  await p.waitForSelector('.rl-dlg'); await fill(p, f); for (const t of tap) await p.click(t); await save(p);
};
const open = async (p, t) => { await p.click(`.rl-r:has-text("${t}")`); await p.waitForSelector('.rl-dlg'); };
const said = (p) => p.textContent('.rl-dlg .own-n');
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/logs-${n}.png` }); };

const parts = {
  async words(browser) {
    console.log('Numbers, prices, and two devices');
    const { c, p, errs } = await start(browser, { viewport: { width: 1000, height: 800 } });
    const r = await p.evaluate(async () => {
      const L = await import('./js/records.js'), M = await import('./js/merge.js'), n = (type, no) => ({ type, rec: { no } });
      const base = { id: 'a', type: 'rfi', title: 'Stair', project: 'P', blocks: [], rec: { no: '041', due: '2027-01-10', moves: [{ id: 'm1', who: 'Dana', at: '2026-12-20' }], from: null, done: '', result: '', ref: '' } }, cp = (f) => { const x = JSON.parse(JSON.stringify(base)); f(x); return x; };
      const merged = M.mergeDocs(base, cp((x) => { x.rec.moves.push({ id: 'm2', who: 'Sam', at: '2026-12-28' }); }), cp((x) => { x.rec.ref = 'A-201'; x.rec.due = '2027-01-15'; }), true);
      return { no: [L.nextNo([n('rfi', '041'), n('rfi', '9'), n('submittal', '77')], 'rfi'), L.nextNo([n('submittal', '22.1')], 'submittal'), L.nextNo([n('submittal', 'E-09')], 'submittal'), L.nextNo([], 'rfi')],
        price: ['$4,800', '18.5k', '-1,200', '(300)', '500 credit', '', 'TBD', '1.2m', '12.50', 'lots', '0'].map((x) => String(L.readPrice(x))), money: [4800, -1200, 12.5, 0].map(L.money), merged: merged.result };
    });
    ok(J(r.no) === J(['042', '23', 'E-10', '001']), 'the next number, written the way the last one is', r.no); ok(J(r.price) === J(['4800', '18500', '-1200', '-300', '-500', 'null', 'null', '1200000', '12.5', 'NaN', '0']), 'a price, however it’s typed', r.price); ok(J(r.money) === J(['$4,800', '−$1,200', '$12.50', '$0']), 'and written one way', r.money);
    const m = r.merged.rec || {}; ok(m.moves && J(m.moves.map((x) => x.who)) === J(['Dana', 'Sam']) && m.ref === 'A-201' && m.due === '2027-01-15', 'changed on two devices: both changes are kept', r.merged);
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async making(browser) {
    console.log('RFIs and submittals');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } });
    await p.click('[data-do="record-new:rfi"]'); await p.waitForSelector('.rl-dlg'); ok(await p.inputValue('[name="no"]') === '001' && J(await p.$$eval('.rl-who .rp-chip', (e) => e.map((x) => x.textContent))) === J(['You', 'Dana Cole', 'Maria Lopez']), 'a number, and the people on the job to pick from', await p.$$eval('.rl-who .rp-chip', (e) => e.map((x) => x.textContent)));
    await p.click('.rl-dlg button[value="ok"]'); ok(/What is it about/.test(await said(p)), 'it has to be about something');
    await fill(p, { title: 'Stair landing', no: '041', ref: 'A-201', since: await day(p, -12) }); await p.click('[data-who="Dana Cole"]'); ok(await p.inputValue('[name="since"]') === await day(p, -12), 'a date you typed stays'); await p.click('[data-in="10"]'); ok(await p.inputValue('[name="due"]') === await day(p, -2), '10 days, from when it was sent'); await save(p);
    await add(p, 'submittal', { title: 'Panel schedule', no: '22', who: 'the engineer', since: await day(p, -5) }); await add(p, 'rfi', { title: 'Roof drain size' }, ['[data-who="You"]']); await add(p, 'submittal', { title: 'Lobby tile' }, ['[data-res="Approved"]']);
    let r = await rows(p, 'asks'); ok(J(r.map((x) => [x[0], x[2]])) === J([['RFI 041 Stair landing', '12 days · late'], ['RFI 042 Roof drain size', 'Your turn'], ['Sub 22 Panel schedule', '5 days']]) && r[0][1] === 'With Dana Cole · A-201' && r[1][1] === 'With you', 'late first, then yours, then the longest waiting; what’s closed isn’t in the way', r);
    ok(/3\s*1 late/.test(await p.textContent('[data-card="asks"] h2')), 'how many, and how many are late'); await p.click('[data-do="all:asks"]'); r = await rows(p, 'asks'); ok(r.length === 4 && /^Sub 23 Lobby tile/.test(r[3][0]) && /^Approved \d/.test(r[3][1]) && r[3][2] === 'Closed', 'all of them, the closed ones last', r); await shot(p, 'asks');
    ok(!/RFI 041|Lobby tile/.test(await p.textContent('[data-card="notes"]')) && / 2 documents/.test(await p.textContent('.pp-sub')) && /2 docs/.test(await p.textContent('.pl-i')), 'they aren’t among the notes, or counted as documents', await p.textContent('.pp-sub'));
    // the same number twice
    await p.click('[data-card="asks"] [data-do="record-new:"]'); await p.click('.menu [data-v="rfi"]'); await fill(p, { title: 'Again', no: '041' }); await p.click('.rl-dlg button[value="ok"]'); ok(/There’s an RFI 041 already: Stair landing/.test(await said(p)), 'a number that’s taken is said'); await p.click('.rl-dlg button[value="cancel"]'); await gone(p);
    // it comes back, and goes on
    await open(p, 'Stair landing'); await p.click('[data-who="You"]'); ok(await p.inputValue('[name="since"]') === await day(p, 0), 'with someone else since today'); await save(p); ok((await rows(p, 'asks')).find((x) => /041/.test(x[0]))[2] === 'Your turn · late', 'your turn now');
    await open(p, 'Panel schedule'); await p.click('[data-res="Revise and resubmit"]'); ok(await p.inputValue('[name="who"]') === '' && /Who has it now/.test(await said(p)) && !(await p.isVisible('.rl-on')), 'revise and resubmit: it stays open, and asks who has it'); await p.click('[data-who="Maria Lopez"]'); await save(p);
    const s = (await rows(p, 'asks')).find((x) => /22/.test(x[0])); ok(s[1] === 'Revise and resubmit · With Maria Lopez' && s[2] === 'Today', 'back with who makes it', s);
    await open(p, 'Panel schedule'); ok(/Maria Lopez[\s\S]*the engineer/.test(await p.textContent('.rl-dlg .rl-h')), 'where it’s been', await p.textContent('.rl-dlg .rl-h')); await p.click('[data-res="Approved as noted"]'); ok(await p.isVisible('.rl-on') && await p.inputValue('[name="on"]') === await day(p, 0), 'the day it was approved'); await save(p); ok((await rows(p, 'asks')).filter((x) => x[2] === 'Closed').length === 2, 'closed');
    await open(p, 'Panel schedule'); await p.click('[data-res="Approved as noted"]'); await save(p); ok((await rows(p, 'asks')).filter((x) => x[2] === 'Closed').length === 1, 'and open again, if it was a mistake');
    // its page
    await open(p, 'Stair landing'); await p.click('.rl-dlg [value="page"]'); await p.waitForSelector('#note-record .mt-row'); ok(await p.inputValue('#note-title') === 'Stair landing' && await p.textContent('#note-type') === 'RFI 041' && /You, since/.test(await p.textContent('#note-record')) && /Dana Cole/.test(await p.textContent('#note-record .rl-h')), 'its page: how it stands, and room to write', await p.textContent('#note-record')); await shot(p, 'page');
    await p.fill('.tb-ta', 'Measured 42 in. on site'); await p.click('#note-record'); await p.waitForSelector('.rl-dlg'); await p.click('[data-res="Answered"]'); await save(p); await p.waitForFunction(() => /Answered/.test(document.querySelector('#note-record').textContent)); await p.click('#undo'); await p.waitForFunction(() => !/Answered/.test(document.querySelector('#note-record').textContent)); ok((await p.inputValue('.tb-ta')) === 'Measured 42 in. on site', 'Undo undoes it, and not the writing');
    await p.click('#note-menu'); const menu = await p.$$eval('.menu button', (e) => e.map((x) => x.textContent)); ok(!menu.some((x) => /Move to|Log an RFI/.test(x)), 'its menu has what goes with it', menu); const [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => { delete window.showSaveFilePicker; document.querySelector('.menu [data-v="html"]').click(); })]); const html = require('fs').readFileSync(await d.path(), 'utf8'); ok(/<h1>RFI 041 · Stair landing<\/h1>/.test(html) && /<th>Drawing or spec<\/th><td>A-201/.test(html) && /Measured 42 in/.test(html), 'exported with how it stands');
    await p.reload(); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 5); ok((await recs(p)).length === 4, 'kept');
    await p.fill('#search', 'A-201'); ok(/RFI 041 · Stair landing/.test(await p.textContent('#note-list')), 'found by its drawing'); await p.fill('#search', ''); ok(!/Stair landing/.test(await p.textContent('#note-list')), 'not in the list of documents');
    // deleted, and back
    await p.evaluate(() => { location.hash = '#/p/Maple St'; }); await p.waitForSelector('.rl-r'); await open(p, 'Roof drain'); await p.click('.rl-dlg [value="delete"]'); await p.click('.dlg:not(.rl-dlg) button.danger'); await p.waitForFunction(() => !/Roof drain/.test(document.querySelector('[data-card="asks"]').textContent)); await p.click('#toast button'); await p.waitForFunction(() => /Roof drain/.test(document.querySelector('[data-card="asks"]').textContent)); ok(true, 'deleted, with Undo');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async changes(browser) {
    console.log('Changes');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } }); await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.click('[data-do="record-new:change"]'); await p.waitForSelector('.rl-dlg'); ok(!(await p.isVisible('[name="who"]')) && await p.isVisible('[name="price"]') && await p.inputValue('[name="no"]') === '', 'a change: a price, not who has it'); await fill(p, { title: 'Extra crane day', price: 'about 5' }); await p.click('.rl-dlg button[value="ok"]'); ok(/isn’t a number/.test(await said(p)), 'a price that isn’t one is said'); await fill(p, { price: '$4,800', from: 'OAC #14' }); await p.click('[data-state="approved"]'); await save(p);
    await add(p, 'change', { title: 'Move the panel room', price: '18500', from: 'design team #4' }); await add(p, 'change', { title: 'Take out the canopy', price: '-2k' }, ['[data-state="declined"]']);
    // from an RFI
    await add(p, 'rfi', { title: 'Reframe the stair landing', no: '041' }); await open(p, 'Reframe'); await p.click('.rl-dlg [value="change"]'); await p.waitForFunction(() => /New change/.test((document.querySelector('.rl-dlg h2') || {}).textContent)); ok(await p.inputValue('[name="title"]') === 'Reframe the stair landing' && await p.inputValue('[name="from"]') === 'RFI 041', 'a change from an RFI'); await save(p);
    const r = await rows(p, 'changes'); ok(r.length === 4 && /^Reframe the stair landing/.test(r[0][0]) && r[0][1] === 'From RFI 041' && /^No price yet Asked /.test(r[0][2]) && J(r[1]) === J(['Move the panel room', 'Raised at design team #4', '$18,500 Priced']) && J(r.find((x) => /crane/.test(x[0]))) === J(['Extra crane day', 'Raised at OAC #14', '$4,800 Approved']), 'what needs a price first, then what’s waiting for a yes', r);
    ok(J(await p.$$eval('.rl-tot', (e) => e.map((x) => [...x.children].map((y) => y.textContent)))) === J([['Not approved yet', '$18,500 + 1 to price'], ['Approved', '$4,800']]), 'what’s still a risk, and what’s approved'); await shot(p, 'changes');
    await p.click('[data-do="record-copy:changes"]'); await p.waitForFunction(() => /Copied/.test(document.querySelector('#toast').textContent)); const t = await p.evaluate(async () => { const i = (await navigator.clipboard.read())[0]; return [await (await i.getType('text/plain')).text(), await (await i.getType('text/html')).text()]; }); ok(/Move the panel room\tdesign team #4\t.*\t\$18,500\tPriced/.test(t[0]) && /<table/.test(t[1]) && /Not approved yet/.test(t[1]), 'the log, to paste in Excel', t[0]);
    await p.click('[data-do="record-copy:asks"]'); await p.waitForTimeout(200); ok(/RFI 041\tReframe the stair landing/.test(await p.evaluate(() => navigator.clipboard.readText())), 'and the other one');
    await open(p, 'Move the panel'); await p.click('[data-state="approved"]'); ok(await p.isVisible('.rl-on'), 'approved: on which day'); await save(p); ok((await p.textContent('.rl-tot')).includes('1 to price') && (await p.textContent('.rl-tot.ok')).includes('$23,300'), 'the totals follow');
    await p.click('.rl-r:has-text("Reframe the stair landing") >> nth=-1'); await p.click('.rl-dlg [value="page"]'); await p.click('.rl-from'); await p.waitForFunction(() => document.querySelector('#note-type').textContent === 'RFI 041'); ok(true, 'from its page to the RFI it came from'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async places(browser) {
    console.log('From the minutes, and on Today');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } });
    await p.evaluate(() => { location.hash = '#/n/o14'; }); await p.waitForSelector('#note-meeting .mt-row'); await p.evaluate(() => { const t = document.querySelector('.tb-ta'); t.focus(); const i = t.value.indexOf('drain'); t.setSelectionRange(i, i); }); await p.click('#note-menu'); await p.click('.menu [data-v="record"]'); await p.waitForSelector('.rl-dlg');
    ok(await p.inputValue('[name="title"]') === 'Roof drain size isn’t on the drawings' && await p.inputValue('[name="from"]') === 'OAC #14' && /Maple St/.test(await p.textContent('.rl-dlg h2')), 'from the line you’re on, with the meeting it came up at', await p.inputValue('[name="title"]')); await p.click('[data-who="You"]'); await fill(p, { due: await day(p, 3) }); await save(p); ok(/RFI 001 is in Maple St’s log/.test(await p.textContent('#toast')), 'it says where it went');
    if (!(await p.isVisible('.ai-row'))) await p.click('.aif-toggle'); await p.click('.ai-row .ai-notes-btn'); await p.click('.ai-logas [data-log="submittal"]'); await p.waitForSelector('.rl-dlg'); ok(await p.inputValue('[name="title"]') === 'Reframe the stair landing' && await p.inputValue('[name="who"]') === 'Dana Cole' && await p.inputValue('[name="due"]') === await day(p, 6), 'from an action item: who has it, and its date'); await p.click('[data-kind="change"]'); await save(p); ok(await p.textContent('.ai-rec') === 'Change', 'the item shows what was logged from it'); await shot(p, 'item');
    await p.click('.ai-rec'); await p.waitForSelector('.rl-dlg'); await p.click('.rl-dlg [value="page"]'); await p.waitForSelector('.rl-from'); await p.click('.rl-from'); await p.waitForSelector('.ai-flash'); ok(true, 'and from there, back to the item');
    await p.evaluate(() => { location.hash = '#/p/Maple St'; }); await p.waitForSelector('.rl-r'); await add(p, 'rfi', { title: 'Curb height', who: 'Dana Cole', since: await day(p, -9), due: await day(p, -1) });
    await p.click('#new-day'); await p.waitForSelector('.my-i'); const mine = (await p.textContent('.my-i:has-text("Roof drain")')).replace(/\s+/g, ' '); ok(/RFI 001 · Maple St/.test(mine) && !(await p.$('.my-i:has-text("Roof drain") .my-box')), 'what’s with you is on today’s page', mine);
    const w = (await p.textContent('.jn-wait')).replace(/\s+/g, ' '); ok(/Dana Cole.*Curb height.*RFI 002 · Maple St · 1 day late/.test(w), 'what’s with others is under Waiting on others', w); await p.click('.wt-p:has-text("Dana Cole") .wt-mail'); await p.waitForSelector('#fu-text'); ok(/• RFI 002 Curb height \(was due/.test(await p.inputValue('#fu-text')), 'and in the follow-up email', await p.inputValue('#fu-text')); await p.click('.fu-dlg button[value="cancel"]');
    await p.click('.my-i:has-text("Roof drain") .my-t'); await p.waitForSelector('.rl-dlg'); await p.click('[data-res="Answered"]'); await save(p); await p.waitForFunction(() => !/Roof drain/.test((document.querySelector('.jn-mine') || {}).textContent)); ok(true, 'answered: it’s off the list');
    await p.click('#new-note'); await p.click('.menu [data-v="record"]'); await p.waitForSelector('.rl-dlg'); await fill(p, { title: 'No project yet' }); await p.click('.rl-dlg button[value="ok"]'); ok(/Which project/.test(await said(p)), 'from ＋ New: it asks for the project'); await p.click('[data-p="Maple St"]'); ok(await p.inputValue('[name="no"]') === '003', 'and numbers it from that project’s'); await save(p); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async phone(browser) {
    console.log('On the iPhone');
    const { c, p, errs } = await start(browser, devices['iPhone 13']); const fits = () => p.evaluate(() => { const d = document.querySelector('dialog[open]') || document.body; return [document.documentElement.scrollWidth <= innerWidth, [...d.querySelectorAll('*')].filter((x) => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 0.5).length]; });
    await p.tap('[data-do="record-new:rfi"]'); await p.waitForSelector('.rl-dlg'); ok(J(await fits()) === J([true, 0]), 'the form fits', await fits()); await fill(p, { title: 'Stair landing at the second floor, by the storefront', who: 'Dana Cole', since: await day(p, -12), due: await day(p, -2) }); await shot(p, 'phone-form'); await save(p); await add(p, 'change', { title: 'Extra crane day', price: '4800', from: 'OAC #14' }); await p.evaluate(() => document.querySelector('[data-card="asks"]').scrollIntoView()); ok(J(await fits()) === J([true, 0]), 'the logs fit', await fits()); await shot(p, 'phone-logs');
    await p.evaluate(() => document.querySelector('[data-card="changes"]').scrollIntoView()); await shot(p, 'phone-changes'); await p.tap('.rl-r:has-text("crane")'); await p.tap('.rl-dlg [value="page"]'); await p.waitForSelector('#note-record .mt-row'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && ![...document.querySelectorAll('#note-scroll *')].some((x) => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 0.5)), 'its page fits'); await shot(p, 'phone-page'); ok(!errs.length, 'no errors', errs); await c.close();
  },
};
(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2).filter((x) => parts[x]);
  for (const k of want.length ? want : Object.keys(parts)) await parts[k](browser).catch((e) => ok(false, `${k} ran to its end`, e.message));
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exitCode = failed ? 1 : 0;
})();
