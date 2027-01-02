// The project's directory: people changed in place, added one at a time or from a list that's pasted, and where that shows.
// Run: node tests/people.test.js [edit] [add] [carry] [touch]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 1100))); if (!c) failed++; };
const PC = { viewport: { width: 1300, height: 900 } };
const WHO = [{ name: 'Kevin Thurman', company: 'Principal at LWCC' }, { name: 'Paul Medovoy', company: 'VP of Preconstruction' }, { name: 'Sergio Valerio', company: 'Project Executive' }, { name: 'Kalmen Kellici', company: 'Project Manager' }];
const seed = (p, who) => p.evaluate(async (who) => {
  const d = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, at = (k) => new Date(Date.now() + k * 864e5).toISOString();
  const A = (id, text, owner, due) => ({ id, text, owner, due: d(due), status: 'open', seq: 1, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], created: d(-9) });
  const notes = [
    { id: 'm1', type: 'meeting', title: 'Team meeting #1', project: '45 Malta', created: at(-7), updated: at(-7), blocks: [{ id: 'b', type: 'text', text: '' }], meeting: { series: 'Team meeting', number: 1, when: d(-7) + 'T09:00', attendees: [...who, { name: 'Dana Cole', company: 'Cole Architects' }], actions: [A('a1', 'Door schedule', 'Kalmen Kellici', 3), A('a2', 'Fire pump letter', 'Joe Ruiz', -2)] } },
    { id: 'g1', type: 'agenda', title: 'Descope #1', project: '45 Malta', created: at(-1), updated: at(-1), blocks: [{ id: 'b', type: 'text', text: '' }], meeting: { series: 'Descope', number: 1, when: d(4) + 'T09:00', attendees: who.slice(0, 2), actions: [] } },
    { id: 'm2', type: 'meeting', title: 'Kickoff', project: 'Pier 9', created: at(-20), updated: at(-20), blocks: [{ id: 'b', type: 'text', text: '' }], meeting: { series: '', when: d(-20) + 'T09:00', attendees: [{ name: 'Ann Wu', company: 'Apex Electric' }], actions: [] } },
  ];
  const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); await new Promise((r) => { tx.oncomplete = r; });
}, who);
async function start(browser, o, set = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...(o.isMobile ? {} : { permissions: ['clipboard-read', 'clipboard-write'] }), ...o });
  await c.addInitScript((s) => { try { for (const [k, v] of Object.entries(s)) if (v !== null && localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, { ownerName: 'Kalmen Kellici', backupRemind: 'off', projectPeople: J({ '45 malta': { name: '45 Malta', people: WHO }, 'pier 9': { name: 'Pier 9', people: [{ name: 'Ann Wu', company: 'Apex Electric' }] } }), contacts: J({ 'ann wu': { name: 'Ann Wu', email: 'ann@apex.example', phone: '212-555-0100' } }), ...set });
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => /localStorage/.test(e.message) || errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p, WHO); await p.goto('about:blank'); await p.goto(URL_ + '#/p/45%20Malta'); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 2); await p.waitForSelector('[data-card="people"]'); await p.waitForTimeout(200);
  return { c, p, errs };
}
const open = async (p) => { await p.click('[data-card="people"] h2 .pp-l'); await p.waitForSelector('.pd-dlg'); }, tap = (p, name) => p.click(`.pd-p:has(b:text-is("${name}")) .pd-r`), save = async (p) => { await p.click('.pd-dlg button[value="ok"]'); await p.waitForSelector('.pd-dlg', { state: 'detached' }); };
const list = (p) => p.$$eval('.pd-l > li', (l) => l.map((x) => (x.matches('.pd-g') ? `# ${x.textContent}` : x.matches('.pd-e') ? '(open)' : [...x.querySelectorAll('b, small')].map((y) => y.textContent).join(' | ')))), roster = (p, k = '45 malta') => p.evaluate((k) => JSON.parse(localStorage.getItem('projectPeople'))[k].people, k), book = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('contacts')));
const rows = (p) => p.$$eval('[data-card="people"] .pp-p', (l) => l.map((x) => [...x.querySelectorAll('.pp-t, small')].map((y) => y.textContent).join(' | ')));
const val = (p, k) => p.inputValue(`.pd-e [data-k="${k}"]`), put = (p, k, v) => p.fill(`.pd-e [data-k="${k}"]`, v);

const parts = {
  async edit(browser) {
    const { c, p, errs } = await start(browser, PC);
    ok((await rows(p)).some((x) => /^Kevin Thurman \| Principal · LWCC/.test(x)), 'on the project: what they do, and who they’re with', await rows(p));
    await open(p); let l = await list(p);
    ok(l.includes('# LWCC') && l.includes('Kevin Thurman | Principal') && l.includes('Paul Medovoy | VP of Preconstruction') && l.includes('Kalmen Kellici | Project Manager') && /4 people/.test(await p.textContent('.pd-sub')), 'a title typed as the company is read as their role', l);
    if (OUT) await p.screenshot({ path: `${OUT}/people-list.png` });
    await tap(p, 'Kalmen Kellici'); ok((await val(p, 'role')) === 'Project Manager' && (await val(p, 'co')) === '', 'one opens in place, with its fields filled in');
    await put(p, 'co', 'LWCC'); await put(p, 'phone', '(718) 555-0142'); await put(p, 'email', 'kalmen@'); await p.click('.pd-done');
    ok(/doesn’t look like an email/.test(await p.textContent('.pd-e .kd-err')), 'an address that isn’t one is said'); await put(p, 'email', 'kalmen@lwcc.example');
    if (OUT) await p.screenshot({ path: `${OUT}/people-edit.png` });
    await p.click('.pd-done'); l = await list(p); ok(l.indexOf('Kalmen Kellici | Project Manager') > l.indexOf('# LWCC') && (await p.getAttribute('.pd-p:has(b:text-is("Kalmen Kellici")) a[href^="tel"]', 'href')) === 'tel:7185550142' && await p.$('.pd-p a[href="mailto:kalmen@lwcc.example"]'), 'Done: with their company, to call or email', l);
    await tap(p, 'Paul Medovoy'); await put(p, 'name', 'Paul Medovoi'); await p.keyboard.press('Enter'); ok((await list(p)).some((x) => /^Paul Medovoi/.test(x)), 'a name is changed, Return puts it away');
    await tap(p, 'Sergio Valerio'); await p.click('.pd-off'); ok(!(await list(p)).some((x) => /Sergio/.test(x)), 'one is taken off');
    await p.evaluate(() => { navigator.clipboard.write = async (i) => { window.copied = await (await i[0].getType('text/plain')).text(); }; }); await p.click('.pd-dlg button[value="copy"]'); await p.waitForFunction(() => window.copied);
    const t = await p.evaluate(() => window.copied); ok(/^45 Malta: project directory\nName\tRole\tCompany\tPhone\tEmail\n/.test(t) && t.includes('Kalmen Kellici\tProject Manager\tLWCC\t(718) 555-0142\tkalmen@lwcc.example') && await p.$('.pd-dlg'), '⧉ Copy: a table for Word, Excel or an email', t);
    await save(p); const r = await roster(p), b = await book(p);
    ok(r.length === 3 && r.some((x) => x.name === 'Kalmen Kellici' && x.company === 'Project Manager, LWCC' && x.role === 'Project Manager' && x.co === 'LWCC') && b['kalmen kellici'].phone === '(718) 555-0142' && b['paul medovoi'].also === 'Paul Medovoy', 'Save keeps it, and the old name still finds them', [r, b]);
    ok((await rows(p)).some((x) => /^Kalmen Kellici \| Project Manager · LWCC · in TEAM · You · 1 open/.test(x)), 'and it’s on the project', await rows(p));
    await p.click('[data-card="people"] .pp-p:has-text("Paul Medovoi") .pp-r'); await p.waitForSelector('.pd-e'); ok((await val(p, 'name')) === 'Paul Medovoi', 'a tap on someone on the project opens them'); await put(p, 'role', 'Nobody'); await p.click('.pd-dlg button[value="cancel"]');
    ok(!(await roster(p)).some((x) => x.role === 'Nobody'), 'Cancel changes nothing'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async add(browser) {
    const { c, p, errs } = await start(browser, PC); await open(p);
    ok(J(await p.$$eval('[data-near]', (l) => l.map((x) => x.textContent))) === J(['＋ Dana Cole', '＋ Joe Ruiz']), 'who was at its meetings or owes something is offered', await p.$$eval('[data-near]', (l) => l.map((x) => x.textContent)));
    await p.click('[data-near="dana cole"]'); ok((await list(p)).includes('# Cole Architects') && !await p.$('[data-near="dana cole"]'), 'a tap adds them, with their company', await list(p));
    await p.click('.pd-add'); ok(await p.evaluate(() => document.activeElement.dataset.k === 'name'), '＋ Add someone: ready to type'); await p.keyboard.type('Ann Wu'); await p.keyboard.press('Tab');
    ok((await val(p, 'co')) === 'Apex Electric' && (await val(p, 'email')) === 'ann@apex.example' && (await val(p, 'phone')) === '212-555-0100', 'someone from another project comes with what’s known');
    await p.click('.pd-add'); await p.keyboard.type('Lee <Park>'); await p.keyboard.press('Enter'); await p.click('.pd-add'); await p.keyboard.press('Enter'); ok((await list(p)).filter((x) => x === '(open)' || /^ \|/.test(x)).length === 0, 'an empty one isn’t kept', await list(p));
    const paste = (t) => p.evaluate((t) => { const d = new DataTransfer(); d.setData('text/plain', t); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, t);
    await p.click('.pd-add'); await paste('First Name\tLast Name\tTitle\tCompany\tCell\tE-mail\nMaria\tLopez\tSuperintendent\tHarbor Plumbing\t917 555 0111\tmaria@harbor.example\nKevin\tThurman\tPrincipal\tLWCC\t917 555 0199\tkevin@lwcc.example');
    let l = await list(p); ok(l.includes('# Harbor Plumbing') && l.includes('Maria Lopez | Superintendent') && l.filter((x) => /^Kevin Thurman/.test(x)).length === 1, 'a sheet with column names on top: a person each, and who’s there already is filled in', l);
    await p.click('.pd-add'); await paste('Tom Reed, Project Manager, Reed Steel, tom@reed.example, (212) 555-0123 x4\nJo Hart (Hart & Sons) <jo@hart.example>\n'); l = await list(p);
    ok(l.includes('# Reed Steel') && l.includes('Tom Reed | Project Manager') && l.includes('# Hart & Sons'), 'and lines from an email', l); if (OUT) await p.screenshot({ path: `${OUT}/people-added.png` });
    await save(p); const r = await roster(p), b = await book(p); ok(r.length === 10 && b['kevin thurman'].email === 'kevin@lwcc.example' && b['tom reed'].phone === '(212) 555-0123 x4' && b['jo hart'].email === 'jo@hart.example' && r.some((x) => x.name === 'Lee <Park>'), 'all kept', [r.length, b]);
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async carry(browser) {
    const { c, p, errs } = await start(browser, PC), who = (id) => p.evaluate((id) => window.__notesmith.notes.find((n) => n.id === id).meeting.attendees.map((a) => `${a.name} (${a.company})`), id);
    await open(p); await tap(p, 'Kevin Thurman'); await put(p, 'name', 'Kevin J. Thurman'); await put(p, 'role', 'Managing Principal'); await p.click('.pd-done'); await tap(p, 'Kalmen Kellici'); await put(p, 'co', 'LWCC'); await save(p);
    ok((await who('g1'))[0] === 'Kevin J. Thurman (Managing Principal, LWCC)', 'an agenda still to come has them as they are now', await who('g1')); ok((await who('m1'))[0] === 'Kevin Thurman (Principal at LWCC)', 'minutes stay as they were written', await who('m1'));
    await p.evaluate(() => { location.hash = '#/n/m1'; }); await p.waitForSelector('#note-meeting:not([hidden])'); await p.click('#note-menu'); await p.click('.menu button:has-text("Next meeting in this series")'); await p.waitForFunction(() => window.__notesmith.notes.some((n) => /Team meeting #2/.test(n.title)) || document.querySelector('dialog[open]')); if (await p.$('dialog[open] .primary')) await p.click('dialog[open] .primary'); await p.waitForFunction(() => window.__notesmith.notes.some((n) => /Team meeting #2/.test(n.title)));
    const nx = await p.evaluate(() => window.__notesmith.notes.find((n) => /Team meeting #2/.test(n.title)).meeting.attendees.map((a) => `${a.name} (${a.company})`)); ok(nx[0] === 'Kevin J. Thurman (Managing Principal, LWCC)' && nx.includes('Kalmen Kellici (Project Manager, LWCC)') && nx.includes('Paul Medovoy (VP of Preconstruction)'), 'and so does the next meeting', nx);
    const r = await roster(p); ok(r.filter((x) => /Thurman/.test(x.name)).length === 1 && r.filter((x) => /Kalmen/.test(x.name)).length === 1 && r.find((x) => /Kalmen/.test(x.name)).role === 'Project Manager', 'nobody is on it twice', r);
    await p.reload(); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 3); ok((await roster(p)).find((x) => /Thurman/.test(x.name)).role === 'Managing Principal', 'kept'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async touch(browser) {
    for (const [name, o] of [['iPhone 13 landscape', devices['iPhone 13 landscape']], ['iPhone 13', devices['iPhone 13']], ['iPad Pro 11', devices['iPad Pro 11']]]) {
      const { c, p, errs } = await start(browser, { ...o }); await p.tap('[data-card="people"] h2 .pp-l'); await p.waitForSelector('.pd-dlg'); const f = name.replace(/\W+/g, '').toLowerCase(); if (OUT) await p.screenshot({ path: `${OUT}/people-${f}.png` });
      await p.tap('.pd-p:has(b:text-is("Paul Medovoy")) .pd-r'); await p.waitForSelector('.pd-e'); ok(await p.evaluate(() => !document.activeElement.dataset.k), `${name}: opening one doesn’t bring the keyboard up`); await p.tap('.pd-e [data-k="co"]'); await p.fill('.pd-e [data-k="co"]', 'LWCC'); await p.fill('.pd-e [data-k="phone"]', '7185550199'); if (OUT) await p.screenshot({ path: `${OUT}/people-${f}-edit.png` });
      const box = await p.evaluate(() => { const d = document.querySelector('.pd-dlg'), e = d.querySelector('.pd-e').getBoundingClientRect(), s = d.querySelector('button[value="ok"]').getBoundingClientRect(); return { over: d.scrollWidth - d.clientWidth, right: e.right <= innerWidth, save: s.bottom <= innerHeight + 1 && s.top > 0 }; }); ok(box.over <= 0 && box.right && box.save, 'it fits, and Save stays in view', box);
      await p.tap('.pd-dlg button[value="ok"]'); await p.waitForSelector('.pd-dlg', { state: 'detached' }); ok((await roster(p)).some((x) => x.company === 'VP of Preconstruction, LWCC'), 'kept'); ok(!errs.length, 'no errors', errs); await c.close();
    }
  },
};
(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2);
  for (const [k, f] of Object.entries(parts)) if (!want.length || want.includes(k)) { console.log(k); await f(browser).catch((e) => ok(false, `${k} ran to its end`, (e.message + ' | ' + (e.stack || '').split('\n').slice(1).join(' | ')).slice(0, 600))); }
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})();
