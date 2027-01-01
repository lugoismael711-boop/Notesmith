// Running a meeting (one topic at a time), and a page for each company.
// Run: node tests/run.test.js [meeting|edges|pencil|phone|company|people]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };
const seed = (p) => p.evaluate(async () => {
  const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); }, iso = (k, t = '10:00') => new Date(`${day(k)}T${t}`).toISOString();
  const A = (o) => ({ status: 'open', done: false, due: '', created: day(-14), note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], ...o }), P = (...l) => l.map(([name, company, at]) => ({ name, company, ...(at ? { at } : {}) }));
  const H = (x, ...l) => l.map((head, i) => ({ id: x + i, type: 'text', head, text: '', topic: 't' + i })), M = (id, type, title, project, k, blocks, attendees, actions, series = true) => { const no = +(/#(\d+)/.exec(title) || [])[1] || 0; return { id, type, title, project, created: iso(k), updated: iso(k), blocks, meeting: { series: series ? title.replace(/ #\d+/, '') : '', number: no, when: iso(k), attendees, dropped: [], location: '', purpose: '', next: '', actionsAt: '', actions } }; };
  const ppl = P(['Dana Cole', 'Cole Architects'], ['Maria Lopez', 'Apex Electric'], ['Sam Hill', 'Builder']), it = [A({ id: 'x1', seq: 1, text: 'Confirm the steel date', owner: 'Dana Cole', due: day(-2), topic: 't1', under: 'Schedule' }), A({ id: 'x2', seq: 2, text: 'Panel layout', owner: 'Maria Lopez', due: day(4) })];
  const B = H('b', 'Safety', 'Schedule', 'RFIs'); const old = H('a', 'Safety', 'Schedule', 'RFIs'); old[1].text = '• Steel is two weeks out';
  const notes = [M('o13', 'meeting', 'OAC meeting #13', 'Maple St', -14, old, ppl, it), M('o14', 'agenda', 'OAC meeting #14', 'Maple St', 0, B, ppl, it.map((a) => ({ ...a, carried: true, from: 13 }))), M('later', 'agenda', 'Kickoff', 'Maple St', 9, H('k', 'Scope'), [], [], false), M('bare', 'meeting', 'Site talk', 'Pier 9', 0, [{ id: 'z1', type: 'text', text: '' }], [], [], false),
    M('s8', 'meeting', 'Subcontractor coordination #8', 'Maple St', -15, [{ id: 'sb', type: 'text', text: '' }], P(['Maria Lopez', 'Apex Electric', 'present'], ['Ben Ortiz', 'Apex Electric, Inc.', 'present'], ['Lee Park', 'Hart Steel'], ['Sam Hill', 'Builder']), [A({ id: 'a1', seq: 1, text: 'Panel schedule', owner: 'Maria Lopez', due: day(-3), files: [{ id: 'f1', media: 'md1', name: 'Panel schedule.pdf' }] }), A({ id: 'a2', seq: 2, text: 'Order the fixtures', owner: 'Ben Ortiz', due: day(5) }), A({ id: 'a3', seq: 3, text: 'Power for the hoist', owner: 'Apex Electric', due: day(-1) }), A({ id: 'a4', seq: 4, text: 'Beam repair drawing', owner: 'Lee Park' }), A({ id: 'a5', seq: 5, text: 'Cut sheets', owner: 'Maria Lopez', status: 'closed', done: true, files: [{ id: 'f2', media: 'md2', name: 'Cut sheets.pdf' }] })]),
    M('p2', 'meeting', 'Design team #2', 'Pier 9', -4, [{ id: 'pb', type: 'text', text: '' }], P(['Maria Lopez', 'Apex Electric', 'absent'], ['Sam Hill', 'Builder']), [A({ id: 'b1', seq: 1, text: 'Device count', owner: 'Maria Lopez & Sam Hill', due: day(9) })]),
    { id: 'r1', type: 'submittal', title: 'Switchgear', project: 'Pier 9', created: iso(-9), updated: iso(-9), blocks: [{ id: 'rb', type: 'file', name: 'Switchgear.pdf', media: 'md3', size: 10 }], rec: { no: '22', ref: '', due: day(2), moves: [{ id: 'm1', who: 'Ben Ortiz', at: day(-9) }], done: '', result: '', from: null, price: null, asked: '', state: '', decided: '' } }];
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res) => { tx.oncomplete = res; }); db.close();
});
async function start(browser, o, at, prefs = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/New_York', ...o });
  await c.addInitScript((prefs) => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false', ...prefs })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, prefs);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack || e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && (document.querySelector('#note-meeting .mt-row') || document.querySelector('#note-co h1')));
  return { c, p, errs };
}
const note = (p, id) => p.evaluate((id) => JSON.parse(JSON.stringify(window.__notesmith.notes.find((n) => n.id === id) || null).replace(/\u00a0/g, ' ')), id);
const day = (p, k) => p.evaluate((k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); }, k);
const begin = async (p) => { await p.click('#run-btn'); await p.click('dialog[open] button[value="ok"]'); await p.waitForSelector('body.running #run-top h1'); };
const head = (p) => p.textContent('#run-top h1');
const go = async (p, k = 1) => { for (let i = 0; i < k; i++) { const was = await p.textContent('.rn-jump'); await p.click('#run-nav [data-run="next"]'); await p.waitForFunction((was) => document.querySelector('.rn-jump').textContent !== was, was); } };
const items = (p) => p.$$eval('.rn-i', (e) => e.map((x) => x.querySelector('.rn-t').textContent));
const shown = (p) => p.$$eval('#blocks > .blk', (e) => e.filter((x) => x.offsetParent).map((x) => x.dataset.id));
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/run-${n}.png` }); };

const parts = {
  async meeting(browser) {
    console.log('Running a meeting');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 860 } }, '#/n/o14');
    await begin(p); const n = await note(p, 'o14'), kept = await p.evaluate(() => window.__notesmith.notes.filter((x) => x.agendaOf === 'o14').length);
    ok(n.type === 'meeting' && kept === 1 && n.run && n.run.at && !n.run.end, 'started: the agenda is the minutes now, with a copy kept as it was', [n.type, kept, n.run]);
    ok(!(await p.isVisible('#list-pane')) && !(await p.isVisible('#note-meeting')) && !(await p.isVisible('#bottombar')) && await head(p) === 'OAC meeting #14' && (await shown(p)).length === 0, 'a clean screen: who’s here, and what’s open');
    ok(J(await items(p)) === J(['13.01 Confirm the steel date', '13.02 Panel layout']) && await p.$$eval('.rn-i.late', (e) => e.length) === 1, 'what’s open from earlier meetings, and what’s late', await items(p));
    await p.click('.rn-who [data-att="0"]'); await p.click('.rn-who [data-att="0"]'); await p.click('.rn-all'); ok(J((await note(p, 'o14')).meeting.attendees.map((a) => a.at)) === J(['absent', 'present', 'present']) && !(await p.$('.rn-all')), 'who’s here, marked');
    await p.click('.rn-i[data-ai="x2"] .rn-place'); await p.click('.menu button:has-text("RFIs")'); ok((await note(p, 'o14')).meeting.actions[1].under === 'RFIs', 'an item, put under its topic');
    await go(p); ok(await head(p) === 'Safety' && /Topic 1 of 3/.test(await p.textContent('.rn-jump')) && (await items(p)).length === 0 && J(await shown(p)) === J(['b0']), 'the first topic, and only its notes', [await shown(p), await items(p)]);
    await go(p); ok(J(await items(p)) === J(['13.01 Confirm the steel date']) && /1 open item from last time/.test(await p.textContent('#run-top')) && /Safety/.test(await p.textContent('[data-run="prev"]')) && /RFIs/.test(await p.textContent('[data-run="next"]')), 'its open items come up with it, and what’s before and after');
    await p.click('.rn-past'); ok(/Steel is two weeks out/.test(await p.textContent('#blocks .blk:not(.run-off) .tb-past')), 'what was said last time, a tap away'); await p.click('.rn-past');
    // an action item, a decision, a note
    await p.click('[data-run="item"]'); await p.click('.rn-add'); ok(await p.isVisible('.rn-a'), 'an item with nothing in it isn’t added'); ok(J(await p.$$eval('[data-own]', (e) => e.map((x) => x.dataset.own))) === J(['Maria Lopez', 'Sam Hill']), 'the people who are here, to pick from');
    await p.fill('.rn-text', 'Send the crane plan'); await p.click('[data-own="Maria Lopez"]'); await p.click('.rn-dues [data-due]:has-text("1 week")'); await shot(p, 'add'); await p.click('.rn-add'); let a = (await note(p, 'o14')).meeting.actions[2];
    ok(a.text === 'Send the crane plan' && a.owner === 'Maria Lopez' && a.due === await day(p, 7) && a.topic === 't1' && a.seq === 1 && !a.carried && (await items(p))[1] === '14.01 Send the crane plan', 'an action item: who, when, and under this topic', a);
    await p.click('[data-run="decision"]'); await p.fill('.rn-text', 'Pour on Friday'); await p.keyboard.press('Enter'); await p.click('[data-run="note"]'); await p.keyboard.type('Rain on Thursday'); let b = (await note(p, 'o14')).blocks[1];
    ok(b.text === '• Decision: Pour on Friday\n• Rain on Thursday' && J(b.fmt) === J([[2, 11, { b: 1 }]]), 'a decision and a note, in the topic’s notes', b); await shot(p, 'topic');
    await p.click('[data-run="note"]'); await go(p); b = (await note(p, 'o14')).blocks[1]; ok(b.text === '• Decision: Pour on Friday\n• Rain on Thursday', 'a bullet left empty isn’t kept', b.text); ok(J(await items(p)) === J(['13.02 Panel layout']), 'the item put under this topic is here');
    // an item, done; and everything on it
    await p.click('.rn-check'); ok((await note(p, 'o14')).meeting.actions[1].status === 'closed' && await p.$('.rn-i.done'), 'a tap closes an item'); await p.click('#undo'); ok((await note(p, 'o14')).meeting.actions[1].status === 'open' && await p.isVisible('#run-top'), 'undo puts it back, and the meeting goes on');
    await p.click('.rn-open'); await p.waitForSelector('#ai-card .ai-note'); await p.fill('#ai-card .ai-note', 'Waiting on the vendor'); await p.click('.acp-close'); ok(await p.textContent('.rn-note') === 'Waiting on the vendor' && (await note(p, 'o14')).meeting.actions[1].note === '• Waiting on the vendor', 'a tap on its words: everything on it, and its notes');
    // wrapping up
    await go(p); ok(await head(p) === 'Before everyone leaves' && J(await items(p)) === J(['14.01 Send the crane plan']) && /3 open in all/.test(await p.textContent('.rn-sum')), 'wrapping up: what’s new', [await items(p), await p.textContent('.rn-sum')]);
    await p.fill('.rn-next', `${await day(p, 14)}T10:00`); ok(new Date((await note(p, 'o14')).meeting.next).getTime() > Date.now(), 'the next meeting’s day'); await p.click('[data-run="finish"]'); await p.waitForSelector('#note-meeting .mt-row');
    ok(!!(await note(p, 'o14')).run.end && !(await p.isVisible('#run-btn')) && await p.isVisible('#blocks .tb-head') && (await shown(p)).length === 3 && await p.isVisible('#list-pane'), 'finished: its minutes, whole');
    // and at the next one
    await p.click('#toast button').catch(() => {}); await p.waitForSelector('body.running'); ok(!(await note(p, 'o14')).run.end, 'back to it, if that was too soon'); await p.click('#run-exit'); ok(!(await p.$('body.running')) && /Back to the meeting/.test(await p.textContent('#run-btn')), 'closed: it can be gone back to');
    await p.click('#note-menu'); await p.click('.menu button:has-text("Next meeting")'); await p.waitForFunction(() => window.__notesmith.notes.some((x) => x.meeting && x.meeting.number === 15)); const nx = await p.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.notes.find((x) => x.meeting && x.meeting.number === 15))));
    ok(!nx.run && J(nx.meeting.actions.map((x) => [x.id.length > 2 ? 'new' : x.id, x.under || ''])) === J([['x1', 'Schedule'], ['x2', 'RFIs'], ['new', 'Schedule']]), 'the next meeting has the items, each under its topic', nx.meeting.actions);
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async edges(browser) {
    console.log('Other meetings, and leaving in the middle');
    const { c, p, errs } = await start(browser, { viewport: { width: 1100, height: 800 } }, '#/n/later');
    ok(!(await p.isVisible('#run-btn')) && await p.isVisible('#to-minutes'), 'an agenda for another day: no ▶ on the page'); await p.click('#note-menu'); ok(await p.isVisible('.menu button:has-text("Run the meeting")'), 'it’s in ⋯'); await p.click('.menu-scrim', { position: { x: 5, y: 5 } });
    await p.evaluate(() => { location.hash = '#/n/o14'; }); await p.waitForSelector('#run-btn:visible'); await p.click('#run-btn'); await p.click('dialog[open] button[value="cancel"]'); ok((await note(p, 'o14')).type === 'agenda' && !(await p.$('body.running')), 'cancelled: it’s still the agenda');
    await begin(p); ok(await p.isDisabled('#undo'), 'undo doesn’t turn it back into the agenda in the middle'); await go(p, 2); await p.click('[data-run="note"]'); await p.evaluate(() => { location.hash = '#/p/Maple%20St'; }); await p.waitForSelector('#note-proj h1'); ok(!(await p.$('body.running')) && !(await p.isVisible('#run-nav')) && await p.isVisible('#list-pane'), 'another page opened in the middle: the meeting’s screen is gone');
    await p.evaluate(() => { location.hash = '#/n/o14'; }); await p.waitForSelector('#run-btn:visible'); ok(/Back to the meeting/.test(await p.textContent('#run-btn')), 'and can be gone back to'); await p.click('#run-btn'); await p.waitForSelector('#run-top h1');
    await p.click('.rn-jump'); await p.click('.menu button:has-text("RFIs")'); ok(await head(p) === 'RFIs', 'straight to a topic'); await p.click('.rn-jump'); await p.click('.menu button:has-text("Add a topic")'); await p.fill('dialog[open] input', 'Parking'); await p.click('dialog[open] button[value="ok"]'); await p.waitForFunction(() => document.querySelector('#run-top h1').textContent === 'Parking'); ok(J((await note(p, 'o14')).blocks.map((b) => b.head)) === J(['Safety', 'Schedule', 'RFIs', 'Parking']), 'a topic added on the spot');
    await p.keyboard.type('Gate code'); ok(/Gate code/.test((await note(p, 'o14')).blocks[3].text), 'and written in', (await note(p, 'o14')).blocks); await p.click('#run-exit');
    // a meeting with no topics
    await p.evaluate(() => { location.hash = '#/n/bare'; }); await p.waitForFunction(() => document.querySelector('#note-title').value === 'Site talk'); await p.click('#run-btn'); await p.waitForSelector('body.running'); await go(p); ok(await head(p) === 'The meeting' && /Topic 1 of 1/.test(await p.textContent('.rn-jump')) && J(await shown(p)) === J(['z1']), 'a meeting with no topics is one topic');
    await p.click('[data-run="item"]'); await p.fill('.rn-text', 'Fix the gate'); await p.click('.rn-add'); ok(J(await items(p)) === J(['1 Fix the gate']) || (await items(p)).length === 1, 'an item there shows there', await items(p)); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async pencil(browser) {
    console.log('With the Pencil (iPad)');
    const { c, p, errs } = await start(browser, devices['iPad (gen 7) landscape'], '#/n/o14'); await begin(p); ok(!(await p.isVisible('#bottombar')), 'no keys until there’s something to write in'); await go(p, 2);
    ok(await p.isVisible('#bottombar [data-key="enter"]') && await p.isVisible('#add-ink'), 'on a topic: Enter and the handwriting pad are at the bottom');
    const at = await p.evaluate(() => { const nav = document.querySelector('#run-nav').getBoundingClientRect(), x = document.elementFromPoint(innerWidth / 2, nav.top - 12); return { ta: x.classList.contains('tb-ta'), id: (x.closest('.blk') || { dataset: {} }).dataset.id, mode: x.getAttribute('inputmode') }; });
    ok(at.ta && at.id === 'b1' && at.mode === 'none', 'the blank paper, down to the buttons, is the topic’s to write on, with no keyboard coming up', at);
    await p.click('[data-run="note"]'); await p.keyboard.insertText('Steel lands Monday'); await p.click('[data-key="enter"]'); await p.keyboard.insertText('Crew of six'); ok((await note(p, 'o14')).blocks[1].text === '• Steel lands Monday\n• Crew of six', '＋ Note, write, Enter, write', (await note(p, 'o14')).blocks[1]);
    await p.click('[data-run="item"]'); ok(await p.getAttribute('.rn-text', 'inputmode') === 'none', 'an item’s box is written in too'); await p.keyboard.insertText('Order the anchors'); await p.click('[data-key="enter"]'); ok(!(await p.isVisible('#run-add')) && (await items(p)).includes('14.01 Order the anchors'), 'and Enter adds it', await items(p)); await shot(p, 'pencil');
    const box = await p.$$eval('#run-nav button', (e) => e.map((x) => Math.round(Math.min(x.offsetWidth, x.offsetHeight)))); ok(box.every((x) => x >= 56), 'big buttons', box); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async phone(browser) {
    console.log('On a phone');
    const { c, p, errs } = await start(browser, devices['iPhone 13'], '#/n/o14'); await begin(p); await go(p, 2); await p.click('[data-run="item"]'); await p.fill('.rn-text', 'Call the city'); await p.click('.rn-add');
    ok(!(await p.isVisible('#bottombar')) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#note-scroll').scrollWidth <= innerWidth), 'it fits'); ok(await p.evaluate(() => { const t = document.querySelector('#toast').getBoundingClientRect(), n = document.querySelector('#run-nav').getBoundingClientRect(); return t.bottom < n.top; }), 'messages don’t cover the buttons'); ok(await p.isVisible('.rn-photo'), 'a photo can be added'); await shot(p, 'phone');
    await p.evaluate(() => { location.hash = '#/c/Apex%20Electric'; }); await p.waitForSelector('#note-co h1'); ok(await p.evaluate(() => document.querySelector('#note-scroll').scrollWidth <= innerWidth), 'a company’s page fits'); await p.click('#note-co [data-do="who"][data-name="Maria Lopez"]'); await p.fill('[name="phone"]', '(212) 555-0142'); await p.click('dialog[open] button[value="ok"]'); await p.waitForSelector('.co-tel');
    ok(await p.getAttribute('.co-tel', 'href') === 'tel:2125550142', 'a tap calls them', await p.getAttribute('.co-tel', 'href')); await shot(p, 'company-phone'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async company(browser) {
    console.log('A company’s page');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } }, '#/c/apex%20electric%20inc');
    ok(await p.textContent('#note-co h1') === 'Apex Electric' && /^2 projects/.test(await p.textContent('.pp-sub')), 'one page, however its name is written', await p.textContent('.pp-sub')); const t = (id) => p.$$eval(`[data-card="${id}"] .pp-r`, (e) => e.map((x) => x.querySelector('.pp-t').textContent));
    ok(J((await t('items')).sort()) === J(['Device count', 'Order the fixtures', 'Panel layout', 'Panel schedule', 'Power for the hoist', 'Switchgear']) && /6\s*2 late/.test(await p.textContent('[data-card="items"] h2')), 'what its people owe, what’s under its own name, and a submittal it has', [await t('items'), await p.textContent('[data-card="items"] h2')]);
    ok(J(await p.$$eval('.co-g', (e) => e.map((x) => x.textContent))) === J(['Maple St ›4 open · 2 late', 'Pier 9 ›2 open']), 'by project', await p.$$eval('.co-g', (e) => e.map((x) => x.textContent))); ok(J((await t('people')).sort()) === J(['Ben Ortiz', 'Maria Lopez']), 'its people, and not you', await t('people'));
    ok(J(await t('meets')) === J(['OAC meeting #13', 'Subcontractor coordination #8']), 'the meetings they came to, not the one they missed', await t('meets')); ok(J((await t('files')).sort()) === J(['Cut sheets.pdf', 'Panel schedule.pdf', 'Switchgear.pdf']), 'its files, those of closed items too', await t('files')); await shot(p, 'company');
    await p.click('[data-do="mail-all"]'); const m = await p.inputValue('#fu-text'); ok(/^Hi Apex Electric,/.test(m) && /Maple St\n[\s\S]*Pier 9\n/.test(m) && /Sub 22 Switchgear/.test(m), 'an email to the company with all of it', m); await p.click('.fu-dlg button[value="cancel"]');
    await p.click('.co-p'); await p.waitForSelector('#note-proj h1'); ok(await p.textContent('#note-proj h1') === 'Maple St' && J(await p.$$eval('.co-on button', (e) => e.map((x) => x.textContent))) === J(['Apex Electric ›', 'Cole Architects ›', 'Hart Steel ›']), 'the project, and the companies on it', await p.$$eval('.co-on button', (e) => e.map((x) => x.textContent)));
    await p.click('.co-on button:has-text("Hart")'); await p.waitForFunction(() => document.querySelector('#note-co h1') && document.querySelector('#note-co h1').textContent === 'Hart Steel'); ok(J(await t('items')) === J(['Beam repair drawing']), 'from a project to one of them'); await p.click('#note-co [data-do="item"]'); await p.waitForSelector('#note-meeting .mt-row'); ok(await p.inputValue('#note-title') === 'Subcontractor coordination #8' && !(await p.isVisible('#note-co')), 'an item opens in its meeting'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async people(browser) {
    console.log('All the companies, and who someone works for');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } }, '#/n/o14'); await p.click('#app-menu'); await p.click('.menu button:has-text("Companies")'); await p.waitForSelector('#note-co [data-do="company"]'); const names = () => p.$$eval('#note-co [data-do="company"] .pp-t', (e) => e.map((x) => x.textContent));
    ok(J(await names()) === J(['Apex Electric', 'Cole Architects', 'Hart Steel']), 'all of them, the most late first; your own isn’t one of them', await names()); await p.fill('#search', 'hart'); await p.click('[data-open-company]'); await p.waitForFunction(() => document.querySelector('#note-co h1').textContent === 'Hart Steel'); ok(true, 'found by searching'); await p.fill('#search', '');
    await p.click('#note-co [data-do="who"]'); await p.fill('#wp-email', 'lee@hart.example'); await p.fill('[name="company"]', 'Hart & Sons'); await p.click('dialog[open] button[value="ok"]'); await p.click('#note-co [data-do="list"]'); await p.waitForSelector('#note-co [data-do="company"]'); ok((await names()).includes('Hart & Sons') && !(await names()).includes('Hart Steel'), 'someone’s company, changed', await names());
    ok(J(await p.evaluate(() => JSON.parse(localStorage.getItem('contacts'))['lee park'])) === J({ name: 'Lee Park', email: 'lee@hart.example', also: '', company: 'Hart & Sons' }), 'kept with their address');
    await p.evaluate(() => document.querySelector('#new-day').click()); await p.click('button.wt-who[data-who="maria lopez"]'); await p.fill('[name="phone"]', '212 555 0142'); await p.click('dialog[open] button[value="ok"]'); await p.waitForFunction(() => /0142/.test(localStorage.getItem('contacts'))); ok((await p.evaluate(() => JSON.parse(localStorage.getItem('contacts'))['maria lopez'])).phone === '212 555 0142', 'a phone number on its own is kept');
    await p.click('button.wt-who[data-who="maria lopez"]'); await p.click('dialog[open] button[value="company"]'); await p.waitForSelector('#note-co h1'); ok(await p.textContent('#note-co h1') === 'Apex Electric' && /212 555 0142/.test(await p.textContent('[data-card="people"]')), 'from Today to everything about their company'); await p.goto(URL_ + '#/c/Nobody'); await p.waitForFunction(() => /Nobody/.test((document.querySelector('#note-co h1') || {}).textContent)); ok(/Nobody from Nobody/.test(await p.textContent('#note-co')), 'a company that isn’t there says so'); ok(!errs.length, 'no errors', errs); await c.close();
  },
};
(async () => {
  const browser = await chromium.launch(), only = process.argv.slice(2);
  for (const k of only.length ? only : Object.keys(parts)) { try { await parts[k](browser); } catch (e) { ok(false, k + ' stopped', (e.stack || e.message).slice(0, 700)); } }
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
})();
