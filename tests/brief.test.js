// Brief me: one page before a meeting, and the ways to it (Today, Meetings, the project, the agenda's menu).
// Run: node tests/brief.test.js [page] [first] [ways] [live] [touch]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 1100))); if (!c) failed++; };
const PC = { viewport: { width: 1300, height: 900 } };
const seed = (p) => p.evaluate(async () => {
  const d = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, at = (k) => new Date(Date.now() + k * 864e5).toISOString(), B = '•\u00a0', soon = new Date(Date.now() + 864e5); soon.setHours(10, 0, 0, 0);
  const A = (id, text, owner, due, o = {}) => ({ id, text, owner, due: due === null ? '' : d(due), status: 'open', seq: 1, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], created: d(-30), ...o });
  const who = [{ name: 'Sam Hill', company: 'L&W' }, { name: 'Dana Cole', company: 'Cole Arch' }, { name: 'Joe Ruiz', company: 'Apex' }], M = (id, no, k, actions, o = {}) => ({ id, type: 'meeting', title: `OAC Meeting #${no}`, project: 'Maple St', created: at(k), updated: at(k), meeting: { series: 'OAC Meeting', number: no, when: d(k) + 'T10:00', location: 'Site trailer', attendees: who, actions, ...o }, blocks: [{ id: id + 'b', type: 'text', head: 'Schedule', text: B + 'Fine' }] });
  const door = (o) => A('door', 'Door hardware schedule', 'Cole Arch', 20, { ...o }), keys = (o) => A('keys', 'Send the crane dates', 'Sam Hill', -2, { seq: 2, ...o }), c = { carried: true, from: 12 };
  const notes = [
    M('m1', 12, -35, [door(), keys(), A('pan', 'Panel schedule', 'Joe Ruiz', -4, { seq: 3 })]), M('m2', 13, -21, [door(c), keys(c), A('pan', 'Panel schedule', 'Joe Ruiz', -4, { seq: 3, ...c })]),
    M('m3', 14, -7, [door(c), keys(c), A('pan', 'Panel schedule', 'Joe Ruiz', -4, { seq: 3, ...c }), A('mock', 'Brick mock-up <b>', 'Dana Cole', 1, { seq: 1 }), A('gone', 'Permit sign posted', 'Joe Ruiz', -1, { seq: 2, status: 'closed', shut: d(-1) }), A('old', 'Closed at the meeting', 'Joe Ruiz', -9, { seq: 3, status: 'closed', shut: d(-7) })], { next: soon.toISOString().slice(0, 16) }),
    { ...M('i1', 3, -3, [A('safe', 'Ask for the schedule of values', 'Sam Hill', 5)], { series: 'Team meeting', attendees: [{ name: 'Sam Hill' }] }), title: 'Team meeting #3' },
    { id: 'r1', type: 'rfi', title: 'Stair landing', project: 'Maple St', created: at(-20), updated: at(-2), blocks: [], rec: { no: '041', due: d(-10), done: d(-2), result: 'Answered', moves: [{ id: 'x', who: 'Dana Cole', at: d(-20) }] } },
    { id: 'r2', type: 'rfi', title: 'Roof drain', project: 'Maple St', created: at(-12), updated: at(-12), blocks: [], rec: { no: '042', due: d(-3), moves: [{ id: 'x', who: 'Dana Cole', at: d(-12) }] } },
    { id: 's1', type: 'site', title: 'Site walk, 3rd floor', project: 'Maple St', created: at(-2), updated: at(-2), blocks: [{ id: 't', type: 'text', text: 'x' }] },
    { id: 'd2', type: 'journal', day: d(-2), title: '', created: at(-2), updated: at(-2), blocks: [], items: [{ id: 'j1', text: 'Delay: Rain (weather, 2 days) [[Maple St]]', indent: 0 }, { id: 'j2', text: 'TODO Call the [[Inspector]] back [[Maple St]]', indent: 0 }, { id: 'j3', text: 'Lobby tile is on site [[Maple St]]', indent: 0 }, { id: 'j4', text: 'Scaffold is up [[Maple St]]', indent: 0 }, { id: 'j5', text: 'Decision: Use option B (approved by Owner) [[Maple St]]', indent: 0 }, { id: 'j6', text: 'TODO Not this job [[Pier 9]]', indent: 0 }] },
    { id: 'p1', type: 'meeting', title: 'Kickoff', project: 'Pier 9', created: at(-4), updated: at(-4), meeting: { series: '', when: d(-4) + 'T09:00', attendees: [], actions: [A('z', 'Pier item', 'Dana Cole', -1)] }, blocks: [] },
    { id: 'g1', type: 'agenda', title: 'Pull plan #1', project: 'Pier 9', created: at(-1), updated: at(-1), meeting: { series: 'Pull plan', number: 1, when: d(6) + 'T09:00', attendees: who, actions: [] }, blocks: [{ id: 'g', type: 'text', head: 'Level 2', text: '' }] },
  ];
  const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); await new Promise((r) => { tx.oncomplete = r; }); db.close();
});
async function start(browser, o, at = '#/p/Maple%20St', set = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...(o.isMobile ? {} : { permissions: ['clipboard-read', 'clipboard-write'] }), ...o });
  await c.addInitScript((s) => { try { for (const [k, v] of Object.entries(s)) if (v !== null && localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, { ownerName: 'Sam Hill', backupRemind: 'off', ...set });
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => /localStorage/.test(e.message) || errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 9); await p.waitForTimeout(200);
  return { c, p, errs };
}
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(250); }, KEY = '#/brief/' + encodeURIComponent('maple st|oac meeting');
const part = (p, id) => p.$$eval(`#note-brief [data-card="${id}"] .pp-r`, (l) => l.map((x) => [...x.querySelectorAll('.pp-t, small, .pp-d')].map((y) => y.textContent).filter(Boolean).join(' | ')));
const hash = (p) => p.evaluate(() => decodeURIComponent(location.hash));

const parts = {
  async page(browser) {
    const { c, p, errs } = await start(browser, PC, KEY);
    ok((await p.textContent('#note-brief h1')) === 'OAC Meeting #15' && /^Tomorrow · .*10:00 AM · Site trailer/.test((await p.textContent('.br-when')).trim()), 'the next meeting: its number, when and where', await p.textContent('.br-when'));
    let l = await part(p, 'you'); ok(l.length === 3 && /^Send the crane dates \| 12\.02 · at 3 meetings so far \| 2 days late$/.test(l[0]) && /^Ask for the schedule of values \| .*Team meeting 🔒/.test(l[1]) && /^Call the Inspector back \| to-do · /.test(l[2]), 'You said you’d: your items on the project, late first, and your to-dos on it', l);
    l = await part(p, 'late'); ok(l.length === 2 && l.some((x) => /^Panel schedule \| Joe Ruiz · 12\.03 · at 3 meetings so far \| 4 days late$/.test(x)) && l.some((x) => /^Roof drain \| Dana Cole · RFI 042 \| 3 days late$/.test(x)), 'Late from others: action items and RFIs of this project only', l);
    l = await part(p, 'due'); ok(l.length === 1 && /^Brick mock-up <b> \| Dana Cole · 14\.01/.test(l[0]), 'Due by this meeting', l);
    l = await part(p, 'again'); ok(l.length === 1 && l[0] === 'Door hardware schedule | Cole Arch · 12.01 | 3 meetings', 'Keeps coming back: open at three meetings or more, and not said already', l);
    l = await part(p, 'fresh'); ok(/^New since #14, /.test(await p.textContent('[data-card="fresh"] h2')) && l.length === 7 && l.some((x) => /^Permit sign posted \| Closed · Joe Ruiz/.test(x)) && l.some((x) => /^Stair landing \| Answered · RFI 041/.test(x)) && l.some((x) => /^Site walk, 3rd floor \| Site visit/.test(x)) && l.some((x) => /^Rain \| Delay · Weather, 2 days/.test(x)) && l.some((x) => /^Use option B \| Decision · Owner/.test(x)) && l.some((x) => /^Lobby tile is on site \| Your notes · and 1 more line/.test(x)) && l.some((x) => /^Team meeting #3 \| 1 new item · 🔒 internal/.test(x)) && !l.some((x) => /Closed at the meeting/.test(x)), 'New since the last one: closed items, answers, visits, notes, decisions and delays', l);
    ok((await p.textContent('.br-who')) === 'Who comes Dana Cole (Cole Arch), Joe Ruiz (Apex)', 'who comes, but you', await p.textContent('.br-who'));
    if (OUT) await p.screenshot({ path: OUT + '/brief.png', fullPage: true });
    await p.click('[data-do="copy"]'); await p.waitForTimeout(150); const t = await p.evaluate(() => navigator.clipboard.readText()); ok(/^OAC Meeting #15 · Maple St · .*Site trailer\n\nYou said you’d\n• Send the crane dates — 12\.02 · at 3 meetings so far · 2 days late\n/.test(t) && /\n\nLate from others\n/.test(t) && /\nWho comes: Dana Cole/.test(t) && /Brick mock-up <b>/.test(t) && !/&lt;|<small/.test(t), 'copied as plain words', t);
    await p.click('[data-card="late"] .pp-r:has-text("Panel")'); await p.waitForTimeout(600); ok((await p.evaluate(() => window.__notesmith.current.id)) === 'm3' && await p.$eval('#note-brief', (x) => x.hidden), 'a tap opens it at the item'); await p.goBack(); await p.waitForTimeout(300); ok(/^#\/brief\//.test(await hash(p)) && (await part(p, 'you')).length === 3, 'and back');
    await p.click('[data-card="fresh"] .pp-r:has-text("Rain")'); await p.waitForTimeout(500); ok((await p.evaluate(() => window.__notesmith.current.id)) === 'd2', 'a delay: the day it’s on'); await p.goBack(); await p.waitForTimeout(300);
    await p.click('[data-do="agenda"]'); await p.waitForTimeout(500); const g = await p.evaluate(() => { const n = window.__notesmith.current; return n && [n.type, n.title]; }); ok((g && g[0] === 'agenda' && g[1] === 'OAC Meeting #15') || await p.$('dialog[open]'), '＋ Start the agenda', g);
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  /** A meeting that's not been held; one with no series; one that's gone; nobody's notebook. */
  async first(browser) {
    const { c, p, errs } = await start(browser, PC, '#/brief/' + encodeURIComponent('pier 9|pull plan'), { ownerName: null });
    ok((await p.textContent('#note-brief h1')) === 'Pull plan #1' && /In 6 days/.test(await p.textContent('.br-when')) && /New in the last two weeks/.test(await p.textContent('#note-brief')) && /Set my name/.test(await p.textContent('[data-card="you"]')), 'a first meeting, in a notebook with no name on it', await p.textContent('#note-brief'));
    ok(/^Pier item \| Dana Cole · 1 · Kickoff \| 1 day late$/.test((await part(p, 'late'))[0]) || /^Pier item \| Dana Cole · .*Kickoff/.test((await part(p, 'late'))[0]), 'what’s late from another meeting of the project', await part(p, 'late')); await p.click('[data-do="open"]'); await p.waitForTimeout(300); ok((await hash(p)) === '#/n/g1', 'Open the agenda');
    await go(p, '#/brief/' + encodeURIComponent('n:p1')); ok(await p.$('#note-brief h1'), 'a meeting on its own', await p.textContent('#note-brief')); await go(p, '#/brief/nothing'); ok(/isn’t here any more/.test(await p.textContent('#note-brief')), 'one that’s gone: it says so');
    await go(p, '#/p/Maple%20St'); ok(await p.$eval('#note-brief', (x) => x.hidden) && await p.isVisible('#note-proj h1'), 'away from it: the project shows'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async ways(browser) {
    const { c, p, errs } = await start(browser, PC);
    const at = async (sel, m) => { await p.click(sel); await p.waitForTimeout(300); ok((await hash(p)) === '#/brief/maple st|oac meeting' && await p.isVisible('#note-brief h1'), m, await hash(p)); };
    if (OUT) await p.screenshot({ path: OUT + '/brief-proj.png' }); await at('.br-go', 'from the project’s next meeting'); await go(p, '#/meetings'); if (OUT) await p.screenshot({ path: OUT + '/brief-meets.png' }); ok((await p.$$('.mt-brief')).length === 2, 'Meetings: on those of the coming week'); await at('.mt-brief[aria-label="Brief me: OAC Meeting"]', 'from Meetings');
    await go(p, '#/n/m3'); await p.click('#note-menu'); await at('.menu [data-v="brief"]', 'from a meeting’s ⋯'); await p.click('#new-day'); await p.waitForTimeout(400);
    ok(await p.$('.jn-brief') && /^👥 OAC Meeting #15 tomorrow at 10:00/.test(await p.textContent('.jn-brief')), 'Today says it’s tomorrow', await p.$$eval('.jn-brief', (l) => l.map((x) => x.textContent))); if (OUT) await p.screenshot({ path: OUT + '/brief-today.png' }); if (await p.$('.jn-brief')) await at('.jn-brief', 'from Today');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async live(browser) {
    const { c, p, errs } = await start(browser, PC, '#/n/m3');
    await p.click('.aif-toggle'); await p.click('.ai-row[data-ai="pan"] .ai-check'); await p.waitForTimeout(700);
    const a = await p.evaluate(() => window.__notesmith.current.meeting.actions.filter((x) => x.status === 'closed').map((x) => [x.text, x.shut])); ok(a.some((x) => x[0] === 'Panel schedule' && x[1] === new Date().toLocaleDateString('en-CA')), 'the day an item is closed is kept', a);
    await go(p, KEY); ok(!(await part(p, 'late')).some((x) => /Panel/.test(x)) && (await part(p, 'fresh')).some((x) => /^Panel schedule \| Closed · Joe Ruiz/.test(x)), 'closed: off Late, and new since', [await part(p, 'late'), await part(p, 'fresh')]);
    // Today: this project's of today and tomorrow, and another job's only when it's today
    const set = (id, k, h) => p.evaluate(async ([i, kk, hh]) => { const n = window.__notesmith.notes.find((x) => x.id === i), d = new Date(Date.now() + hh * 36e5 + kk * 864e5); n.meeting[n.type === 'agenda' ? 'when' : 'next'] = `${d.toLocaleDateString('en-CA')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }, [id, k, h]), strip = async () => { await go(p, KEY); await p.click('#new-day'); await p.waitForTimeout(300); return p.$$eval('.jn-brief', (l) => l.map((x) => x.textContent)); };
    await set('g1', 1, 0); let l = await strip(); ok(l.length === 1 && /OAC Meeting #15 tomorrow/.test(l[0]), 'another job’s, tomorrow: not on this one’s Today', l);
    const late = new Date().getHours() === 23; await set('g1', 0, late ? 0 : 0.5); l = await strip(); ok(l.length === 2 && /Pull plan #1, Pier 9 today at/.test(l[0]), 'today: there too, with the job’s name', l); await set('m3', 9, 0); l = await strip(); ok(l.length === 1 && !/OAC/.test(l[0]), 'next week’s isn’t', l);
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async touch(browser) {
    for (const [name, d] of [['phone', 'iPhone 13'], ['ipad', 'iPad Pro 11']]) {
      const { c, p, errs } = await start(browser, devices[d], KEY); ok(await p.isVisible('#note-brief h1') && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#note-scroll').scrollWidth <= document.querySelector('#note-scroll').clientWidth), `${name}: it fits`);
      if (OUT) await p.screenshot({ path: `${OUT}/brief-${name}.png` }); await p.evaluate(() => document.querySelector('#new-day').click()); await p.waitForTimeout(400); if (OUT) await p.screenshot({ path: `${OUT}/brief-today-${name}.png` }); await go(p, '#/meetings'); if (OUT) await p.screenshot({ path: `${OUT}/brief-meets-${name}.png` }); await go(p, '#/p/Maple%20St'); if (OUT) await p.screenshot({ path: `${OUT}/brief-proj-${name}.png` });
      ok(!errs.length, `${name}: no errors`, errs); await c.close();
    }
  },
};
(async () => {
  const want = process.argv.slice(2), browser = await chromium.launch();
  for (const k of Object.keys(parts)) if (!want.length || want.includes(k)) { console.log(k); try { await parts[k](browser); } catch (e) { ok(false, `${k}: ${e.message.split('\n').slice(0, 3).join(' ')}`); } }
  await browser.close(); console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
})();
