// Searching: the very lines, in a project or everywhere.
// Run: node tests/find.test.js [project|open|all|touch]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };
const seed = (p, many) => p.evaluate(async (many) => {
  const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); }, iso = (k, t = '10:00') => new Date(`${day(k)}T${t}`).toISOString();
  const A = (o) => ({ status: 'open', done: false, due: '', created: day(-21), note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], ...o }), P = (...l) => l.map(([name, company]) => ({ name, company }));
  const ppl = P(['Dana Cole', 'Cole Architects'], ['Maria Lopez', 'Apex Mechanical'], ['Sam Hill', 'Builder']), T = (id, head, text, topic) => ({ id, type: 'text', head, text, ...(topic ? { topic } : {}) });
  const M = (id, no, k, blocks, actions, title) => ({ id, type: 'meeting', title: title || `Team check-in #${no}`, project: 'Maple St', created: iso(k), updated: iso(k), blocks, meeting: { series: title ? '' : 'Team check-in', number: no, when: iso(k), next: '', location: 'Trailer', purpose: '', attendees: ppl, actions } });
  const bo = { id: 'x1', seq: 1, text: 'Get the boiler submittal', owner: 'Maria Lopez', due: day(-3) };
  const notes = [
    M('m1', 1, -21, [T('a1', 'Schedule', '• Boiler room slab pours Friday\n• Steel is two weeks out', 't1'), T('a2', 'Mechanical', '• Dual fuel or gas only: owner to decide', 't2')], [A(bo)]),
    M('m2', 2, -14, [T('b0', 'Safety', Array.from({ length: 40 }, (_, i) => `• Toolbox talk ${i + 1}`).join('\n'), 't0'), T('b1', 'Schedule', '• Steel arrives the 20th', 't1'), T('b2', 'Mechanical', '• Owner wants a price for gas only\n\t◦ Flue size changes with the boiler', 't2')], [A({ ...bo, carried: true, from: 1, note: 'Waiting on the factory' }), A({ id: 'x2', seq: 1, text: 'Price the smaller flue', owner: 'Dana Cole', due: day(4) })]),
    { ...M('m2c', 2, -14, [T('zz', 'Mechanical', 'Boiler, as the agenda had it')], []), type: 'agenda', agendaOf: 'm2' },
    M('m3', 3, -7, [T('c1', 'Schedule', '• Slab is done', 't1'), T('c2', 'Mechanical', '• Gas only', 't2')], [A({ ...bo, carried: true, from: 1, status: 'closed', done: true }), A({ id: 'x2', seq: 1, text: 'Price the smaller flue', owner: 'Dana Cole', due: day(4), carried: true, from: 2 })]),
    { id: 's1', type: 'site', title: 'Site visit, cellar', project: 'Maple St', created: iso(-5), updated: iso(-5), blocks: [T('f1', 'Work in place', 'Housekeeping pads are poured'), { id: 'f2', type: 'photo', media: 'zz', desc: 'Boiler pad, north side', w: 4, h: 3 }, { id: 'f3', type: 'file', name: 'Boiler cut sheet.pdf', media: 'zy', size: 10 }] },
    { id: 'r1', type: 'submittal', title: 'Boilers', project: 'Maple St', created: iso(-6), updated: iso(-6), blocks: [], rec: { no: '12', ref: '23 52 00', moves: [{ id: 'k', who: 'Dana Cole', at: day(-6) }] } },
    { id: 'j1', type: 'journal', day: day(-2), created: iso(-2), updated: iso(-2), blocks: [], items: [{ id: 'l1', text: 'Call with Apex [[Maple St]]', indent: 0 }, { id: 'l2', text: 'Boiler ships in **six** weeks', indent: 1 }, { id: 'l3', text: 'TODO Ask about the boiler warranty [[Maple St]]', indent: 0 }, { id: 'l4', text: 'Boiler at Pier 9 is leaking', indent: 0 }] },
    { id: 'pg', type: 'page', title: 'Boiler', created: iso(-30), updated: iso(-30), blocks: [], items: [{ id: 'q1', text: 'What to check', indent: 0 }, { id: 'q2', text: 'Flue, gas pressure, pad size', indent: 1 }] },
    { id: 'o1', type: 'note', title: 'Pier 9 punch list', project: 'Pier 9', created: iso(-4), updated: iso(-4), blocks: [T('g1', '', 'Boiler leaks at the <relief> valve & drain')] },
    ...Array.from({ length: many }, (_, i) => M('w' + i, 0, -40 - i, [T('v' + i, 'Progress', Array.from({ length: 30 }, (_, k) => `• Line ${k} about the formwork and the crane on level ${i}`).join('\n'))], Array.from({ length: 12 }, (_, k) => A({ id: `y${i}-${k}`, seq: k + 1, text: `Item ${k} for the crane`, owner: 'Dana Cole' })), `Old meeting ${i}`)),
  ];
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res) => { tx.oncomplete = res; }); db.close();
}, many);
async function start(browser, o, at, many = 0) {
  const c = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/New_York', ...o });
  await c.addInitScript(() => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false' })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* the blank page */ } });
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack || e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p, many); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 5);
  return { c, p, errs };
}
const texts = (p, s) => p.$$eval(`.qs .qs-list ${s}`, (l) => l.map((x) => x.querySelector('.qs-t').textContent.replace(/\s+/g, ' ')));
const labels = (p, s) => p.$$eval(`.qs .qs-list ${s}`, (l) => l.map((x) => (x.querySelector('.qs-w') || { textContent: '' }).textContent));
const find = async (p, q) => { await p.fill('.qs-in', q); };
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/find-${n}.png` }); };
/** Is the lit-up line on the screen, and over the words? */
const lit = async (p, words) => { await p.waitForSelector('.at-flash'); return p.evaluate((words) => { const f = document.querySelector('.at-flash').getBoundingClientRect(), s = document.querySelector('#note-scroll').getBoundingClientRect(), ta = document.querySelector('.at-flash').parentElement.querySelector('.tb-ta'); return { seen: f.top >= s.top && f.bottom <= s.bottom, h: Math.round(f.height), has: !words || !ta || ta.value.includes(words) }; }, words); };

const parts = {
  async project(browser) {
    console.log('In a project');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 860 } }, '#/p/Maple%20St');
    await p.click('[data-do="find"]'); ok((await texts(p, '.qs-doc')).length === 5 && !(await p.isVisible('.qs-ks')) && /The latest/.test(await p.textContent('.qs-say')), 'nothing typed: its latest documents', await texts(p, '.qs-doc'));
    await find(p, 'boiler'); const docs = await texts(p, '.qs-doc'), lines = await texts(p, '.qs-line'); await shot(p, 'project');
    ok(docs.length === 6 && /^\w+day, /.test(docs[0]) && J(docs.slice(1)) === J(['Site visit, cellar', 'Sub 12 · Boilers', 'Team check-in #3', 'Team check-in #2', 'Team check-in #1']), 'every document that says it, the latest first', docs);
    ok(J(lines) === J(['Boiler ships in six weeks', '☐ Ask about the boiler warranty', 'Boiler pad, north side', 'Boiler cut sheet.pdf', '1.01 Get the boiler submittal', 'Flue size changes with the boiler', 'Boiler room slab pours Friday']), 'the very lines: notes, journal, photos, files and action items', lines);
    ok(!lines.some((t) => /Pier 9|as the agenda had it/.test(t)), 'nothing from another project, nor twice from the agenda kept');
    ok(lines.filter((t) => /submittal/.test(t)).length === 1 && (await labels(p, '.qs-line')).includes('Maria Lopez · Closed'), 'an item carried from meeting to meeting: once, as it stands now');
    ok(await p.$$eval('.qs-line mark', (l) => l.every((x) => /^boiler$/i.test(x.textContent)) && l.length === 7) && (await labels(p, '.qs-line')).includes('Mechanical'), 'the word is marked, and its topic shown'); ok(/^7 lines in 6 documents/.test(await p.textContent('.qs-say')), 'how many', await p.textContent('.qs-say'));
    await p.click('.qs-k[data-kind="item"]'); ok(J(await texts(p, '.qs-line')) === J(['1.01 Get the boiler submittal']) && (await texts(p, '.qs-doc')).length === 1, 'only action items');
    await p.click('.qs-k[data-kind="meet"]'); ok((await texts(p, '.qs-doc')).every((t) => /check-in/.test(t)) && (await texts(p, '.qs-line')).length === 3, 'only meetings'); await p.click('.qs-k[data-kind="file"]'); ok((await texts(p, '.qs-line')).length === 2, 'only photos and files'); await p.click('.qs-k[data-kind="log"]'); ok(J(await texts(p, '.qs-doc')) === J(['Sub 12 · Boilers']), 'only the logs'); await p.click('.qs-k[data-kind=""]');
    await find(p, 'mechanical boiler'); ok((await texts(p, '.qs-line'))[0] === 'Flue size changes with the boiler' && /#2$/.test((await texts(p, '.qs-doc'))[0]) && await p.isVisible('.qs-sep') && !(await texts(p, '.qs-line')).some((t) => /Sam Hill/.test(t)), 'a word of its topic counts, and comes before words that are only in the same meeting', await texts(p, '.qs-i'));
    await find(p, 'gas boiler'); ok((await texts(p, '.qs-doc')).some((t) => /#2/.test(t)) && (await texts(p, '.qs-line')).includes('Owner wants a price for gas only'), 'two words on different lines: the document, with both', await texts(p, '.qs-i'));
    await find(p, '"gas only"'); ok((await texts(p, '.qs-line')).length === 3, 'words in quotes are found together', await texts(p, '.qs-line'));
    await find(p, 'maria boiler'); ok((await texts(p, '.qs-line')).includes('1.01 Get the boiler submittal'), 'who has it counts'); await find(p, 'factory'); ok(J(await texts(p, '.qs-line')) === J(['Waiting on the factory']) && /Note on 1\.01/.test((await labels(p, '.qs-line'))[0]), 'an item’s notes');
    await find(p, 'maria'); ok((await texts(p, '.qs-line')).length >= 1 && !(await texts(p, '.qs-line')).some((t) => /Who came/.test(t)), 'a name');
    await find(p, 'leaking'); ok(/Nothing in Maple St has “leaking”/.test(await p.textContent('.qs-none')), 'nothing there: it says so'); await p.click('.qs-all'); await p.waitForSelector('.qs-line'); ok((await p.inputValue('.qs-in')) === 'leaking' && /Pier 9 is leaking/.test((await texts(p, '.qs-line'))[0]), 'a tap looks everywhere instead');
    await p.keyboard.press('Escape'); await p.waitForSelector('.qs', { state: 'detached' }); ok(true, 'Esc closes it'); ok(errs.length === 0, 'no errors', errs); await c.close();
  },
  async open(browser) {
    console.log('Opening what’s found');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 860 } }, '#/p/Maple%20St'), to = async (q, line) => { if (!(await p.$('.qs'))) { await p.goto(URL_ + '#/p/Maple%20St'); await p.click('[data-do="find"]'); } await find(p, q); await p.click(`.qs-line:has-text("${line}")`); };
    await to('boiler', 'Flue size'); let l = await lit(p, 'Flue size'); ok(/#\/n\/m2$/.test(p.url()) && l.seen && l.has && l.h > 15 && l.h < 60, 'a line of the minutes, far down: on the screen, lit up', l); await shot(p, 'at');
    await p.goBack(); await p.waitForSelector('[data-do="find"]:visible'); await p.click('[data-do="find"]'); ok((await p.inputValue('.qs-in')) === 'boiler' && (await texts(p, '.qs-line')).length === 7, 'back in the project, the search is as it was left');
    await to('boiler', 'submittal'); await p.waitForSelector('[data-ai="x1"]:visible'); ok(/#\/n\/m3$/.test(p.url()), 'an action item, in its latest meeting');
    await to('boiler', 'ships in'); await p.waitForSelector('.jn-item[data-id="l2"].jn-flash'); ok(true, 'a line of the journal'); await to('boiler', 'north side'); l = await lit(p); ok(/#\/n\/s1$/.test(p.url()) && l.seen, 'a photo', l);
    await p.goto(URL_ + '#/p/Maple%20St'); await p.click('[data-do="find"]'); await find(p, 'boiler'); await p.click('.qs-doc:has-text("Sub 12")'); await p.waitForSelector('dialog[open]:not(.qs)'); ok(/Boilers/.test(await p.evaluate(() => [...document.querySelectorAll('dialog[open] input')].map((i) => i.value).join('|') + document.querySelector('dialog[open]').textContent)), 'a submittal');
    ok(errs.length === 0, 'no errors', errs); await c.close();
  },
  async all(browser) {
    console.log('Everywhere, with a big notebook');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 860 } }, '#/p/Pier%209', 300);
    await p.keyboard.press('Control+k'); await p.waitForSelector('.qs-in'); await find(p, 'boiler'); const docs = await texts(p, '.qs-doc'); ok(docs[0] === 'Boiler' && docs.length === 8 && docs.includes('Pier 9 punch list'), 'the page with exactly that name first, then all the rest', docs);
    ok((await texts(p, '.qs-line')).includes('Boiler leaks at the <relief> valve & drain') && /Site visit notes · Maple St · [\d/]+\|/.test((await labels(p, '.qs-doc')).join('|')), 'text is shown as typed, and its project said', await labels(p, '.qs-doc'));
    const ms = await p.evaluate(() => { const i = document.querySelector('.qs-in'), t = []; for (const q of ['c', 'cr', 'cran', 'crane', 'crane level 7']) { i.value = q; const a = performance.now(); i.dispatchEvent(new Event('input')); t.push(Math.round(performance.now() - a)); } return t; }); ok(Math.max(...ms.slice(1)) < 400, '300 more meetings: it keeps up with typing', ms);
    await find(p, 'crane'); ok((await texts(p, '.qs-doc')).length === 40 && /more documents/.test(await p.textContent('.qs-more:not(:has(~ .qs-more))')), 'forty at a time'); await p.click('.qs-more:not(:has(~ .qs-more))'); ok((await texts(p, '.qs-doc')).length === 80, 'then more');
    const was = (await texts(p, '.qs-line')).length; await p.click('.qs-more >> nth=0'); ok((await texts(p, '.qs-line')).length > was + 20, 'all of one document’s lines');
    await find(p, 'boiler'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); ok((await p.textContent('.qs-on .qs-t')) !== 'Boiler' && await p.$$eval('.qs-on', (l) => l.length) === 1, 'the arrows choose'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await p.waitForSelector('.jn-title'); ok(/#\/n\/pg$/.test(p.url()), 'Enter opens');
    await p.fill('#search', 'relief'); await p.click('[data-find-lines]'); await p.waitForSelector('.qs .qs-line'); ok((await p.inputValue('.qs-in')) === 'relief' && (await texts(p, '.qs-line')).length === 1, 'from the list’s own search, to the lines'); await p.keyboard.press('Escape'); await p.focus('#search'); await p.keyboard.press('Enter'); ok(await p.isVisible('.qs .qs-line'), 'Enter there does too');
    ok(errs.length === 0, 'no errors', errs); await c.close();
  },
  async touch(browser) {
    console.log('On an iPad and a phone');
    for (const [name, o] of [['iPad', devices['iPad Pro 11 landscape']], ['phone', devices['iPhone 13']]]) {
      const { c, p, errs } = await start(browser, o, '#/p/Maple%20St'), full = p.viewportSize(); await p.tap('[data-do="find"]'); await p.setViewportSize({ width: full.width, height: name === 'iPad' ? 300 : 340 }); await find(p, 'boiler'); await p.waitForTimeout(100); await shot(p, name);
      const r = await p.evaluate(() => { const b = document.querySelector('.qs-box').getBoundingClientRect(), l = document.querySelector('.qs-list').getBoundingClientRect(), w = document.documentElement; return { in: b.top >= 0 && b.bottom <= innerHeight && b.right <= innerWidth, room: Math.round(l.height), side: w.scrollWidth <= innerWidth, lines: [...document.querySelectorAll('.qs-line')].filter((x) => x.getBoundingClientRect().bottom <= l.bottom).length }; });
      ok(r.in && r.room > 120 && r.side && r.lines >= 1, `${name}: with the keyboard up, all of it is above the keyboard`, r);
      await p.keyboard.press('Enter'); ok(await p.isVisible('.qs-line') && await p.evaluate(() => !document.activeElement.matches('.qs-in')), 'Search puts the keyboard away, and the results stay'); await p.setViewportSize(full); await p.tap('.qs-line:has-text("Flue size")'); const l = await lit(p, 'Flue size'); ok(l.seen, 'a tap opens it at the line', l);
      ok(errs.length === 0, 'no errors', errs); await c.close();
    }
  },
};
(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2).filter((a) => parts[a]);
  for (const k of want.length ? want : Object.keys(parts)) { try { await parts[k](browser); } catch (e) { ok(false, `${k} stopped`, e.stack || String(e)); } }
  await browser.close(); console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
})();
