// The list of documents: in detail (a line each, the meetings of a series together) and as cards.
// Run: node tests/list.test.js  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', J = JSON.stringify, YEAR = new Date().getFullYear();
/** These look at the list with every document in it (Sort › Projects’ documents here too). tests/project.test.js has a project's documents on its page only. */
const launch = async (o) => { const b = await chromium.launch(o), make = b.newContext.bind(b); b.newContext = async (x) => { const c = await make(x); await c.addInitScript(() => { try { if (localStorage.getItem('projDocs') === null) localStorage.setItem('projDocs', 'list'); } catch { /* about:blank */ } }); return c; }; return b; };
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x))); if (!c) failed++; };
const W = '45 Malta - Weekly Team Check-In';

const seed = (p, extra = 0) => p.evaluate(async ([W, YEAR, extra]) => {
  const at = (md, y = YEAR) => new Date(`${y}-${md}T12:00:00`).toISOString();
  const A = (k, id) => Array.from({ length: k }, (_, i) => ({ id: id + i, seq: i + 1, text: 'Item ' + i, owner: '', status: 'open', done: false, note: '', created: '2026-12-09', nextAct: '', nextDue: '', nextOwner: '', files: [], due: '' }));
  const mk = (id, type, title, project, created, m, o = {}) => ({ id, title, type, project, created, updated: o.updated || created, blocks: [{ id: id + 'b', type: 'text', text: o.text || 'Some words' }],
    ...(m ? { meeting: { series: '', number: 0, when: '', attendees: [{ name: 'Kim Park' }, { name: 'Jane Doe' }], actions: [], dropped: [], location: '', purpose: '', next: '', actionsAt: '', ...m } } : {}), ...(o.agendaOf ? { agendaOf: o.agendaOf } : {}), ...(o.folder ? { folder: o.folder } : {}) });
  const notes = [mk('m3', 'meeting', W + ' #3', '45 Malta', at('01-30'), { series: W, number: 3, when: at('01-30'), actions: A(22, 'c') }), mk('m3a', 'agenda', W + ' #3', '45 Malta', at('01-30'), { series: W, number: 3, when: at('01-30'), actions: A(22, 'c') }, { agendaOf: 'm3' }),
    mk('m2', 'meeting', W + ' #2', '45 Malta', at('01-15'), { series: W, number: 2, when: at('01-23'), actions: A(1, 'b') }, { updated: at('02-02') }), mk('m1', 'meeting', W + ' #1 - Kickoff', '45 Malta', at('01-09'), { series: W, number: 1, when: at('01-09') }),
    mk('s1', 'site', '45 Malta - Electrical room walk', '45 Malta', at('01-28')), mk('g1', 'meeting', 'Descope <plumbing>', 'Grant', at('01-21'), { actions: A(3, 'g') }), mk('n1', 'scratch', '', '', at('01-18'), null, { text: 'Call the hoist company' }),
    mk('o1', 'note', '45 Maltan notes', '45 Malta', at('11-02', YEAR - 2)), mk('f1', 'note', 'Filed one', '', at('01-01'), null, { folder: 'Jobs' })];
  for (let k = 0; k < extra; k++) notes.push(mk('x' + k, 'meeting', `Series ${k % 20} #${1 + Math.floor(k / 20)}`, 'P' + (k % 20), at('01-05'), { series: 'Series ' + (k % 20), number: 1 + Math.floor(k / 20), when: at('01-05'), actions: A(5, 'x' + k) }));
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite');
  for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((r) => { tx.oncomplete = r; }); db.close();
}, [W, YEAR, extra]);
/** The list as it reads: '=' the series, then each line: its number, visible words, type, open, date. */
const lines = (p) => p.evaluate(() => {
  const seen = (e) => { if (!e) return ''; const c = e.cloneNode(true); for (const x of c.querySelectorAll('.vh')) x.remove(); return c.textContent.replace(/\s+/g, ' ').trim(); };
  return [...document.querySelectorAll('#note-list > li')].map((li) => {
    if (li.matches('.group-head')) return '## ' + li.textContent;
    if (li.matches('.nd-series')) return '= ' + seen(li.querySelector('.nd-sname')) + ' (' + seen(li.querySelector('.nd-count')) + ')';
    if (li.matches('.nd-li')) return (li.matches('.nd-kept') ? '-> ' : '') + [seen(li.querySelector('.nd-no')), seen(li.querySelector('b')), seen(li.querySelector('.type-pill')), seen(li.querySelector('.ni-kept')), seen(li.querySelector('.ni-project')), seen(li.querySelector('.ni-folder')), seen(li.querySelector('.nd-open')), seen(li.querySelector('.nd-date'))].filter(Boolean).join(' | ');
    return li.matches('.nd-head, .pl, .find-row') ? '' : '? ' + li.className;
  }).filter(Boolean);
});
async function start(browser, o, extra = 0) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...o }), p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack));
  await p.goto(URL_); await p.waitForSelector('#new-day'); await seed(p, extra); await p.goto('about:blank'); await p.goto(URL_); await p.waitForSelector('.nd');
  return { p, errs };
}
async function computer(browser) {
  const { p, errs } = await start(browser, { viewport: { width: 1200, height: 900 } });
  const SERIES = [`= ${W} (3 meetings)`, '#3 | Minutes | 22 | Jan 30', '-> Agenda | as it was', '#2 | Minutes | 1 | Jan 23', '#1 | Kickoff | Minutes | Jan 9'];
  const REST = ['Electrical room walk | Site visit | 45 Malta | Jan 28', 'Descope <plumbing> | Minutes | Grant | 3 | Jan 21', 'Call the hoist company | Scratch pad | Jan 18', `45 Maltan notes | Note | 45 Malta | 11/2/${String(YEAR - 2).slice(2)}`];
  let l = await lines(p);
  ok(J(l) === J(['? folder-row', ...SERIES, ...REST]), 'a line each: a series once by name, its meetings by number, the kept agenda under its minutes; no name says its project twice', l);
  const h = await p.$$eval('.nd', (e) => e.map((x) => x.getBoundingClientRect().height)); ok(Math.max(...h) <= 48, 'and they’re compact', h);
  ok(await p.$eval('.nd[data-id="m3"] b', (b) => b.textContent) === W + ' #3' && (await p.getAttribute('.nd[data-id="m3"]', 'title')).includes('2 attendees · 22 open action items'), 'the whole title is there to hear, and the details to point at');

  await p.click('.nd[data-id="m2"]'); await p.waitForFunction(() => window.__notesmith.current.id === 'm2'); ok(await p.locator('.nd.current[data-id="m2"]').count() === 1, 'click one: it opens, and it’s the one lit');
  await p.click('.nd-kept .nd'); await p.waitForFunction(() => window.__notesmith.current.id === 'm3a'); ok(true, 'the kept agenda too');
  await p.click('.nd-fold'); l = await lines(p); ok(J(l.slice(1, 5)) === J([SERIES[0], SERIES[1], SERIES[2], REST[0]]), 'fold the series: only what’s open stays', l);
  await p.click('.nd[data-id="s1"]'); await p.waitForFunction(() => window.__notesmith.current.id === 's1'); await p.waitForFunction(() => document.querySelectorAll('.nd-in').length === 0); await p.reload(); await p.waitForSelector('.nd');
  ok(await p.locator('.nd-in').count() === 0 && await p.getAttribute('.nd-fold', 'aria-expanded') === 'false', 'it stays folded, next time too'); await p.click('.nd-fold');

  await p.click('.nd-head .nd-date'); l = await lines(p); ok(l[1].startsWith('45 Maltan') && J(l.slice(2, 7)) === J([SERIES[0], SERIES[4], SERIES[3], SERIES[1], SERIES[2]]) && await p.textContent('#sort-label') === 'Oldest first', 'Date again: the oldest first, in the series too', l);
  await p.click('.nd-head .nd-h-name'); l = await lines(p); ok(l[1].startsWith('45 Maltan') || l[1].startsWith('Electrical'), 'Name: by title', l);
  const sort = async (v) => { await p.click('#sort-btn'); await p.click(`.menu [data-v="${v}"]`); };
  await sort('sort:edited'); l = await lines(p); ok(l[2] === '#2 | Minutes | 1 | Feb 2' && (await p.textContent('.nd-head .nd-date')).startsWith('Edited'), 'by last edited: the day it was edited', l);
  await sort('sort:type'); l = await lines(p); ok(l.includes('## Meeting agenda') && !l.some((x) => x.startsWith('=')) && l.some((x) => x === `${W} #3 | Agenda | as it was | 45 Malta | Jan 30` || x === 'Weekly Team Check-In #3 | Agenda | as it was | 45 Malta | Jan 30'), 'by type: each under its own', l);
  await sort('sort:project'); l = await lines(p); ok(J(l.slice(1, 7)) === J(['## 45 Malta', ...SERIES]) && l[7] === 'Electrical room walk | Site visit | Jan 28', 'by project: said once, over them', l);
  await sort('sort:created');
  await p.fill('#search', 'check-in'); l = await lines(p); ok(l.length === 4 && l.every((x) => x.startsWith('Weekly Team Check-In #')), 'found by search: each by itself', l); ok(await p.$eval('#note-list > li', (x) => x.matches('.find-row') && /check-in/.test(x.textContent)), 'with a way to the lines themselves, first');
  await p.fill('#search', 'filed'); l = await lines(p); ok(J(l) === J(['Filed one | Note | 📁 Jobs | Jan 1']), 'with its folder', l); await p.fill('#search', '');
  await p.setViewportSize({ width: 1400, height: 1300 });      // (both in sight)
  await p.locator('.nd[data-id="n1"]').dragTo(p.locator('.folder-item[data-folder="Jobs"]')); await p.waitForFunction(() => window.__notesmith.notes.find((n) => n.id === 'n1').folder === 'Jobs'); ok(true, 'drag a line onto a folder');
  await p.click('.nd[data-id="g1"]'); await p.waitForFunction(() => window.__notesmith.current.id === 'g1' && document.querySelector('#note-title').value.startsWith('Descope')); await p.fill('#note-title', 'New name'); await p.waitForFunction(() => document.querySelector('.nd[data-id="g1"] b').textContent === 'New name'); ok(true, 'a new title shows in the list');

  await sort('view:cards'); ok(await p.locator('.nd, .nd-head, .nd-series').count() === 0 && await p.locator('.note-item .ni-snip').count() === 7, 'or as cards, as before'); await p.reload(); await p.waitForSelector('.note-item'); ok(await p.locator('.nd').count() === 0, 'as it was left');
  await sort('view:details'); ok(await p.locator('.nd-series').count() === 1, 'and back');
  ok(!errs.length, 'no errors', errs);
}
async function phone(browser) {
  const { p, errs } = await start(browser, { ...devices['iPhone 13'] });
  const h = await p.$$eval('.nd, .nd-fold', (e) => e.map((x) => x.getBoundingClientRect().height)); ok(Math.min(...h) >= 44 && await p.evaluate(() => document.querySelector('#note-list').scrollWidth <= innerWidth), 'iPhone: lines big enough to tap, and it fits', h);
  await p.tap('.nd[data-id="m2"]'); await p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'm2'); ok(!errs.length, 'tap one: it opens', errs);
}
async function many(browser) {
  const { p, errs } = await start(browser, { viewport: { width: 1200, height: 900 } }, 600);
  const ms = await p.evaluate(() => { const s = document.querySelector('#search'), t = []; for (let k = 0; k < 7; k++) { const a = performance.now(); s.dispatchEvent(new Event('input')); t.push(performance.now() - a); } return t.sort((x, y) => x - y)[3]; });
  ok(await p.locator('.nd-series').count() === 21 && ms < 150 && !errs.length, `600 more meetings: drawn in ${Math.round(ms)} ms`, [ms, errs]);
}
(async () => {
  const browser = await launch();
  await Promise.all([computer(browser), phone(browser), many(browser)]);
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('  ✗ stopped: ' + e.stack); process.exit(1); });
