// Every meeting on one page: the next one, whether the minutes went out, what's open, internal and external, and what's started from there.
// Run: node tests/meetings.test.js [page|making|phone]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };

const seed = (p) => p.evaluate(async () => {
  const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, iso = (k, t = '10:00') => new Date(`${day(k)}T${t}`).toISOString();
  const acts = (id, open, late) => Array.from({ length: open }, (_, i) => ({ id: id + i, seq: i + 1, text: `Item ${i + 1}`, owner: 'Dana Cole', status: 'open', done: false, due: day(i < late ? -3 : 9), created: day(-9), note: '', nextAct: '', nextDue: '', nextOwner: '', files: [] }));
  const mt = (id, type, title, project, k, m = {}, o = {}) => ({ id, type, title, project, created: iso(k), updated: iso(k), blocks: [{ id: id + 't', type: 'text', text: '', head: 'Schedule' }],
    meeting: { series: '', number: 0, when: iso(k), attendees: [{ name: 'Dana Cole', company: 'Architect' }], dropped: [], actions: [], location: '', purpose: '', next: '', actionsAt: '', ...m }, ...o });
  const notes = [
    mt('o1', 'meeting', 'OAC meeting #13', 'Maple St', -24, { series: 'OAC meeting', number: 13 }),
    mt('o2', 'meeting', 'OAC meeting #14', 'Maple St', -10, { series: 'OAC meeting', number: 14, next: iso(4), actions: acts('oa', 3, 2) }, { sent: day(-9) }),
    mt('o2k', 'agenda', 'OAC meeting #14', 'Maple St', -10, { series: 'OAC meeting', number: 14, actions: acts('oa', 3, 2) }, { agendaOf: 'o2' }),
    mt('s1', 'meeting', 'Subcontractor coordination #8', 'Maple St', -15, { series: 'Subcontractor coordination', number: 8, actions: acts('sa', 2, 1) }),
    mt('s2', 'agenda', 'Subcontractor coordination #9', 'Maple St', -1, { series: 'Subcontractor coordination', number: 9, when: iso(20, '07:30'), actions: acts('sa', 2, 1).map((a) => ({ ...a, carried: true, from: 8 })) }),
    mt('d1', 'meeting', 'Design team #5', 'Maple St', -14, { series: 'Design team', number: 5, next: iso(-2) }),
    mt('t1', 'meeting', 'Team check-in #22', 'Maple St', -4, { series: 'Team check-in', number: 22, next: iso(3, '09:00'), actions: acts('ta', 1, 0) }),
    mt('c1', 'meeting', 'Check-In #3 12/21/26', 'Pier 9', -11, { number: 3 }),
    mt('p1', 'agenda', 'Pre-installation, windows #1', 'Pier 9', -12, { series: 'Pre-installation, windows', number: 1, when: iso(-2) }),
    mt('l1', 'meeting', 'Call with the bank', '', -3),
    mt('z1', 'meeting', 'Kickoff #1', 'Pier 9', -200, { series: 'Kickoff', number: 1 }),
    { id: 'n1', type: 'note', title: 'Lobby lighting', project: 'Maple St', created: iso(-1), updated: iso(-1), blocks: [{ id: 'n1t', type: 'text', text: 'x' }] }];
  const db = await new Promise((res, rej) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close();
});
const COUNT = 12;
async function start(browser, o, prefs = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', ...o });
  await c.addInitScript((prefs) => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false', ...prefs })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, prefs);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack || e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_); await p.waitForFunction((k) => window.__notesmith && window.__notesmith.notes.length >= k, COUNT);
  return { c, p, errs };
}
/** The groups: { name: [[name, small, next, state, last, count]] }. */
const page = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.mt-g')].map((g) => [g.querySelector('h2').textContent.replace(' ›', ''), [...g.querySelectorAll('.mt-r')].map((r) => { const t = (s) => { const x = r.querySelector(s); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };
  return [t('.mt-code'), t('.mt-n b'), t('.mt-n small'), t('.mt-x b'), t('.mt-x small'), t('.mt-pill'), t('.mt-s small'), t('.mt-c')]; })])));
const say = (p, k, w = true) => p.evaluate(([k, w]) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(w ? { weekday: 'short' } : {}) }); }, [k, w]);
const hash = (p) => p.evaluate(() => decodeURIComponent(location.hash));
const note = (p, id) => p.evaluate((id) => { const n = window.__notesmith.notes.find((x) => x.id === id); return n && JSON.parse(JSON.stringify(n)); }, id);
const row = (name) => `.mt-r:has(.mt-n b:text-is("${name}"))`;
const open = async (p) => { await p.click('#new-meets'); await p.waitForSelector('.mt-top h1'); };
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/meet-${n}.png` }); };
const toast = (p, re) => p.waitForFunction((s) => { const t = document.querySelector('#toast'); return !t.hidden && new RegExp(s).test(t.textContent); }, re.source);

const parts = {
  async page(browser) {
    console.log('The page, on a computer');
    const { c, p, errs } = await start(browser, { viewport: { width: 1320, height: 900 } });
    await open(p);
    ok(await hash(p) === '#/meetings', 'its address', await hash(p));
    const g = await page(p), by = (n) => Object.values(g).flat().find((r) => r[1] === n);
    ok(J(Object.keys(g)) === J(['Maple St', 'Pier 9', 'No project']), 'by project', Object.keys(g));
    ok(J(g['Maple St'].map((r) => r[1])) === J(['Team check-in', 'OAC meeting', 'Subcontractor coordination', 'Design team']), 'the soonest first, no date last', g['Maple St']);
    ok(J(by('OAC meeting')) === J(['OAC', 'OAC meeting', 'External', `#15 · ${await say(p, 4)}`, '10:00 AM', 'Minutes sent', `#14 on ${await say(p, -10, false)}`, '2 late 3 open']), 'the next one as the last meeting set it, minutes sent', by('OAC meeting'));
    ok(J(by('Subcontractor coordination')) === J(['SUB', 'Subcontractor coordination', 'External', `#9 · ${await say(p, 20)}`, '7:30 AM', 'Minutes not sent', `#8 on ${await say(p, -15, false)}`, '1 late 2 open']), 'the next one is its agenda; minutes not sent', by('Subcontractor coordination'));
    ok(by('Design team')[3] === 'Next date not set' && by('Design team')[7] === 'Nothing open', 'a next date that has gone by isn’t a date', by('Design team'));
    ok(by('Team check-in')[0] === 'TEAM' && by('Team check-in')[2] === 'Internal' && by('Team check-in')[5] === 'Internal only', 'an internal one', by('Team check-in'));
    ok(by('Check-In') && by('Check-In')[6].startsWith('#3 on'), 'with no series named: its title, without the number and the day', g['Pier 9']);
    ok(by('Pre-installation, windows')[5] === 'No minutes yet', 'an agenda whose day has gone by has no minutes yet', by('Pre-installation, windows'));
    ok(by('Call with the bank') && !/#/.test(J(by('Call with the bank'))), 'a meeting on its own has no number', g['No project']);
    ok(!by('Kickoff') && /finished meetings \(1\)/.test(await p.textContent('.mt-old')), 'one long finished is left out');
    await p.click('.mt-old'); ok((await page(p))['Pier 9'].some((r) => r[1] === 'Kickoff'), 'and shown when asked'); await p.click('.mt-old');
    await shot(p, 'computer');
    await p.click('[data-do="side:in"]');
    ok(Object.values(await page(p)).flat().every((r) => r[2] === 'Internal'), 'Internal only', await page(p));
    await p.click('[data-do="side:ex"]');
    ok(Object.values(await page(p)).flat().length > 2 && Object.values(await page(p)).flat().every((r) => r[2] === 'External'), 'External only', await page(p));
    await p.click('[data-do="side:all"]'); await p.click('[data-do="by:date"]');
    const d = await page(p), order = ['This week', 'Next week', 'Later', 'No date yet'];
    ok(Object.keys(d).length >= 2 && J(Object.keys(d)) === J(order.filter((x) => d[x])) && d['No date yet'].some((r) => r[1] === 'Design team'), 'by date', d);
    ok(Object.values(d).flat().find((r) => r[1] === 'OAC meeting')[2] === 'Maple St · External', 'by date, each has its project', d);
    await shot(p, 'computer-date');
    await p.reload(); await p.waitForSelector('.mt-r'); ok(!!(await page(p))['No date yet'], 'loaded again: the same page, still by date');
    await p.click('[data-do="by:project"]'); await p.click('.mt-g h2 button'); await p.waitForSelector('.pp-top h1');
    ok(await p.textContent('.pp-top h1') === 'Maple St' && !(await p.isVisible('#note-meets')), 'a project’s name opens the project'); await p.goBack(); await p.waitForSelector('.mt-r');
    await p.click('#new-day'); await p.waitForSelector('.jn-day'); ok(!(await p.isVisible('#note-meets')) && !(await p.getAttribute('#new-meets', 'aria-current')), 'Today closes it');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async making(browser) {
    console.log('Minutes sent, past minutes, the next meeting, and how a kind is set up');
    const { c, p, errs } = await start(browser, { viewport: { width: 1320, height: 900 } });
    const today = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    await open(p);
    await p.click(`${row('Subcontractor coordination')} .mt-sent`); await p.click('.menu [data-v="sent"]'); await toast(p, /Marked as sent/);
    ok((await note(p, 's1')).sent === today && await p.textContent(`${row('Subcontractor coordination')} .mt-pill`) === 'Minutes sent', 'marked as sent', (await note(p, 's1')).sent);
    await p.click('#toast button'); ok(!('sent' in await note(p, 's1')) && await p.textContent(`${row('Subcontractor coordination')} .mt-pill`) === 'Minutes not sent', 'Undo');
    await p.click(`${row('Subcontractor coordination')} .mt-sent`); await p.click('.menu [data-v="open"]'); await p.waitForFunction(() => location.hash === '#/n/s1');
    await p.click('#note-menu'); await p.click('.menu [data-v="sent"]'); ok((await note(p, 's1')).sent === today, 'marked from the minutes themselves');
    await p.click('#note-menu'); ok(/mark as not sent/.test(await p.textContent('.menu [data-v="sent"]')), 'and its menu says so'); await p.dispatchEvent('.menu-scrim', 'pointerdown');
    await p.goBack(); await p.waitForSelector('.mt-r'); ok(await p.textContent(`${row('Subcontractor coordination')} .mt-pill`) === 'Minutes sent', 'back on the page, it says sent');
    await p.click(`${row('Call with the bank')} .mt-sent`); await p.click('.menu [data-v="side"]'); await p.waitForSelector(`${row('Call with the bank')} .mt-pill.none`);
    ok((await page(p))['No project'][0][2] === 'Internal', 'made internal from the page, one on its own too', (await page(p))['No project']);
    await p.click(`${row('Call with the bank')} .mt-sent`); await p.click('.menu [data-v="side"]'); await p.waitForSelector(`${row('Call with the bank')} .mt-pill.wait`);
    // its past minutes
    await p.click(`${row('OAC meeting')} .mt-x`); await p.waitForSelector('.series-dlg');
    ok((await p.$$('.sl-meetings > li')).length === 2 && /External/.test(await p.textContent('.sl-kind')) && /sent \d/.test(await p.textContent('.sl-meetings')), 'a row opens its past minutes', await p.textContent('.series-dlg'));
    const ag = await p.evaluate(() => { const b = document.querySelector('.sl-agenda').getBoundingClientRect(), d = document.querySelector('.series-dlg').getBoundingClientRect(); return [Math.round(b.height), b.right < d.right]; }); ok(ag[0] < 36 && ag[1], 'the agenda as it was: on one line, inside', ag);
    await shot(p, 'log');
    await p.click('.sl-kind [value="setup"]'); await p.waitForSelector('#mk-code'); await p.click('.type-chip:has([value="in"])'); await p.fill('#mk-code', 'own'); await p.click('.dlg [value="ok"]'); await p.waitForSelector('.series-dlg');
    ok(/Internal/.test(await p.textContent('.sl-kind')), 'made internal'); await p.click('.series-dlg [value="cancel"]');
    ok(J((await page(p))['Maple St'].find((r) => r[1] === 'OAC meeting').slice(0, 3)) === J(['OWN', 'OAC meeting', 'Internal']), 'with its own short name', (await page(p))['Maple St']);
    const kinds = await p.evaluate(() => JSON.parse(localStorage.getItem('meetKinds'))); ok(J(kinds['|oac meeting']) === J({ ext: false, code: 'OWN' }), 'kept for the kind, on every project', kinds);
    // the next one
    await p.click(`${row('OAC meeting')} .mt-n`); await p.click('.series-dlg [value="next"]'); await p.waitForFunction(() => /^#\/n\//.test(location.hash));
    let n = await note(p, (await hash(p)).slice(4)); ok(n.type === 'agenda' && n.meeting.number === 15 && n.project === 'Maple St' && n.meeting.actions.length === 3 && !n.sent, 'its next agenda, with what’s open', n);
    await p.goBack(); await p.waitForSelector('.mt-r'); await p.click(`${row('OAC meeting')} .mt-n`); await p.waitForSelector('.series-dlg');
    ok(/Open agenda #15/.test(await p.textContent('.series-dlg')) && !(await p.$('.series-dlg [value="next"]')), 'started already: it’s opened, not made again'); await p.click('.series-dlg [value="cancel"]');
    await p.click('.mt-new'); const l = await p.$$eval('.menu button', (b) => b.map((x) => x.textContent));
    ok(l[0] === 'Team check-in #23 · Maple St' && !l.some((x) => /OAC|Subcon|Kickoff/.test(x)) && /new kind/.test(l[l.length - 1]), '＋ New meeting offers the next of each series', l);
    await shot(p, 'new');
    await p.click('.menu [data-v="new"]'); await p.waitForSelector('#info-series'); ok(!(await p.isVisible('.ser-side')), 'internal or external is asked once the series has a name');
    await p.fill('#info-project', 'Pier 9'); await p.fill('#info-series', 'OAC meeting');
    ok(await p.isChecked('.ser-side [value="in"]'), 'a name you’ve set up on another project starts the same way'); await p.fill('#info-series', 'Roof mockup review');
    ok(await p.isChecked('.ser-side [value="in"]') && await p.inputValue('#info-title') === 'Roof mockup review #1', 'a new name', await p.inputValue('#info-title'));
    await p.click('.ser-side .type-chip:has([value="ex"])'); await p.fill('#info-series', 'Roof mockup'); ok(await p.isChecked('.ser-side [value="ex"]'), 'what was picked stays'); await shot(p, 'form');
    await p.click('.info-dlg [value="ok"]'); await p.waitForFunction(() => /^#\/n\//.test(location.hash)); await open(p);
    ok(J((await page(p))['Pier 9'].find((r) => r[1] === 'Roof mockup')) === J(['RM', 'Roof mockup', 'External', '#1 · no date yet', '', '', 'First one', 'Nothing open']), 'a new kind of meeting is on the page', (await page(p))['Pier 9']);
    // on its own, and deleted from there
    await p.click(`${row('Call with the bank')} .mt-n`); await p.waitForFunction(() => location.hash === '#/n/l1'); ok(true, 'one on its own opens');
    await p.click('#note-menu'); await p.click('.menu [data-v="delete"]'); await p.click('.dlg [value="ok"]'); await p.waitForSelector('.mt-r'); ok(await hash(p) === '#/meetings' && !(await page(p))['No project'], 'deleted: back on the page, without it');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async phone(browser) {
    console.log('On the iPhone');
    const { c, p, errs } = await start(browser, devices['iPhone 13']);
    const top = await p.evaluate(() => [...document.querySelectorAll('#tabbar .new-btn')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), r.height, b.scrollWidth <= b.clientWidth]; }));
    ok(top.length === 5 && top.every((x) => x[1] === top[0][1] && x[2] >= 44 && x[3]), 'Today, Meetings, New, Projects and Pages side by side, at the bottom', top); await shot(p, 'phone-list');
    await p.tap('#new-meets'); await p.waitForSelector('.mt-r');
    const fit = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth <= innerWidth, out: [...document.querySelectorAll('#note-meets *')].filter((x) => x.getBoundingClientRect().right > innerWidth + 0.5).length, rows: [...document.querySelectorAll('.mt-r')].map((r) => Math.round(r.getBoundingClientRect().height)) }));
    ok(fit.wide && !fit.out && fit.rows.every((h) => h > 60 && h < 150), 'it fits the width', fit); await shot(p, 'phone');
    const at = () => p.evaluate(() => document.querySelector('#note-scroll').scrollTop);
    await p.locator(`${row('Check-In')} .mt-n`).scrollIntoViewIfNeeded(); await p.tap(`${row('Check-In')} .mt-n`); await p.waitForSelector('.series-dlg'); const was = await at(); await shot(p, 'phone-log');
    await p.tap('.sl-meetings button[value^="open:"]'); await p.waitForFunction(() => location.hash === '#/n/c1'); await p.tap('#back'); await p.waitForSelector('.mt-r');
    ok(await hash(p) === '#/meetings' && was > 100 && await at() === was, '‹ comes back to where you were on the page', [was, await at()]);
    await p.tap('#back'); await p.waitForFunction(() => !document.body.classList.contains('show-note')); ok(await p.isVisible('#new-meets'), '‹ again: the list');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
};
(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2).filter((x) => parts[x]);
  for (const k of want.length ? want : Object.keys(parts)) await parts[k](browser).catch((e) => ok(false, `${k} ran to its end`, e.message));
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exitCode = failed ? 1 : 0;
})();
