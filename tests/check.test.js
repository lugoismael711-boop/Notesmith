// Checklists you reuse: run one on a project, ✓ or ✕ each line, and what didn't pass becomes an action item or a to-do.
// Run: node tests/check.test.js [run] [fail] [lists] [out] [touch]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 1100))); if (!c) failed++; };
const PC = { viewport: { width: 1300, height: 900 } };
const seed = (p) => p.evaluate(async () => {
  const d = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, at = (k) => new Date(Date.now() + k * 864e5).toISOString();
  const notes = [
    { id: 'm1', type: 'meeting', title: 'OAC Meeting #14', project: 'Maple St', created: at(-7), updated: at(-7), blocks: [{ id: 'b', type: 'text', text: '' }], meeting: { series: 'OAC Meeting', number: 14, when: d(-7) + 'T10:00', next: d(3) + 'T10:00', attendees: [{ name: 'Sam Hill', company: 'L&W' }, { name: 'Tom Reed', company: 'Reed Steel' }], actions: [{ id: 'a1', text: 'Door schedule', owner: 'Tom Reed', due: d(2), status: 'open', seq: 1, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], created: d(-7) }] } },
    { id: 'n1', type: 'note', title: 'Roof notes', project: 'Maple St', created: at(-3), updated: at(-3), blocks: [{ id: 'b', type: 'text', text: 'Drains' }] },
    { id: 'n2', type: 'note', title: 'Loose note', project: '', created: at(-3), updated: at(-3), blocks: [{ id: 'b', type: 'text', text: 'Hello' }] },
  ];
  const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); await new Promise((r) => { tx.oncomplete = r; });
});
async function start(browser, o, at = '#/p/Maple%20St', set = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...(o.isMobile ? {} : { permissions: ['clipboard-read', 'clipboard-write'] }), ...o });
  await c.addInitScript((s) => { try { for (const [k, v] of Object.entries(s)) if (v !== null && localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, { ownerName: 'Sam Hill', backupRemind: 'off', projects: J(['Maple St', 'Pier 9']), ...set });
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => /localStorage/.test(e.message) || errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 2); await p.waitForTimeout(250);
  return { c, p, errs };
}
const LINE = (t) => `#note-record li:has(.ck-t > span:text-is("${t}"))`, mark = (p, t, st) => p.click(`${LINE(t)} .ck-b.${st}`), top = (p) => p.textContent('.ck-top'), closed = (p) => p.waitForSelector('dialog[open]', { state: 'detached' }).then(() => p.waitForTimeout(250)), notes = (p, f) => p.evaluate((f) => window.__notesmith.notes.filter((n) => n.type === f), f);
const run = async (p, name, what = '', tap = 'click') => { await p[tap]('[data-do="check-run"]'); await p.waitForSelector('.ck-pick'); await p[tap](`.ck-l:has(b:text-is("${name}")) label`); if (what) await p.fill('#cr-what', what); await p[tap]('dialog button[value="ok"]'); await p.waitForSelector('#note-record.is-check .ck-i'); };

const parts = {
  async run(browser) {
    const { c, p, errs } = await start(browser, PC);
    ok(/write it once, run it here/.test(await p.textContent('[data-card="checks"]')), 'on a project’s page'); await p.click('[data-do="check-run"]'); await p.waitForSelector('.ck-pick');
    ok(J(await p.$$eval('.ck-l b', (l) => l.map((x) => x.textContent))) === J(['Concrete pour', 'Pre-installation meeting', 'Safety walk']) && (await p.inputValue('#cr-project')) === 'Maple St', 'three lists to start with, and the project is filled in');
    if (OUT) await p.screenshot({ path: `${OUT}/check-pick.png` });
    await p.click('.ck-l:has(b:text-is("Concrete pour")) label'); await p.fill('#cr-what', '3rd floor slab'); await p.click('dialog button[value="ok"]'); await p.waitForSelector('.is-check .ck-i');
    ok((await p.inputValue('#note-title')) === 'Concrete pour, 3rd floor slab' && /^0 of 11 checked/.test(await top(p)) && J(await p.$$eval('.ck-h span', (l) => l.map((x) => x.textContent))) === J(['Before', 'During', 'After']), 'a document of its own, with its headings', await top(p));
    await mark(p, 'Pour card signed', 'ok'); await mark(p, 'Rebar inspected, photos taken', 'ok'); await p.click(`${LINE('Weather checked, covers on site')} .ck-m`); await p.click('.menu button:has-text("Doesn’t apply")'); ok(/^3 of 11 checked/.test(await top(p)), '✓, and what doesn’t apply, count', await top(p));
    await mark(p, 'Pour card signed', 'ok'); ok(/^2 of 11/.test(await top(p)), 'a second tap takes it back'); await p.keyboard.press('Control+z'); ok(/^3 of 11/.test(await top(p)), 'Ctrl Z too', await top(p));
    await p.click(`${LINE('Cylinders made')} .ck-m`); await p.click('.menu button:has-text("Add a note")'); await p.fill('dialog textarea', 'Set of 6, for <7 and 28 days>'); await p.keyboard.press('Enter'); await closed(p); ok(/Set of 6, for <7 and 28 days>/.test(await p.textContent(LINE('Cylinders made'))), 'a note on a line');
    await p.click('[data-ck="add"]'); await p.fill('dialog [name="t"]', 'Traffic plan posted'); await p.check('dialog [name="keep"]'); await p.click('dialog button[value="ok"]'); await closed(p); ok(/of 12 checked/.test(await top(p)), 'a line is added');
    await p.click('#blocks .tb-ta, #blocks textarea'); await p.keyboard.type('Started at 7:10'); await p.waitForTimeout(600); await p.reload(); await p.waitForSelector('.is-check .ck-i'); ok(/^3 of 12/.test(await top(p)) && /Set of 6/.test(await p.textContent('#note-record')) && (await p.evaluate(() => window.__notesmith.notes.find((n) => n.type === 'checklist').blocks[0].text)) === 'Started at 7:10', 'kept, with notes of its own under it');
    await p.evaluate(() => { location.hash = '#/p/Maple%20St'; }); await p.waitForSelector('[data-card="checks"] .pp-r'); ok(/Concrete pour, 3rd floor slab.*3 of 12 checked/.test((await p.textContent('[data-card="checks"]')).replace(/\s+/g, ' ')) && !/Concrete pour/.test(await p.textContent('[data-card="notes"]')), 'listed on the project, and not among its notes');
    await run(p, 'Concrete pour'); ok(/^0 of 12 checked/.test(await top(p)) && await p.$(LINE('Traffic plan posted')), 'run again: a fresh one, with the line that was kept for next time', await top(p));
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async fail(browser) {
    const { c, p, errs } = await start(browser, PC); await run(p, 'Safety walk', 'Level 2');
    await mark(p, 'Guardrails and hole covers in place', 'bad'); await p.waitForSelector('.ck-what'); ok(J(await p.$$eval('[data-to]', (l) => l.map((x) => [x.textContent.split(' · ')[0], x.classList.contains('on')]))) === J([['OAC Meeting #15', true], ['My to-dos, on Today', false]]) && (await p.$$eval('[data-who]', (l) => l.map((x) => x.textContent))).includes('Tom Reed'), '✕ asks who and when, and the next meeting is picked', await p.$$eval('[data-to]', (l) => l.map((x) => x.textContent)));
    await p.fill('#cf-note', 'Missing at stair B'); await p.click('[data-who="Tom Reed"]'); await p.click('[data-in="7"]'); if (OUT) await p.screenshot({ path: `${OUT}/check-fail.png` }); await p.click('dialog button[value="ok"]'); await closed(p);
    const [ag] = await notes(p, 'agenda'), it = ag && ag.meeting.actions.find((a) => /Guardrails/.test(a.text)); ok(ag && ag.title === 'OAC Meeting #15' && it && it.text === 'Guardrails and hole covers in place: Missing at stair B' && it.owner === 'Tom Reed' && it.due && /From Safety walk, Level 2/.test(it.note) && ag.meeting.actions.length === 2, 'an action item on the next agenda, which is started', it);
    ok(/Missing at stair B.*Action item for Tom Reed, due .* · OAC #15/.test((await p.textContent(LINE('Guardrails and hole covers in place'))).replace(/\s+/g, ' ')) && /1 didn’t pass/.test(await top(p)), 'and the line says so', await p.textContent(LINE('Guardrails and hole covers in place')));
    await mark(p, 'Debris removed', 'bad'); await p.click('dialog button[value="later"]'); await closed(p); ok(await p.$(`${LINE('Debris removed')} .ck-add`), 'Not now: it can be made later'); await p.click(`${LINE('Debris removed')} .ck-add`); await p.fill('#cf-note', 'North side'); await p.click('[data-who="You"]'); await p.click('[data-to="day"]'); await p.click('dialog button[value="ok"]'); await closed(p);
    const [day] = await notes(p, 'journal'); ok(day && day.items.some((x) => /^TODO Debris removed: North side \[\[Maple St\]\]$/.test(x.text)) && /To-do on /.test(await p.textContent(LINE('Debris removed'))), 'or a to-do on Today', day && day.items);
    if (OUT) await p.screenshot({ path: `${OUT}/check-page.png` });
    await mark(p, 'First aid kit stocked', 'bad'); await p.click('dialog button[value="ok"]'); await closed(p); await p.click('#toast button'); await p.waitForTimeout(300); ok((await notes(p, 'agenda'))[0].meeting.actions.length === 2 && await p.$(`${LINE('First aid kit stocked')} .ck-add`), 'Undo takes the item off');
    await p.click(`${LINE('Guardrails and hole covers in place')} .ck-go`); await p.waitForFunction((id) => location.hash === '#/n/' + id, ag.id); ok(true, 'a tap opens the action item');
    await p.evaluate(() => { const n = window.__notesmith.notes.find((x) => x.type === 'agenda'); n.meeting.actions.find((a) => /Guardrails/.test(a.text)).status = 'closed'; location.hash = '#/n/' + window.__notesmith.notes.find((x) => x.type === 'checklist').id; }); await p.waitForSelector('.is-check .ck-go.done'); ok(/✓ Closed · OAC #15/.test(await p.textContent(LINE('Guardrails and hole covers in place'))), 'and when it’s closed, the list shows it');
    await p.evaluate(() => { location.hash = '#/p/Maple%20St'; }); await p.waitForSelector('[data-card="checks"] .pp-r'); ok(/3 didn’t pass/.test(await p.textContent('[data-card="checks"]')), 'the project says what didn’t pass');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async lists(browser) {
    const { c, p, errs } = await start(browser, PC, '#/n/n2'); await p.click('#new-note'); await p.click('.menu button:has-text("Checklist…")'); await p.waitForSelector('.ck-pick'); ok(true, 'from ＋ New'); await p.click('.ck-new'); await p.waitForSelector('#cl-text');
    await p.click('dialog[open] button[value="ok"]'); ok(/What is it called/.test(await p.textContent('.kd-err')), 'a list needs a name'); await p.fill('#cl-name', 'Roof walk'); await p.fill('#cl-text', '1. Drains clear\n- Flashing in place\n\nAfter:\n☐ Photos <taken>\n[ ] Hatch locked'); if (OUT) await p.screenshot({ path: `${OUT}/check-list.png` }); await p.click('dialog[open] button[value="ok"]'); await p.waitForSelector('.ck-pick');
    ok((await p.$eval('.ck-l input:checked', (x) => x.closest('.ck-l').textContent)).includes('Roof walk4 lines'), 'a list of your own, picked', await p.$eval('.ck-l input:checked', (x) => x.closest('.ck-l').textContent)); await p.fill('#cr-project', 'Pier 9'); await p.click('dialog[open] button[value="ok"]'); await p.waitForSelector('.is-check .ck-i');
    ok(J(await p.$$eval('#note-record li', (l) => l.map((x) => (x.matches('.ck-h') ? '# ' : '') + x.querySelector('span').textContent))) === J(['Drains clear', 'Flashing in place', '# After', 'Photos <taken>', 'Hatch locked']) && (await notes(p, 'checklist'))[0].project === 'Pier 9', 'without the bullets and numbers it was typed with', await p.$$eval('#note-record li', (l) => l.map((x) => x.textContent)));
    await p.click('[data-ck="edit"]'); await p.waitForSelector('#cl-text'); await p.fill('#cl-text', (await p.inputValue('#cl-text')) + '\nLadder down'); await p.click('dialog[open] button[value="ok"]'); await closed(p); ok(/^0 of 4/.test(await top(p)), 'changing the list leaves what’s been run'); await p.click('[data-ck="again"]'); await p.waitForSelector('.ck-pick'); await p.click('dialog[open] button[value="ok"]'); await p.waitForFunction(() => /of 5/.test(document.querySelector('.ck-top').textContent)); ok((await notes(p, 'checklist')).length === 2, '↻ Run it again: as the list is now');
    await p.click('[data-ck="again"]'); await p.waitForSelector('.ck-pick'); ok((await p.textContent('.ck-l b')) === 'Roof walk', 'the one used last is first'); await p.click('.ck-l:has(b:text-is("Safety walk")) button'); await p.click('dialog[open] button[value="off"]'); await p.waitForSelector('.ck-pick'); ok(!(await p.textContent('.ck-pick')).includes('Safety walk'), 'one that’s not used is removed'); await p.click('dialog[open] button[value="cancel"]'); await p.reload(); await p.waitForSelector('.is-check'); ok(await p.evaluate(() => { const m = JSON.parse(localStorage.getItem('checklists')); return Object.values(m).some((x) => x.name === 'Roof walk') && Object.values(m).some((x) => x.gone); }), 'kept with the settings');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async out(browser) {
    const { c, p, errs } = await start(browser, PC); await run(p, 'Safety walk', 'Level 2'); await mark(p, 'Hard hats, glasses and vests', 'ok'); await mark(p, 'Walkways and stairs clear', 'bad'); await p.fill('#cf-note', 'Pipe on stair A'); await p.click('dialog button[value="later"]'); await closed(p);
    await p.evaluate(() => { navigator.clipboard.write = async (i) => { window.copied = [await (await i[0].getType('text/plain')).text(), await (await i[0].getType('text/html')).text()]; }; navigator.clipboard.writeText = async (t) => { window.copied = [t, '']; }; });
    await p.click('#note-menu'); await p.click('.menu button:has-text("Copy")'); await p.waitForFunction(() => window.copied); const [t, h] = await p.evaluate(() => window.copied); ok(/2 of 9 checked/.test(t) && /✓ Hard hats, glasses and vests/.test(t) && /✕ Walkways and stairs clear \(Pipe on stair A\)/.test(t) && (!h || /Walkways/.test(h)), 'copied, line by line', [t, h]);
    await p.evaluate(() => { location.hash = '#/p/Maple%20St'; }); await p.waitForSelector('[data-do="find"]'); await p.click('[data-do="find"]'); await p.fill('.qs-in', 'pipe on stair'); await p.waitForFunction(() => /Pipe on stair A/.test(document.querySelector('.qs-list').textContent)); ok(/Didn’t pass/.test(await p.textContent('.qs-list')), 'search finds the line', await p.textContent('.qs-list')); await p.click('.qs-line:has-text("Pipe on stair A")'); await p.waitForSelector('.ck-lit'); ok(/Walkways/.test(await p.textContent('.ck-lit')), 'and opens the list at it');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async touch(browser) {
    for (const [name, o] of [['iPhone 13', devices['iPhone 13']], ['iPad Pro 11', devices['iPad Pro 11']]]) {
      const { c, p, errs } = await start(browser, { ...o }), f = name.replace(/\W+/g, '').toLowerCase(); await run(p, 'Safety walk', 'Level 2', 'tap'); await p.tap(`${LINE('Hard hats, glasses and vests')} .ck-b.ok`); await p.evaluate(() => { document.querySelector('#note-scroll').scrollTop = 120; }); const y = await p.$eval(LINE('Walkways and stairs clear'), (x) => x.getBoundingClientRect().top);
      await p.tap(`${LINE('Walkways and stairs clear')} .ck-b.ok`); ok(Math.abs((await p.$eval(LINE('Walkways and stairs clear'), (x) => x.getBoundingClientRect().top)) - y) < 1, `${name}: the page stays where it is as lines are ticked`);
      await p.tap(`${LINE('Debris removed')} .ck-b.bad`); await p.waitForSelector('.ck-what'); await p.fill('#cf-note', 'North side'); await p.tap('[data-who="Tom Reed"]'); await p.tap('[data-in="1"]'); if (OUT) await p.screenshot({ path: `${OUT}/check-${f}-fail.png` }); await p.tap('dialog button[value="ok"]'); await closed(p); await p.waitForSelector('.ck-go'); await p.evaluate(() => { document.querySelector('#note-scroll').scrollTop = 0; document.querySelector('#toast').hidden = true; }); if (OUT) await p.screenshot({ path: `${OUT}/check-${f}.png` });
      const w = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('.ck-b')].filter((x) => x.getBoundingClientRect().width < 40).length })); ok(w.over <= 0 && !w.small, 'it fits, with room to tap', w); ok(!errs.length, 'no errors', errs); await c.close();
    }
  },
};
(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2);
  for (const [k, f] of Object.entries(parts)) if (!want.length || want.includes(k)) { console.log(k); await f(browser).catch((e) => ok(false, `${k} ran to its end`, (e.message + ' | ' + (e.stack || '').split('\n').slice(1).join(' | ')).slice(0, 600))); }
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})();
