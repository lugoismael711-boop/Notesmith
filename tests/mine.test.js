// The notebook's owner, and the action items they're responsible for on today's page.
// Run: node tests/mine.test.js  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null;
const J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x))); if (!c) failed++; };

/** Three meetings of a series, a kept agenda, another project's meeting and one on its own, saved as if written before. */
const seed = (p) => p.evaluate(async () => {
  const pad = (k) => String(k).padStart(2, '0'), day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const A = (o) => ({ owner: '', status: 'open', done: o.status === 'closed', note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], due: '', created: day(-14), ...o });
  const mk = (id, title, project, series, number, when, actions, o = {}) => ({ id, title, type: 'meeting', project, created: day(when) + 'T15:00:00.000Z', updated: day(when) + 'T15:00:00.000Z', blocks: [{ id: id + 'b', type: 'text', text: '' }],
    meeting: { series, number, when: day(when) + 'T15:00:00.000Z', attendees: [{ name: 'Kim Park', company: 'PM' }], dropped: o.dropped || [], actions, location: '', purpose: '', next: '', actionsAt: '' }, ...(o.agendaOf ? { agendaOf: o.agendaOf, type: 'agenda' } : {}) });
  const c = { carried: true, from: 1 };
  const one = [A({ id: 'a1', seq: 1, text: 'Follow up on the review', owner: 'Jane Doe', due: day(-7) }), A({ id: 'a2', seq: 2, text: 'Cut sheets', owner: 'Kim Park', due: day(3) }), A({ id: 'a3', seq: 3, text: 'Taken off later', owner: 'Jane Doe' }), A({ id: 'a4', seq: 4, text: 'Closed later', owner: 'Jane Doe' }), A({ id: 'a5', seq: 5, text: 'Given to someone else later', owner: 'Jane Doe' })];
  const three = [A({ ...one[0], ...c, nextAct: 'Send the comparison', nextDue: day(6) }), A({ ...one[1], ...c, nextAct: 'Check the cut sheets', nextOwner: 'Jane Doe', nextDue: day(2) }), A({ ...one[4], ...c, owner: 'Kim Park' }),
    A({ id: 'b1', seq: 1, text: 'Shared one', owner: 'Kim Park, jane doe', due: 'ASAP' }), A({ id: 'b2', seq: 2, text: 'Waiting', owner: 'Jane Doe', due: day(1), status: 'hold' }), A({ id: 'b3', seq: 3, text: 'Short name', owner: 'J. Doe', due: 'TBD' }), A({ id: 'b4', seq: 4, text: 'Another Jane', owner: 'Jane Doerr', due: day(1) })];
  const notes = [mk('m1', 'Check-In #1', '45 Malta', 'Weekly Check-In', 1, -14, one),
    mk('m2', 'Check-In #2', '45 Malta', 'Weekly Check-In', 2, -7, [A({ ...one[0], ...c }), A({ ...one[1], ...c }), A({ ...one[3], ...c, status: 'closed' }), A({ ...one[4], ...c })], { dropped: ['a3'] }),
    mk('m3', 'Check-In #3', '45 Malta', 'Weekly Check-In', 3, 0, three), mk('m3a', 'Check-In #3', '45 Malta', 'Weekly Check-In', 3, 0, three, { agendaOf: 'm3' }),
    mk('x1', 'Site walk', 'Grant', '', 0, -2, [A({ id: 'g1', seq: 1, text: 'Order the hoist', owner: 'Jane Doe (PM, ACME) & Kim Park', due: day(-1) })])];
  const db = await new Promise((res, rej) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction('notes', 'readwrite');
  for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((r) => { tx.oncomplete = r; });
  db.close();
});
const rows = (p) => p.$$eval('.my-i', (els) => els.map((e) => ({ t: e.querySelector('.my-t').textContent, m: [...e.querySelectorAll('.my-m')].map((x) => x.textContent), d: e.querySelector('.my-d').textContent, box: !!e.querySelector('.my-box'), over: e.classList.contains('my-over'), done: e.classList.contains('jn-ticked') })));
const inDb = (p, id, aid) => p.evaluate(async ([id, aid]) => { const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }); const n = await new Promise((r) => { const q = db.transaction('notes').objectStore('notes').get(id); q.onsuccess = () => r(q.result); }); db.close(); return n.meeting.actions.find((a) => a.id === aid).status; }, [id, aid]);

/** Today opens on the project last worked in: every project's. */
const every = async (p) => { if (await p.$('.jn-forb:not(:has-text("All projects"))')) { await p.click('.jn-forb'); await p.click('.menu [data-v="all"]'); await p.waitForSelector('.jn-forb:has-text("All projects")'); } };
async function computer(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(() => { delete window.showSaveFilePicker; });
  const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack));
  await p.goto(URL_); await p.waitForSelector('.jn-day');
  ok(!(await p.innerHTML('.jn-mine')).trim() && await p.isHidden('#owner-name'), 'with no meetings, today asks nothing');
  await seed(p); await p.goto('about:blank'); await p.goto(URL_); await p.waitForSelector('.my-ask');
  const chips = await p.$$eval('.my-ask [data-me]', (els) => els.map((e) => e.textContent));
  ok(J(chips) === J(['Jane Doe 4', 'Kim Park 4', 'J. Doe 1', 'Jane Doerr 1']), 'today asks whose notebook it is, with the names on the open items', chips);
  if (OUT) await p.screenshot({ path: OUT + '/ask.png' });
  await p.click('.my-ask [data-me="Jane Doe"]'); await p.waitForSelector('.my-i');
  ok((await rows(p)).every((x) => /45 Malta/.test(x.m[0])) && /^1 more in other projects 1 overdue ›$/.test((await p.textContent('.jn-mine .my-else')).trim()), 'today is for the project last worked in; how many more there are is said', await p.textContent('.jn-mine'));
  await p.click('.jn-mine .my-else'); await p.waitForSelector('.jn-forb:has-text("All projects")');
  let r = await rows(p);
  ok(J(r.map((x) => x.t)) === J(['Follow up on the review', 'Order the hoist', 'Shared one', 'Check the cut sheets', 'Waiting']), 'your open items, from every meeting, by target: not those closed, taken off, given to someone else or a like name’s', r.map((x) => x.t));
  ok(r[0].over && r[1].over && !r[2].over && r[2].d === 'ASAP' && (await p.textContent('.jn-mine summary')).replace(/\s+/g, ' ') === 'My action items 5 2 overdue', 'what’s overdue stands out', await p.textContent('.jn-mine summary'));
  ok(r[0].m[0] === '1.01 · 45 Malta · Weekly Check-In #3' && /^Next: Send the comparison \(target /.test(r[0].m[1]) && r[1].m[0] === '1.01 · Grant · Site walk', 'each with its number, its last meeting and its next action', r);
  ok(!r[3].box && r[3].m[0].startsWith('Next action on 1.02 Cut sheets · ') && r[4].m[0].endsWith('On hold'), 'a next action given to you on someone else’s item is there too', r[3]);
  ok(await p.textContent('#owner-name') === 'Jane Doe', 'your name is on the notebook');
  if (OUT) await p.screenshot({ path: OUT + '/mine.png' });

  // another way your name is written
  await p.click('#owner-name'); await p.waitForSelector('.owner-dlg');
  ok(await p.textContent('.own-n') === '5 open action items', 'the name’s dialog says how many it finds');
  await p.fill('#own-also', 'J Doe'); ok(await p.textContent('.own-n') === '6 open action items', 'and more, with another way it’s written');
  if (OUT) await p.screenshot({ path: OUT + '/owner.png' });
  await p.click('.dlg button[value="ok"]'); await p.waitForFunction(() => document.querySelectorAll('.my-i').length === 6);
  ok((await rows(p))[4].t === 'Short name', 'then they’re all there');

  // written on today's page meanwhile: nothing lost
  await p.click('.jn-item .jn-md, .jn-item .jn-ta'); await p.keyboard.type('Call the inspector');
  await p.click('.my-i >> nth=0 >> .my-box');
  ok((await rows(p))[0].done && (await p.textContent('.jn-mine .jn-count')) === '5' && await inDb(p, 'm3', 'a1') === 'closed', 'tick one: it’s closed in its last meeting');
  ok(await inDb(p, 'm1', 'a1') === 'open', 'the earlier meetings’ records stay as they were');
  ok((await p.textContent('#toast')).includes('1.01 is closed in 45 Malta · Weekly Check-In #3'), 'and it says where', await p.textContent('#toast'));
  await p.click('#toast button'); ok(!(await rows(p))[0].done && await inDb(p, 'm3', 'a1') === 'open', 'Undo opens it again');
  await p.click('.my-i:has-text("Waiting") .my-box'); await p.click('.my-i:has-text("Waiting") .my-box'); ok(await inDb(p, 'm3', 'b2') === 'hold', 'unticked, it’s on hold as it was');
  await p.waitForFunction(() => window.__notesmith.current.items.some((x) => x.text === 'Call the inspector')); ok(true, 'and what was being written stays');

  // to its meeting and back
  await p.click('.my-i:has-text("Shared one") .my-t'); await p.waitForFunction(() => window.__notesmith.current.id === 'm3');
  await p.waitForSelector('.ai-row.ai-flash'); const box = await p.locator('.ai-row[data-ai="b1"]').boundingBox();
  ok(box && box.y > 0 && box.y < 900, 'tap one: its meeting opens at it', box);
  const own = p.locator('.ai-row[data-ai="b1"] .ai-owner-in');
  await own.fill('Kim Park'); await p.keyboard.press('Escape');
  await p.locator('.ai-row[data-ai="b4"] .ai-owner-in').click(); await p.waitForSelector('.rp-pop');
  ok(await p.locator('.rp-pop .rp-chip:has-text("Jane Doe")').count() === 1, 'you can pick yourself, at the meeting or not');
  await p.click('.rp-pop .rp-chip:has-text("Jane Doe")'); await p.click('.rp-done');
  await p.goBack(); await p.waitForSelector('.my-i');
  r = (await rows(p)).map((x) => x.t); ok(!r.includes('Shared one') && r.includes('Another Jane'), 'given to someone else, it goes; given to you, it comes', r);

  // the next meeting: the next actions are items now
  await p.evaluate(() => { location.hash = '#/n/m3'; }); await p.waitForFunction(() => window.__notesmith.current.id === 'm3');
  await p.click('#note-menu'); await p.click('.menu [data-v="next-meeting"]'); await p.waitForFunction(() => window.__notesmith.current.meeting && window.__notesmith.current.meeting.number === 4);
  await p.click('#new-day'); await p.waitForSelector('.my-i'); r = await rows(p);
  ok(r.filter((x) => x.t === 'Follow up on the review').length === 1 && r.find((x) => x.t === 'Follow up on the review').m[0].endsWith('#4'), 'at the next meeting: each item once, as it stands there', r.map((x) => x.t + ' ' + x.m[0]));
  ok(r.some((x) => x.t === 'Send the comparison' && x.box && x.m[0].startsWith('1.01.01 ')) && r.some((x) => x.t === 'Check the cut sheets' && x.box && x.m[0].startsWith('1.02.01 ')), 'and the next actions are items to tick', r);

  // folded, as it was left; another day hasn't it
  await p.click('.jn-mine summary'); await p.click('.jn-prev'); await p.waitForSelector('.jn-go-today'); ok(!(await p.$('.jn-mine')), 'only on today’s page');
  await p.click('.jn-go-today'); await p.waitForSelector('.jn-mine details'); ok(!(await p.getAttribute('.jn-mine details', 'open') !== null), 'folded, it stays folded'); await p.click('.jn-mine summary');

  // in the backup
  await p.click('#app-menu'); ok((await p.textContent('.menu [data-v="owner"]')).includes('Notebook owner: Jane Doe'), 'the name is in the ⋯ menu');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.menu [data-v="backup"]')]);
  const file = await dl.path(), data = JSON.parse(fs.readFileSync(file, 'utf8')); ok(J(data.owner) === J({ name: 'Jane Doe', also: 'J Doe' }), 'and in a backup', data.owner);
  const c2 = await browser.newContext({ viewport: { width: 1300, height: 900 }, serviceWorkers: 'block' }), q = await c2.newPage(); q.setDefaultTimeout(8000);
  await q.goto(URL_); await q.waitForSelector('.jn-day'); await q.setInputFiles('#restore-input', { name: 'b.json', mimeType: 'application/json', buffer: fs.readFileSync(file) });
  await q.waitForFunction(() => document.querySelector('#owner-name').textContent === 'Jane Doe' && document.querySelectorAll('.my-i').length > 4); ok(true, 'restored on another device, it’s all there');

  // a name nothing is under; none at all
  await p.click('#owner-name'); await p.fill('#own-name', 'Nobody'); await p.fill('#own-also', ''); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.my-none');
  ok((await p.textContent('.my-none')).startsWith('No open action items for Nobody'), 'a name with nothing says so');
  await p.click('.my-none button'); await p.fill('#own-name', ''); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.my-ask'); await p.click('.my-later');
  ok(!(await p.innerHTML('.jn-mine')).trim() && await p.isHidden('#owner-name'), 'and it can be left out');
  ok(!errs.length, 'no errors', errs);
}
async function phone(browser) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' }), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack));
  await p.goto(URL_); await p.waitForSelector('#new-day'); await seed(p); await p.reload(); await p.tap('#new-day'); await p.waitForSelector('.my-ask');
  await p.tap('.my-ask [data-me="Jane Doe"]'); await p.waitForSelector('.my-i'); await every(p);
  ok(await p.evaluate(() => { const s = document.querySelector('#note-scroll'); return s.scrollWidth <= s.clientWidth + 1 && [...document.querySelectorAll('.my-i')].every((e) => e.getBoundingClientRect().right <= innerWidth); }), 'iPhone: it fits');
  if (OUT) { await p.locator('.jn-mine').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '/phone-mine.png' }); }
  await p.tap('.my-i >> nth=1 >> .my-t'); await p.waitForFunction(() => window.__notesmith.current.id === 'x1'); await p.waitForSelector('.ai-row.ai-flash');
  ok(!errs.length, 'and opens its meeting', errs);
}
(async () => {
  const browser = await chromium.launch();
  await Promise.all([computer(browser), phone(browser)]);
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('  ✗ stopped: ' + e.stack); process.exit(1); });
