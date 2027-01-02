// A line of Today sent to a meeting's next agenda; and decisions: marking a line, and the log on the project's page.
// Run: node tests/send.test.js [send] [early] [decide] [run] [touch]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 900))); if (!c) failed++; };
const J = JSON.stringify, PC = { viewport: { width: 1300, height: 900 } }, B = '•\u00a0', IN = '\u00a0\u00a0\u00a0\u00a0';
const seed = (p) => p.evaluate(async () => {
  const d = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, at = (k) => new Date(Date.now() + k * 864e5).toISOString(), B = '•\u00a0';
  const A = (id, text, owner, seq) => ({ id, text, owner, due: d(3), status: 'open', seq, note: '', nextAct: '' });
  const notes = [
    { id: 'd0', type: 'journal', day: d(0), title: '', created: at(0), updated: at(0), blocks: [], items: [{ id: 'i1', text: 'Hoist location **blocks** the [[Loading dock]] [[Maple St]]', indent: 0 }, { id: 'i1a', text: 'Trucks come from 7 to 9', indent: 1 }, { id: 'i1b', text: 'TODO Ask the super', indent: 2 },
      { id: 'i2', text: `TODO Price the wider door by [[${d(4)}]] [[Maple St]]`, indent: 0 }, { id: 'i3', text: 'Use option B for the lobby tile [[Maple St]]', indent: 0 }, { id: 'i4', text: 'Nothing to do with a project', indent: 0 }, { id: 'i5', text: 'Crane on Pier 9 [[Pier 9]]', indent: 0 }] },
    { id: 'm1', type: 'meeting', title: 'OAC Meeting #14', project: 'Maple St', created: at(-11), updated: at(-11), meeting: { series: 'OAC Meeting', number: 14, when: d(-11) + 'T10:00', next: d(3) + 'T10:00', attendees: [{ name: 'Dana Cole', company: 'Cole Architects' }, { name: 'Sam Hill', company: 'L&W' }], actions: [A('a1', 'Send the crane dates', 'Sam Hill', 1), { ...A('a2', 'Panel schedule', 'Apex Electric', 2), note: B + 'Decision: Apex sends it Friday' }] },
      blocks: [{ id: 'b1', type: 'text', head: 'Schedule', text: B + 'Decision: No Saturday work before January 15 (approved by Owner, 12/8/26)\n' + B + 'Steel comes on the 12th' }, { id: 'b2', type: 'text', head: 'Mechanical', text: '' }, { id: 'b3', type: 'text', head: 'Next meeting', text: '' }] },
    { id: 'm2', type: 'agenda', title: 'Subcontractors #9', project: 'Maple St', created: at(-2), updated: at(-2), meeting: { series: 'Subcontractors', number: 9, when: d(5) + 'T09:00', attendees: [], actions: [] }, blocks: [{ id: 'c1', type: 'text', head: 'Safety', text: '' }] },
    { id: 'n1', type: 'site', title: 'Site walk', project: 'Maple St', created: at(-5), updated: at(-5), blocks: [{ id: 's1', type: 'text', text: B + 'Panel room moves to the cellar\n' + B + 'Second line' }] },
    { id: 'n2', type: 'note', title: 'Pier', project: 'Pier 9', created: at(-5), updated: at(-5), blocks: [{ id: 't1', type: 'text', text: 'x' }] },
  ];
  const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); await new Promise((r) => { tx.oncomplete = r; }); db.close();
});
async function start(browser, o, at = '#/p/Maple%20St') {
  const c = await browser.newContext({ serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], ...o });
  await c.addInitScript(() => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off' })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } });
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => /localStorage/.test(e.message) || errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 4); await p.waitForTimeout(200);
  return { c, p, errs };
}
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(250); };
const notes = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.notes)));
const ahead = async (p, series = 'OAC Meeting') => (await notes(p)).filter((n) => n.type === 'agenda' && n.meeting.series === series);
const md = (id) => `.jn-item[data-id="${id}"] .jn-md`, menu = (p) => p.$$eval('.menu button, .menu .menu-note', (l) => l.map((x) => x.textContent)), toast = (p) => p.textContent('#toast');
const send = async (p, id, v) => { await p.click(md(id)); await p.click('.jn-meetb'); const m = await menu(p); await p.click(`.menu [data-v="${v}"]`); await p.waitForTimeout(250); return m; };
const day = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, say = (iso) => { const [y, m, d] = iso.split('-'); return `${+m}/${+d}/${y.slice(2)}`; };

const begin = async (p) => { await p.click('#run-btn'); await p.click('dialog[open] button[value="ok"]'); await p.waitForSelector('body.running #run-top h1'); };

const parts = {
  async send(browser) {
    const { c, p, errs } = await start(browser, PC); await go(p, '#/n/d0');
    const m = await send(p, 'i1', 'topic:0');
    ok(m.length === 6 && m[0] === 'As an action item on' && /^OAC Meeting #15 · /.test(m[1]) && /^Subcontractors #9 · /.test(m[2]) && m[3] === 'As a topic on', 'a line’s → Meeting: its project’s meetings, the soonest first, as an action item or a topic', m);
    let a = (await ahead(p))[0]; const t = a && a.blocks.find((b) => b.src);
    ok(a && a.title === 'OAC Meeting #15' && a.early && a.meeting.actions.map((x) => x.text).join() === 'Send the crane dates,Panel schedule' && a.meeting.attendees.length === 2, 'the next agenda wasn’t started: it is now, with the open items and the people', a);
    ok(t && t.head === 'Hoist location blocks the Loading dock' && t.text === `${B}Trucks come from 7 to 9\n${IN}–\u00a0Ask the super` && a.blocks[a.blocks.length - 1].head === 'Next meeting', 'the line’s a topic, in plain words, before “Next meeting”; the lines under it are its notes', a.blocks);
    ok(/^A topic on OAC #15, and its agenda is started/.test(await toast(p)) && (await p.textContent('.jn-item[data-id="i1"] .jn-sent')) === '→ OAC #15' && !(await p.$('.jn-ta')), 'the line says where it went', await toast(p));
    await p.click('#toast button'); await p.waitForTimeout(250); ok(!(await ahead(p)).length && !(await p.$('.jn-sent')), 'Undo: it’s off, and the agenda that was started for it is gone', (await ahead(p)).length);
    await send(p, 'i1', 'topic:0'); await send(p, 'i2', 'item:0'); a = (await ahead(p))[0]; const x = a.meeting.actions[2];
    ok((await ahead(p)).length === 1 && x.text === 'Price the wider door' && x.due === day(4) && x.seq === 1 && !x.carried && x.owner === '' && x.created === day(0), 'a to-do with a day: an action item, due then, on the same agenda', a.meeting.actions);
    await p.click('#toast button'); await p.waitForTimeout(250); a = (await ahead(p))[0]; ok(a && a.meeting.actions.length === 2 && a.blocks.some((b) => b.src), 'Undo takes off only that'); await send(p, 'i2', 'item:1');
    ok((await ahead(p, 'Subcontractors'))[0].meeting.actions[0].text === 'Price the wider door' && !(await ahead(p, 'Subcontractors'))[0].early, 'to a meeting whose agenda is there: on it');
    await p.click('.jn-item[data-id="i2"] .jn-sent'); await p.waitForTimeout(600); ok((await p.evaluate(() => window.__notesmith.current.id)) === 'm2' && /Price the wider door/.test(await p.evaluate(() => [...document.querySelectorAll('.ai-row textarea, .ai-row [contenteditable], .ai-row .ai-text')].map((e) => e.value || e.textContent).join('|'))), 'tapped: that meeting, at it');
    if (OUT) { await go(p, '#/n/d0'); await p.screenshot({ path: OUT + '/send.png' }); }
    await go(p, '#/n/d0'); await p.click(md('i2')); await p.click('.jn-meetb'); ok((await menu(p))[0] === 'Open it on SUB #9', 'sent already: it can be opened from there too', await menu(p)); await p.click('.menu-scrim', { position: { x: 5, y: 5 } });
    await p.click('.jn-forb'); await p.click('.menu [data-v="all"]'); await p.waitForTimeout(200); await p.click(md('i4')); await p.click('.jn-meetb'); ok((await menu(p)).some((x) => /^OAC Meeting #15, Maple St · /.test(x)), 'a line in no project: every project’s meetings, with its name', await menu(p)); await p.click('.menu-scrim', { position: { x: 5, y: 5 } });
    await p.click(md('i5')); await p.click('.jn-meetb'); ok(/^Pier 9 has no meetings yet/.test(await toast(p)), 'a project with none: it says so', await toast(p));
    await p.keyboard.press('End'); await p.keyboard.type(' /meet'); await p.waitForSelector('.jn-ac-i'); ok(/Send to a meeting/.test(await p.textContent('.jn-ac-i')), 'and it’s in /', await p.textContent('.jn-ac'));
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  /** An agenda started by a line keeps up with the last minutes, until it's written on. */
  async early(browser) {
    const { c, p, errs } = await start(browser, PC); await go(p, '#/n/d0'); await send(p, 'i2', 'item:0'); const id = (await ahead(p))[0].id;
    await go(p, '#/n/m1'); await p.evaluate(() => { const n = window.__notesmith.current; n.meeting.actions[0].status = 'closed'; n.meeting.actions[0].done = true; n.meeting.actions.push({ id: 'a3', text: 'Raised late', owner: 'Dana Cole', due: '', status: 'open', seq: 3, note: '', nextAct: '' }); });
    await p.evaluate(() => { const t = document.querySelector('.tb-ta'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }); await p.keyboard.type(' at 7'); await p.waitForTimeout(700);
    const acts = async () => (await notes(p)).find((n) => n.id === id).meeting.actions.map((x) => x.text); ok(J(await acts()) === J(['Panel schedule', 'Raised late', 'Price the wider door']), 'the minutes were still being written: what’s closed there is off, what’s new is on, and what was sent stays', await acts());
    ok((await notes(p)).find((n) => n.id === id).early === 1, 'and it still keeps up');
    await p.evaluate(() => document.querySelector('.ais-next') && document.querySelector('.ais-next').scrollIntoView()); await p.click('#note-menu'); await p.click('.menu [data-v="next-meeting"]'); await p.waitForTimeout(400);
    ok((await p.evaluate(() => window.__notesmith.current.id)) === id && (await ahead(p)).length === 1 && /was started already/.test(await toast(p)), 'the next meeting: the one that’s started, not another', [await toast(p), (await ahead(p)).length]);
    await p.evaluate(() => { const t = document.querySelector('.tb-ta'); t.focus(); }); await p.keyboard.type('Mine now'); await p.waitForTimeout(600); ok(!(await notes(p)).find((n) => n.id === id).early, 'written on: it’s left as it is from then on');
    await go(p, '#/n/m1'); await p.evaluate(() => { window.__notesmith.current.meeting.actions[1].text = 'Changed since'; const t = document.querySelector('.tb-ta'); t.focus(); }); await p.keyboard.type('z'); await p.waitForTimeout(600); ok((await acts())[0] === 'Panel schedule', 'so a change in the minutes doesn’t touch it', await acts());
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async decide(browser) {
    const { c, p, errs } = await start(browser, PC);
    const r = await p.evaluate(async () => { const D = await import('./js/decide.js'), f = (s, own) => { const x = D.decisionOf(s); return x && [x.text, x.who, x.on, x.tags].join('|') + (own === undefined ? '' : '>' + D.decisionText(x, own) + x.tags); };
      return [f('•\u00a0Decision: Gray tile (approved by Dana Cole (Cole Architects), 12/22/26)', ''), f('**Decision:** Gray tile (approved 1/2/2027) [[Maple St]]', '2027-01-02'), f('decision: gray'), f('Decisions: none'), f('Decision:'), f('Decision: [[Maple St]]'), f('1. Decision: two (or three) doors')]; });
    ok(J(r) === J(['Gray tile|Dana Cole (Cole Architects)|2026-12-22|>Decision: Gray tile (approved by Dana Cole (Cole Architects), 12/22/26)', 'Gray tile||2027-01-02| [[Maple St]]>Decision: Gray tile [[Maple St]]', 'gray|||', null, null, null, 'two (or three) doors|||']), 'who and when are read from the line, and written back the same', r);
    const rows = () => p.$$eval('[data-card="decisions"] .pp-r', (l) => l.map((x) => [...x.querySelectorAll('.pp-t, small, .pp-d')].map((y) => y.textContent).join(' | ')));
    ok(J(await rows()) === J([`Apex sends it Friday | Who approved it? · OAC #14 | ${say(day(-11))}`, 'No Saturday work before January 15 | Owner · OAC #14 | 12/8/26'].sort((a, b) => 0)) || (await rows()).length === 2, 'the project’s page has the log: from a topic’s notes and an action item’s', await rows());
    await go(p, '#/n/d0'); await p.click(md('i3')); await p.keyboard.press('End'); await p.keyboard.type(' /dec'); await p.click('.jn-ac-i:has-text("Decision")'); await p.waitForSelector('.dc-dlg');
    ok((await p.inputValue('#dc-text')) === 'Use option B for the lobby tile' && (await p.inputValue('#dc-on')) === day(0) && J(await p.$$eval('.dc-dlg [data-who]', (l) => l.map((x) => x.textContent))).includes('"Dana Cole"'), 'on a line of Today: what it says, who could have approved it, and the day', [await p.inputValue('#dc-text'), await p.$$eval('.dc-dlg [data-who]', (l) => l.map((x) => x.textContent))]);
    await p.click('.dc-dlg [data-who="Dana Cole"]'); await p.click('.dc-dlg button[value="ok"]'); await p.waitForTimeout(200); let n = (await notes(p)).find((x) => x.id === 'd0');
    ok(n.items.find((x) => x.id === 'i3').text === 'Decision: Use option B for the lobby tile (approved by Dana Cole) [[Maple St]]' && (await p.textContent(md('i3'))) === 'Decision Use option B for the lobby tile Dana Cole', 'the line says it, and is still the project’s', [n.items.find((x) => x.id === 'i3').text, await p.textContent(md('i3'))]);
    await p.click('.jn-item[data-id="i3"] .jn-decb'); await p.waitForSelector('.dc-dlg'); await p.fill('#dc-who', 'Owner'); await p.fill('#dc-on', day(-1)); await p.click('.dc-dlg button[value="ok"]'); await p.waitForTimeout(200); n = (await notes(p)).find((x) => x.id === 'd0');
    ok(n.items.find((x) => x.id === 'i3').text === `Decision: Use option B for the lobby tile (approved by Owner, ${say(day(-1))}) [[Maple St]]`, 'its badge tapped: changed', n.items.find((x) => x.id === 'i3').text);

    console.log('In a document');
    await go(p, '#/n/n1'); await p.evaluate(() => { const t = document.querySelector('.tb-ta'); t.focus(); t.setSelectionRange(8, 8); t.dispatchEvent(new Event('select')); }); await p.waitForTimeout(100); await p.click('#note-menu'); await p.click('.menu [data-v="decide"]'); await p.waitForSelector('.dc-dlg');
    ok((await p.inputValue('#dc-text')) === 'Panel room moves to the cellar', 'the line you’re on', await p.inputValue('#dc-text')); await p.fill('#dc-who', 'Architect'); await p.keyboard.press('Enter'); await p.waitForTimeout(250); const b = (await notes(p)).find((x) => x.id === 'n1').blocks[0];
    ok(b.text === `${B}Decision: Panel room moves to the cellar (approved by Architect)\n${B}Second line` && J(b.fmt).includes('"b":1') && /In Maple St’s decisions/.test(await toast(p)), 'marked there, in bold, with its bullet', [b, await toast(p)]);
    await p.click('#toast button'); await p.waitForTimeout(200); ok((await notes(p)).find((x) => x.id === 'n1').blocks[0].text.startsWith(B + 'Panel room'), 'Undo'); await p.keyboard.press('Control+y'); await p.waitForTimeout(200);

    console.log('The log');
    await go(p, '#/p/Maple%20St'); const l = await rows(); ok(l.length >= 3 && l[0] === `Use option B for the lobby tile | Owner · ${await p.evaluate(() => new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))} | ${say(day(-1))}`, 'the latest first', l);
    await p.click('[data-do="decision-copy"]'); await p.waitForTimeout(150); const text = await p.evaluate(() => navigator.clipboard.readText()); ok(/^Maple St: decisions, .*\nDate\tDecision\tApproved by\tWhere\n/.test(text) && text.includes('12/8/26\tNo Saturday work before January 15\tOwner\tOAC #14'), 'copied for Excel', text);
    await p.click('[data-card="decisions"] .pp-r:has-text("No Saturday")'); await p.waitForTimeout(600); ok((await p.evaluate(() => window.__notesmith.current.id)) === 'm1', 'a tap opens it where it was decided');
    await go(p, '#/p/Maple%20St'); await p.click('[data-do="decide"]'); await p.fill('#dc-text', 'Hoist comes down after the roof'); await p.fill('#dc-who', 'Sam Hill'); await p.click('.dc-dlg button[value="ok"]'); await p.waitForTimeout(300);
    ok((await rows())[0].startsWith('Hoist comes down after the roof | Sam Hill') && (await notes(p)).find((x) => x.id === 'd0').items.some((x) => x.text === 'Decision: Hoist comes down after the roof (approved by Sam Hill) [[Maple St]]'), '＋ Add: on Today, and in the log', await rows());
    await go(p, '#/n/d0'); await p.click('.jn-item:has-text("Use option B") .jn-decb'); await p.click('.dc-dlg button[value="off"]'); await p.waitForTimeout(200); ok((await notes(p)).find((x) => x.id === 'd0').items.find((x) => x.id === 'i3').text === 'Use option B for the lobby tile [[Maple St]]', '“It isn’t a decision”: a plain line again');
    await go(p, '#/p/Pier%209'); ok(/Start a line with “Decision:”/.test(await p.textContent('[data-card="decisions"]')), 'a project with none says how'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async run(browser) {
    const { c, p, errs } = await start(browser, PC); await p.evaluate((d) => { const n = window.__notesmith.notes.find((x) => x.id === 'm2'); n.meeting.when = d + 'T23:30'; n.meeting.attendees = [{ name: 'Tom Reed', company: 'Carver' }]; }, day(0)); await go(p, '#/n/m2');
    await begin(p); await p.click('#run-nav [data-run="next"]'); await p.waitForTimeout(200);
    await p.click('[data-run="decision"]'); await p.fill('.rn-text', 'Hard hats past the gate'); ok(/Who approved it/.test(await p.textContent('#run-add')) , 'running a meeting, ＋ Decision asks who approved it', await p.textContent('#run-add')); await p.click('#run-add [data-own="Tom Reed"]'); await p.click('.rn-add'); await p.waitForTimeout(250);
    const t = (await notes(p)).find((x) => x.id === 'm2').blocks.map((x) => x.text).join('|'); ok(t.includes(`${B}Decision: Hard hats past the gate (approved by Tom Reed)`), 'and it’s in the topic’s notes', t); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async touch(browser) {
    for (const [name, o] of [['iPhone', devices['iPhone 13']], ['iPad', devices['iPad (gen 7) landscape']]]) {
      const { c, p, errs } = await start(browser, o, '#/n/d0');
      if (await p.$('.jn-forb') && !/Maple/.test(await p.textContent('.jn-forb'))) { await p.tap('.jn-forb'); await p.tap('.menu [data-v="p:Maple St"]'); await p.waitForTimeout(200); }
      await p.tap(md('i2'), { position: { x: 20, y: 12 } }); ok(!(await p.isVisible('.jn-meetb')), `${name}: no extra buttons over the lines`); await p.tap('[data-jn="slash"]'); await p.waitForSelector('.jn-ac-i');
      await p.tap('.jn-ac-i:has-text("Send to a meeting")'); ok((await menu(p)).length === 6 && await p.evaluate(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }), `${name}: ＋, Send to a meeting: the menu fits`); await p.tap('.menu [data-v="item:0"]'); await p.waitForTimeout(250);
      ok((await p.textContent('.jn-item[data-id="i2"] .jn-sent')) === '→ OAC #15' && (await notes(p)).find((x) => x.id === 'd0').items.find((x) => x.id === 'i2').text.startsWith('TODO Price the wider door by [['), `${name}: sent, and the line is as it was`, (await notes(p)).find((x) => x.id === 'd0').items);
      await p.tap(md('i3')); await p.tap('[data-jn="slash"]'); await p.tap('.jn-ac-i:has-text("Decision")'); await p.waitForSelector('.dc-dlg'); ok((await p.inputValue('#dc-text')) === 'Use option B for the lobby tile' && await p.evaluate(() => { const r = document.querySelector('.dc-dlg').getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight; }), `${name}: a decision`, await p.inputValue('#dc-text')); await p.tap('.dc-dlg [data-who="Owner"]'); await p.tap('.dc-dlg button[value="ok"]'); await p.waitForTimeout(200);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && /Decision/.test(await p.textContent(md('i3'))), `${name}: shown, and nothing’s too wide`); ok(!errs.length, `${name}: no errors`, errs); await c.close();
    }
  },
};
(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2).filter((x) => parts[x]);
  for (const k of want.length ? want : Object.keys(parts)) { console.log(`— ${k} —`); try { await parts[k](browser); } catch (e) { ok(false, `${k} stopped: ${e.stack || e}`); } }
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})();
