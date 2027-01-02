// What was said in a recording, and what was written while it was made: under its player, in search, on every device.
// (Typing it out is done by the Windows program: tests/program.test.js.)
// Run: node tests/said.test.js [lines] [box] [who] [live] [write] [touch] [sync]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 900))); if (!c) failed++; };
const J = JSON.stringify, PC = { viewport: { width: 1300, height: 900 } };
const WORDS = [[1.3, 'Okay, let’s get started.'], [7.4, 'The boiler room door is too small for the Lutchen Bar units.'], [14, 'We’ll price the wider door by Wednesday.'], [22.9, 'The Lutchen Bar flue goes up the north shaft.'], [37.7, 'Who is ordering the rebar?']];

/** A day, a page and minutes, each with a recording (a real sound, 48 seconds). */
const seed = (p, words) => p.evaluate(async (words) => {
  const day = new Date().toLocaleDateString('en-CA'), at = new Date(Date.now() - 36e5).toISOString(), rate = 8000, n = rate * 48, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (i, s) => [...s].forEach((c, k) => b.setUint8(i + k, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.sin(i / 6) * 300, true);
  const blob = new Blob([b.buffer], { type: 'audio/wav' }), rec = (id) => ({ id, kind: 'file', blob, name: `${id}.wav`, type: 'audio/wav', size: blob.size });
  const notes = [
    { id: 'd0', type: 'journal', day, title: '', created: at, updated: at, blocks: [], items: [{ id: 'i1', text: 'Door too small [[Maple St]]', indent: 0 }, { id: 'i2', text: 'TODO Price it [[Maple St]]', indent: 0 }, { id: 'i3', text: '[Recording 2:10 PM · 0:48](sound:r1) [[Maple St]]', indent: 0 }, { id: 'i4', text: 'Written later [[Maple St]]', indent: 0 }],
      said: { r1: { words, at, wrote: [[12, 'i:i1', 'Door too small [[Maple St]]'], [16, 'i:i2', 'Price it [[Maple St]]']] } } },
    { id: 'm1', type: 'meeting', title: 'OAC Meeting #15', project: 'Maple St', created: at, updated: at, meeting: { when: `${day}T10:00`, series: '', attendees: [], dropped: [], purpose: '', location: '', actions: [] },
      blocks: [{ id: 'b1', type: 'text', head: 'Mechanical', text: '•\u00a0Door too small\n•\u00a0Not in the recording' }, { id: 'b2', type: 'text', head: 'Schedule', text: '' }, { id: 'b3', type: 'file', media: 'r2', name: 'OAC – recording.wav', view: 's', ms: 48000 }, { id: 'b4', type: 'text', text: '' }], said: { r2: { words, at, wrote: [[12, 't:b1', 'Door too small']] } } },
    { id: 'p1', type: 'page', title: 'Boiler', project: 'Maple St', created: at, updated: at, blocks: [], items: [{ id: 'q1', text: 'Lochinvar, 399 MBH', indent: 0 }] },
  ];
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['notes', 'media'], 'readwrite');
  for (const x of notes) tx.objectStore('notes').put(x);
  for (const x of ['r1', 'r2']) tx.objectStore('media').put(rec(x));
  await new Promise((res) => { tx.oncomplete = res; }); db.close();
}, words);
async function start(browser, o, { prefs = {}, seeded = true, at = '' } = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', permissions: ['microphone', 'clipboard-read', 'clipboard-write'], ...o });
  await c.addInitScript((prefs) => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', ...prefs })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, prefs);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => /localStorage/.test(e.message) || errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith);
  if (seeded) { await seed(p, WORDS); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 2); }
  return { c, p, errs };
}
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(200); };
const note = (p, id) => p.evaluate((id) => JSON.parse(JSON.stringify(window.__notesmith.notes.find((n) => n.id === id))), id);
const lines = (p) => p.$$eval('.sd-l', (l) => l.map((x) => x.textContent));
const now = (p, sel = 'audio') => p.evaluate((s) => { const a = document.querySelector(s); return { at: a.currentTime, on: !a.paused }; }, sel);
const ahead = (p, s) => p.evaluate((s) => { const was = window.__now || Date.now; window.__now = was; window.__by = (window.__by || 0) + s * 1000; Date.now = () => was() + window.__by; }, s);      // (time goes by)

const parts = {
  /** Writing next to a recording: it's never written in, and nothing is lost. */
  async write(browser) {
    for (const [name, o] of [['iPhone', devices['iPhone 13']], ['computer', PC]]) {
      const { c, p, errs } = await start(browser, o, { prefs: { lastProject: 'Maple St' }, at: '#/n/d0' }), phone = name === 'iPhone', tap = (s) => (phone ? p.tap(s) : p.click(s)), has = (sel) => `.jn-items .jn-item${sel}`;
      const T = () => note(p, 'd0').then((n) => n.items.map((x) => '-'.repeat(x.indent) + x.text.replace(/\[Recording[^\]]*\]\(sound:[\w-]+\)/, '🎙'))), M = ' [[Maple St]]', seen = () => p.$$eval('.jn-items .jn-item', (l) => l.map((x) => (x.querySelector('.jn-ta') ? '▌' + x.querySelector('.jn-ta').value : x.querySelector('.jn-sound') ? '🎙' : x.querySelector('.jn-md').textContent)));
      const base = ['Door too small' + M, 'TODO Price it' + M, '🎙' + M, 'Written later' + M], wait = () => p.waitForTimeout(120); await p.waitForSelector(has(' .jn-sound'));
      await p.locator(has(':has(.jn-sound) .jn-dot')).click(); await wait(); ok(J(await seen()) === J(['Door too small', 'Price it', '🎙', '▌', 'Written later']), `${name}: a tap by a recording starts a line under it`, await seen());
      await p.keyboard.type('Ask for'); await p.keyboard.press('Enter'); await p.keyboard.type('the wider door'); await wait(); ok(J(await T()) === J([...base.slice(0, 3), 'Ask for' + M, 'the wider door' + M, base[3]]), `${name}: Enter goes on to the next`, await T());
      await p.evaluate(() => document.activeElement.setSelectionRange(0, 0)); await p.keyboard.press('ArrowUp'); await p.evaluate(() => document.activeElement.setSelectionRange(0, 0)); await p.keyboard.press('Backspace'); await wait(); ok(J(await T()) === J([...base.slice(0, 3), 'Ask for' + M, 'the wider door' + M, base[3]]) && J((await seen())[3]) === J('▌Ask for'), `${name}: Backspace at its start doesn't eat into the recording`, [await T(), await seen()]);
      await p.keyboard.press('ArrowUp'); await wait(); ok((await seen())[1].startsWith('▌TODO Price'), `${name}: ↑ goes past the recording, to the line over it`, await seen()); await p.keyboard.press('End'); await p.keyboard.press('ArrowDown'); await wait(); ok((await seen())[3] === '▌Ask for', `${name}: and ↓ back`, await seen());
      await p.evaluate(() => document.activeElement.blur()); await tap('.jn-smore'); await p.waitForSelector('.menu'); await tap('.menu [data-v="up"]'); await wait(); ok((await T())[1] === '🎙' + M && (await seen())[1] === '🎙', `${name}: its ⋯ moves it`, await T()); await tap('.jn-smore'); await tap('.menu [data-v="down"]'); await wait();
      // deleted: all of its line goes, and Enter makes lines there as anywhere
      await p.evaluate(() => { const t = document.querySelector('#toast'); t.innerHTML = '<span>Recording saved here: tap ▶ to play it</span>'; t.hidden = false; }); await tap('.jn-smore'); await p.waitForSelector('.menu'); await wait(); ok(await p.evaluate(() => { const r = document.querySelector('.menu [data-v="del"]').getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 3, r.top + r.height / 2).closest('.menu'); }), `${name}: a message isn't in the way of Delete`); await tap('.menu [data-v="del"]'); await wait();
      ok(J(await T()) === J([base[0], base[1], 'Ask for' + M, 'the wider door' + M, base[3]]) && !(await seen()).some((x) => /Maple/.test(x)), `${name}: deleted, nothing of its line is left`, [await T(), await seen()]); await p.locator(has(':last-child .jn-md')).click(); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('My note'); await p.keyboard.press('Enter'); await p.keyboard.type('Another'); await wait(); ok(J((await T()).slice(-3)) === J([base[3], 'My note' + M, 'Another' + M]) && !(await p.$('.jn-ac:not([hidden])')), `${name}: notes written after it, with Enter, are all there`, await T());
      ok(await p.evaluate(() => document.querySelector('#toast').hidden), `${name}: “Recording deleted · Undo” is gone once you write: it would undo that`); await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(700); await p.goto('about:blank'); await p.goto(URL_ + '#/n/d0'); await p.waitForSelector(has('')); await wait(); ok((await T()).slice(-1)[0] === 'Another' + M, `${name}: and after it's opened again`, await T()); ok(!errs.length, `${name}: no errors`, errs); await c.close();
    }
    {          // the only thing on the day; what was under it; a line it left before this was put right
      const { c, p, errs } = await start(browser, PC, { prefs: { lastProject: 'Maple St' }, at: '#/n/d0' }), put = (items) => p.evaluate((items) => { const n = window.__notesmith.notes.find((x) => x.id === 'd0'); n.items = items; }, items), T = () => note(p, 'd0').then((n) => n.items.map((x) => '-'.repeat(x.indent) + x.text)), del = async () => { await p.click('.jn-smore'); await p.click('.menu [data-v="del"]'); await p.waitForTimeout(120); }, again = async (items) => { await put(items); await go(p, '#/pages'); await go(p, '#/n/d0'); };
      await again([{ id: 'a', text: '[Recording](sound:r1) [[Maple St]]', indent: 0 }]); await del(); ok(J(await T()) === J(['']), 'the only thing on the day: an empty line is left', await T());
      await again([{ id: 'z', text: 'Theirs [[Pier 9]]', indent: 0 }, { id: 'a', text: '[Recording](sound:r1) [[Maple St]]', indent: 0 }, { id: 'b', text: 'TODO Order it', indent: 1 }, { id: 'c', text: 'From Ray', indent: 2 }]); await del(); ok(J(await T()) === J(['Theirs [[Pier 9]]', 'TODO Order it [[Maple St]]', '-From Ray']), 'what was under it stays, in the same project', await T());
      await again([{ id: 'a', text: 'Call [[Maple St]]', indent: 0 }, { id: 'b', text: '[[Maple St]]', indent: 0 }]); await p.click('.jn-items .jn-item:last-child .jn-md'); await p.keyboard.type('My note'); await p.keyboard.press('Enter'); await p.keyboard.type('Two'); await p.waitForTimeout(100); ok(J(await T()) === J(['Call [[Maple St]]', 'My note [[Maple St]]', 'Two [[Maple St]]']), 'a name left on a line by itself is an empty line to write on', await T()); ok(!errs.length, 'no errors', errs); await c.close();
    }
    {          // typing with no pause in it, and the app closed on a sudden
      const { c, p } = await start(browser, PC, { prefs: { lastProject: 'Maple St' }, at: '#/n/d0' }); await p.click('.jn-items .jn-item:last-child .jn-md'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); for (let t = Date.now(); Date.now() - t < 3600;) { await p.keyboard.type('on '); await p.waitForTimeout(60); }
      const kept = await p.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), n = await new Promise((r) => { const q = db.transaction('notes').objectStore('notes').get('d0'); q.onsuccess = () => r(q.result); }); return n.items[n.items.length - 1].text; }); ok(/^(on ){8}/.test(kept), 'typing without a pause is saved as it goes', kept); await c.close();
    }
    {          // stopped while a line is being written
      const { c, p } = await start(browser, devices['iPhone 13'], { prefs: { lastProject: 'Maple St' }, at: '#/n/d0' }); await p.tap('#rec-top'); await p.waitForSelector('#rec-bar'); await p.tap('.jn-newline'); await p.keyboard.type('While it records'); await p.keyboard.press('Enter'); await p.evaluate(() => document.querySelector('.rec-stop').click()); await p.waitForFunction(() => document.querySelectorAll('.jn-sound').length === 2); await p.waitForTimeout(150); await p.keyboard.type('And on'); await p.waitForTimeout(100);
      const l = (await note(p, 'd0')).items.map((x) => x.text.replace(/\[Recording[^\]]*\]\(sound:[\w-]+\)/, '🎙')); ok(J(l.slice(-3)) === J(['While it records [[Maple St]]', '🎙 [[Maple St]]', 'And on [[Maple St]]']), 'it’s put over the line you’re on, and you go on writing', l); await c.close();
    }
  },
  /** Which line was written when, as a document is changed (no page needed: js/said.js by itself). */
  async lines(browser) {
    const { c, p } = await start(browser, PC, { seeded: false });
    const r = await p.evaluate(async () => {
      const SD = await import('./js/said.js'), S = await import('./js/sync.js'), T = (text, more = {}) => ({ blocks: [{ id: 'b', type: 'text', text }], ...more }), at = (m) => (m.all().live || m.all().r || []).map((x) => `${x[0]} ${x[2]}`), out = {};
      let m = new SD.Moments(T('•\u00a0Old line\n•\u00a0Agenda: door'));
      m.update(T('•\u00a0Old line\n•\u00a0Agenda: door\n•\u00a0F'), 10); m.update(T('•\u00a0Old line\n•\u00a0Agenda: door\n•\u00a0Flue is long'), 12); out.typed = at(m);
      m.update(T('•\u00a0Old line\n•\u00a0Agenda: door is 36 in\n•\u00a0Flue is long'), 20); out.added = at(m);
      m.update(T('•\u00a0Old line\n•\u00a0New one\n•\u00a0Agenda: door is 36 in\n•\u00a0Flue is long'), 30); out.between = at(m);
      m.update(T('•\u00a0Flue is long\n•\u00a0New one\n•\u00a0Agenda: door is 36 in\n•\u00a0Old line'), 40); out.moved = at(m);
      m.update(T('•\u00a0New one\n•\u00a0Agenda: door is 36 in\n•\u00a0Old line'), 50); m.update(T('•\u00a0Flue is long\n•\u00a0New one\n•\u00a0Agenda: door is 36 in\n•\u00a0Old line'), 60); out.undone = at(m);
      m.update({ blocks: [{ id: 'b', type: 'text', text: '•\u00a0Flue is long' }, { id: 'f', type: 'file' }, { id: 'z', type: 'text', text: '•\u00a0New one\n•\u00a0Agenda: door is 36 in\n•\u00a0Old line' }] }); out.split = at(m);
      m.update(T('•\u00a0Flue is long\n•\u00a0\n•\u00a0Agenda: door is 36 in\n•\u00a0Old line')); out.blank = at(m);
      // the day after: read back, and changed
      const said = { r: { wrote: [[12, 't:b', 'Flue is long'], [30, 'a:x', 'Order rebar'], [33, 'b:i', 'Handwriting'], [41, 't:b', 'Gone by now']] } };
      const doc = (text, act) => ({ said, blocks: [{ id: 'b', type: 'text', text }, { id: 'i', type: 'ink', strokes: [1], recognized: '' }], meeting: { actions: [{ id: 'x', text: act, note: '', nextAct: '' }] } });
      m = new SD.Moments(doc('•\u00a0Flue is long', 'Order rebar')); out.back = at(m); out.one = [m.at('t:b', 0), m.at('a:x'), m.at('t:b', 5)];
      m.update(doc('•\u00a0First\n•\u00a0Flue is long, 40 ft', 'Order the rebar for level 3')); out.later = at(m); out.two = m.at('t:b', 1);
      const ink = (k) => ({ blocks: [{ id: 'i', type: 'ink', strokes: Array(k).fill(1) }, ...(k > 3 ? [{ id: 'p', type: 'photo', desc: '' }] : [])] });
      m = new SD.Moments(ink(0)); m.update(ink(2), 5); m.update(ink(4), 9); out.ink = at(m);
      out.words = [SD.changedWords('The Lutchen Bar units.', 'The Lochinvar units.'), SD.changedWords('one two', 'one two')];
      // put together from two devices
      const D = (said, t = 'x') => ({ title: '', folder: '', items: [{ id: 'a', text: t, indent: 0 }], ...(said ? { said } : {}) }), W = { words: [[1, 'hi']], at: 'b' };
      const base = D({ r: { wrote: [[3, 'i:a', 'x']] } });
      out.merge = [S.merge(base, D({ r: { wrote: [[3, 'i:a', 'x']] } }, 'y'), D({ r: { wrote: [[3, 'i:a', 'x']], ...W } }), true).said, S.merge(D({ r: W }), D({ r: W }), D(null, 'z'), false).said, S.merge(D({ r: W }), D({ r: {} }), D({ r: W }), true).said, 'said' in S.content({ items: [] })];
      return out;
    });
    ok(J(r.typed) === J(['10 Flue is long']), 'a line typed while recording: when it was begun', r.typed);
    ok(J(r.added) === J(['10 Flue is long', '20 Agenda: door is 36 in']), 'an agenda’s line added to: then', r.added);
    ok(J(r.between) === J(['10 Flue is long', '20 Agenda: door is 36 in', '30 New one']), 'one put between others: only it is new', r.between);
    ok(J(r.moved) === J(r.between) && J(r.undone) === J(r.between), 'lines moved, and one taken out and put back, keep their times', [r.moved, r.undone]);
    ok(J(r.split) === J(r.between), 'a recording put between them: they keep their times', r.split);
    ok(J(r.blank) === J(['10 Flue is long', '20 Agenda: door is 36 in']), 'one that’s emptied has none', r.blank);
    ok(J(r.back) === J(['12 Flue is long', '30 Order rebar', '33 Handwriting']) && r.one[0].sec === 12 && r.one[1].sec === 30 && !r.one[2], 'read back another day: each at its line', [r.back, r.one]);
    ok(J(r.later) === J(['12 Flue is long, 40 ft', '30 Order the rebar for level 3', '33 Handwriting']) && r.two.sec === 12, 'changed since: still its time, and no new ones', r.later);
    ok(J(r.ink) === J(['5 Handwriting', '9 Photo']), 'handwriting and photos have theirs', r.ink);
    ok(J(r.words) === J([['Lutchen Bar', 'Lochinvar'], ['', '']]), 'what’s different between two lines, in words', r.words);
    ok(r.merge[0].r.words && r.merge[0].r.wrote.length === 1 && r.merge[1].r.words && !r.merge[2].r.words && !r.merge[3], 'two devices’ versions: the words come in, an older Notesmith doesn’t lose them, deleted ones go', r.merge);
    await c.close();
  },
  async box(browser) {
    const { c, p, errs } = await start(browser, PC, { at: '#/n/d0' });
    await p.waitForSelector('.sd-top');
    ok(/What was said“Okay, let’s get started\.”/.test(await p.textContent('.sd-top')) && !(await p.$('.sd-list')), 'under a recording: what was said, folded, with how it begins', await p.textContent('.sd'));
    ok(J(await p.$$eval('.jn-mom', (l) => l.map((x) => x.textContent))) === J(['▶ 0:12', '▶ 0:16']), 'the lines written while recording have their times; the others don’t', await p.$$eval('.jn-mom', (l) => l.map((x) => x.textContent)));
    await p.click('.sd-top');
    ok(J(await lines(p)) === J(['0:01Okay, let’s get started.', '0:07The boiler room door is too small for the Lutchen Bar units.', '0:12✎ Door too small', '0:14We’ll price the wider door by Wednesday.', '0:16✎ Price it', '0:22The Lutchen Bar flue goes up the north shaft.', '0:37Who is ordering the rebar?']), 'opened: each line with its time, and what you wrote among them (without the project’s name)', await lines(p));
    await p.click('.sd-l >> nth=5'); await p.waitForTimeout(500);
    let a = await now(p); ok(a.on && a.at > 22.8 && a.at < 25, 'a line tapped: it plays from there', a);
    ok((await p.textContent('.sd-l.now')).startsWith('0:22') && !(await p.$('.jn-ta')), 'the line being said is marked, and the page isn’t being edited');
    await p.click('.sd-l >> nth=5'); ok(!(await now(p)).on, 'tapped again: it stops');
    await p.click('.jn-mom >> nth=1'); await p.waitForTimeout(300); a = await now(p); ok(a.on && a.at > 10.9 && a.at < 13, '▶ by a line you wrote: from a few seconds before', a);
    await p.click('.jn-mom >> nth=1'); ok(!(await now(p)).on, 'again: it stops');
    if (OUT) await p.screenshot({ path: OUT + '/said-day.png' });

    console.log('What a line can become');
    await p.click('.sd-l >> nth=6'); const y = await p.evaluate(() => document.querySelector('.sd').getBoundingClientRect().top);
    await p.click('.sd [data-do="todo"]'); await p.waitForTimeout(150);
    let n = await note(p, 'd0'); ok(n.items[3].text === 'TODO Who is ordering the rebar?' && n.items[3].indent === 1, 'on a day: a to-do, under the recording', n.items.map((x) => x.text));
    ok((await p.$('.sd-list')) && Math.abs((await p.evaluate(() => document.querySelector('.sd').getBoundingClientRect().top)) - y) < 2, 'and the list is still open, where it was');
    await p.click('#toast button'); await p.waitForTimeout(100); n = await note(p, 'd0'); ok(n.items.length === 4, 'Undo', n.items.length);
    await p.click('.sd-l >> nth=1'); await p.click('.sd [data-do="more"]'); await p.click('.menu [data-v="fix"]');
    await p.fill('#fx-text', 'The boiler room door is too small for the Lochinvar units.'); await p.click('.dlg button[value="ok"]'); await p.waitForTimeout(150);
    n = await note(p, 'd0'); ok(n.said.r1.words[1][1].includes('Lochinvar units') && n.said.r1.words[3][1] === 'The Lochinvar flue goes up the north shaft.' && /in 1 other line$/.test((await p.textContent('#toast')).replace(/ +$/, '')), 'a name that wasn’t heard right: fixed there, and where it was said again', [n.said.r1.words, await p.textContent('#toast')]);
    ok(n.said.r1.wrote.length === 2, 'what was written keeps its times');
    await p.click('.sd [data-do="more"]'); await p.click('.menu [data-v="copyall"]'); await p.waitForTimeout(100);
    ok(/^0:01 {2}Okay, let’s get started\.\n0:07 {2}The boiler/.test(await p.evaluate(() => navigator.clipboard.readText())), 'all of it copied, with the times');

    console.log('In minutes');
    await go(p, '#/n/m1'); await p.waitForSelector('.blk-file .sd-top'); await p.click('.blk-file .sd-top'); await p.click('.sd-l >> nth=5'); const top = () => p.evaluate(() => document.querySelector('.sd').getBoundingClientRect().top), y2 = await top();
    await p.click('.sd [data-do="item"]'); await p.waitForTimeout(200); n = await note(p, 'm1');
    ok(n.meeting.actions.length === 1 && n.meeting.actions[0].text === 'Who is ordering the rebar?' && n.meeting.actions[0].seq === 1 && Math.abs((await top()) - y2) < 2, '＋ Action item: added with the next number, and the page stays put', [n.meeting.actions, await top(), y2]);
    await p.click('.sd-l >> nth=3'); await p.click('.sd [data-do="topic"]');
    ok(J(await p.$$eval('.menu button', (l) => l.map((x) => x.textContent.trim()))) === J(['Mechanical', 'Schedule']), '＋ Notes: under which topic', await p.$$eval('.menu button', (l) => l.map((x) => x.textContent.trim())));
    await p.click('.menu button >> nth=0'); await p.waitForTimeout(200); n = await note(p, 'm1');
    ok(n.blocks[0].text === '•\u00a0Door too small\n•\u00a0Not in the recording\n•\u00a0We’ll price the wider door by Wednesday.', 'there, as the next bullet', n.blocks[0].text);
    await p.evaluate(() => { const t = document.querySelector('.tb-ta'); t.scrollIntoView({ block: 'center' }); t.focus(); t.setSelectionRange(5, 5); t.click(); }); await p.waitForTimeout(450);
    ok((await p.isVisible('.mom-go')) && (await p.textContent('.mom-go')) === '▶ 0:12', 'the cursor on a line written while recording: ▶ and its time');
    await p.click('.mom-go'); await p.waitForTimeout(300); a = await now(p, '.blk-file audio'); ok(a.on && a.at > 6.9 && a.at < 9, 'it plays that moment', a);
    await p.evaluate(() => { const t = document.querySelector('.tb-ta'); t.setSelectionRange(22, 22); t.click(); }); ok(!(await p.isVisible('.mom-go')), 'on another line: no ▶');
    await p.click('.blk-file .fl-toggle'); ok(!(await p.$('.sd')), 'folded, the file is just its name');

    console.log('Search');
    await p.keyboard.press('Control+k'); await p.fill('.qs-in', 'rebar'); await p.waitForTimeout(350);
    const rows = await p.$$eval('.qs-line', (l) => l.map((x) => x.textContent)); ok(rows.filter((x) => x.includes('🎙 0:37')).length === 2, 'what was said is found, with when', rows);
    ok((await p.$$eval('.qs-k', (l) => l.map((x) => x.textContent))).some((x) => /^Recordings 2$/.test(x)), 'and can be shown on its own', await p.$$eval('.qs-k', (l) => l.map((x) => x.textContent)));
    await p.click('.qs-k[data-kind="said"]'); await p.waitForTimeout(100); await p.click('.qs-line:has-text("0:37") >> nth=1'); await p.waitForTimeout(700);
    ok((await p.$$eval('.sd-l.on', (l) => l.map((x) => x.textContent))).join() === '0:37Who is ordering the rebar?' && (await p.isVisible('.sd-l.on')), 'opened there: the recording, at that line', await p.evaluate(() => location.hash));
    await go(p, '#/n/p1'); await p.waitForTimeout(400); ok(!/Lochinvar units|boiler room door is/i.test(await p.textContent('.jn-brain')), 'a page’s “Mentioned in” stays what was written');

    console.log('Gone with it');
    await go(p, '#/p/Maple%20St'); await p.waitForSelector('.pp-play'); await p.click('.pp-play >> nth=0'); await p.waitForSelector('.pp-rec .sd-top'); ok(true, 'on the project’s page too, under its player');
    if ((await p.getAttribute('.pp-rec .sd-top', 'aria-expanded')) !== 'true') await p.click('.pp-rec .sd-top'); await p.click('.pp-rec .sd-l >> nth=3'); await p.waitForTimeout(200); ok((await now(p, '.pp-rec audio')).on, 'a line there plays'); 
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  /** Who said it: the voices told apart (by the Windows program), named once. */
  async who(browser) {
    {
      const { c, p } = await start(browser, PC, { seeded: false });
      const r = await p.evaluate(async () => {
        const SD = await import('./js/said.js'), Y = await import('./js/merge.js'), out = {};
        const parts = [[0.5, 'Is the door wide enough?', 0, 0.5], [3, 'No.', 1, 0.5], [3, 'It has to be wider.', 1, 3], [6.2, 'Then price it,', 0, 6.2], [7.1, 'will do.', 1, 6.2], [9, 'The Lutchen Bar flue is long.', 2, 9]];
        out.fresh = SD.withVoices(parts, {}, false);
        // typed out before: a line put right, a line taken away, and the rest as it was
        out.kept = SD.withVoices(parts, { words: [[0.5, 'Is the door wide enough? No.'], [6.2, 'Then price it, will do.'], [9, 'The Lochinvar flue is long.']] }, true);
        // typed out again: the numbers changed, the names stay with the voices
        const was = { ...out.fresh, names: { 0: 'Dana Cole', 1: 'Mike Ruiz' } }, n = { 0: 1, 1: 0, 2: 2 };
        out.again = SD.withVoices(parts.map(([a, b, v, l]) => [a, b, n[v], l]), was, false).names;
        out.voices = SD.voicesOf(was).map((v) => [v.v, v.label, v.name]);
        out.one = [SD.voicesOf({ words: [[1, 'Only me.']], who: [[1, 0]] }).length, SD.voicesOf({ words: [[1, 'Only me.']], who: [[1, 0]], names: { 0: 'Sam Hill' } }).length, SD.voicesOf({ words: [[1, 'From before.']] }).length];
        out.other = SD.nowSaidBy(out.fresh, 6.2, SD.nextVoice(was));
        // a name given on each of two devices
        const b = { r: { ...out.fresh } }, a1 = { r: { ...out.fresh, names: { 0: 'Dana Cole' } } }, a2 = { r: { ...out.fresh, names: { 1: 'Mike Ruiz' } } };
        out.both = SD.mergeSaid(b, a1, a2, (x, m, t) => Y.mergeValues(x, m, t, true).result).r.names;
        return out;
      });
      ok(J(r.fresh) === J({ words: [[0.5, 'Is the door wide enough?'], [3, 'No.'], [3.1, 'It has to be wider.'], [6.2, 'Then price it,'], [7.1, 'will do.'], [9, 'The Lutchen Bar flue is long.']], who: [[0.5, 0], [3, 1], [6.2, 0], [7.1, 1], [9, 2]] }), 'a line is one voice’s: cut where it changes', r.fresh);
      ok(J(r.kept.words) === J([[0.5, 'Is the door wide enough?'], [3, 'No.'], [6.2, 'Then price it,'], [7.1, 'will do.'], [9, 'The Lochinvar flue is long.']]) && J(r.kept.who) === J([[0.5, 0], [3, 1], [6.2, 0], [7.1, 1], [9, 2]]), 'one typed out before: what was put right by hand stays, and a line taken away doesn’t come back', r.kept);
      ok(J(r.again) === J({ 0: 'Mike Ruiz', 1: 'Dana Cole' }), 'typed out again: the names stay with their voices', r.again);
      ok(J(r.voices) === J([[0, 'Dana Cole', 'Dana Cole'], [1, 'Mike Ruiz', 'Mike Ruiz'], [2, 'Voice 3', '']]) && J(r.one) === J([0, 1, 0]), 'one voice has no number, unless it’s named', [r.voices, r.one]);
      ok(J(r.other) === J([[0.5, 0], [3, 1], [6.2, 3], [7.1, 1], [9, 2]]) && J(r.both) === J({ 0: 'Dana Cole', 1: 'Mike Ruiz' }), 'one line is someone else’s; names given on two devices are both kept', [r.other, r.both]);
      await c.close();
    }
    for (const [name, o] of [['computer', PC], ['iPhone', devices['iPhone 13']]]) {
      const { c, p, errs } = await start(browser, o, { at: '' }), tap = (s) => (name === 'iPhone' ? p.tap(s) : p.click(s)), wait = (ms = 150) => p.waitForTimeout(ms);
      await p.evaluate(async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite'), s = tx.objectStore('notes'), all = await new Promise((res) => { const g = s.getAll(); g.onsuccess = () => res(g.result); });
        for (const n of all) {
          if (n.said && n.said.r1) n.said.r1.who = [[1.3, 0], [7.4, 1], [22.9, 0], [37.7, 2]];
          if (n.said && n.said.r2) n.said.r2.who = [[1.3, 0], [7.4, 1], [22.9, 0], [37.7, 2]];
          if (n.id === 'm1') n.meeting.attendees = [{ name: 'Mike Ruiz', company: 'Ace Plumbing' }, { name: 'Dana Cole', company: 'Architect' }];
          s.put(n);
        }
        await new Promise((res) => { tx.oncomplete = res; }); db.close();
      });
      await p.goto('about:blank'); await p.goto(URL_ + '#/n/m1'); await p.waitForSelector('.blk-file .sd-top'); await tap('.blk-file .sd-top');
      const voices = () => p.$$eval('.sd-v', (l) => l.map((x) => x.textContent)), menu = () => p.$$eval('.menu button', (l) => l.map((x) => x.textContent.trim())), who = (k = 0) => tap(`.sd-v >> nth=${k}`);
      ok(J(await voices()) === J(['Voice 1Who’s this?', 'Voice 2Who’s this?', 'Voice 1', 'Voice 3Who’s this?']) && /5 lines, 3 voices/.test(await p.textContent('.sd-top')), `${name}: over the lines, whose they are`, [await voices(), await p.textContent('.sd-top')]);
      await who(1); await p.waitForSelector('.menu'); const m = await menu(), y = await p.evaluate(() => [document.querySelector('#note-scroll').scrollTop, document.querySelector('.sd-list').scrollTop]);
      ok(/Hear them/.test(m[0]) && J(m.slice(1, 4)) === J(['Mike Ruiz · Ace Plumbing', 'Dana Cole · Architect', 'Sam Hill']) && /Someone else/.test(m[4]), `${name}: a voice tapped: hear them, or say who it is (who came, first)`, m);
      await tap('.menu [data-v="hear"]'); await wait(400); let a = await now(p); ok(a.on && a.at > 7.3 && a.at < 9.5, `${name}: hear them: it plays from the most they say at once`, a); await p.evaluate(() => document.querySelector('audio').pause());
      await who(1); await p.waitForSelector('.menu'); await tap('.menu [data-v="p0"]'); await wait();
      ok(J(await voices()) === J(['Voice 1Who’s this?', 'Mike Ruiz', 'Voice 1', 'Voice 3Who’s this?']) && (await p.textContent('#toast')).includes('Mike Ruiz, in all of this recording'), `${name}: named, in all of it`, await voices());
      const y2 = await p.evaluate(() => [document.querySelector('#note-scroll').scrollTop, document.querySelector('.sd-list').scrollTop]); ok(Math.abs(y[0] - y2[0]) < 3 && Math.abs(y[1] - y2[1]) < 3, `${name}: the page and the list stay where they were`, [y, y2]);
      await who(0); await p.waitForSelector('.menu'); ok(/Dana Cole/.test((await menu())[1]) && /Mike Ruiz/.test((await menu())[3]), `${name}: someone who’s named already comes last`, await menu()); await tap('.menu [data-v="else"]'); await p.waitForSelector('#who-name'); await p.fill('#who-name', '  Pat   Lee '); await tap('.dlg button[value="ok"]'); await wait();
      ok(J(await voices()) === J(['Pat Lee', 'Mike Ruiz', 'Pat Lee', 'Voice 3Who’s this?']), `${name}: someone else, by typing`, await voices());
      // two voices that are one person
      await who(3); await p.waitForSelector('.menu'); await p.click(`.menu button:has-text("Mike Ruiz")`); await wait(); ok(/5 lines, 2 voices/.test(await p.textContent('.sd-top')), `${name}: one person heard as two: the same name makes them one`, await p.textContent('.sd-top'));
      // in the notes, copied, put down to someone else
      await tap('.sd-l >> nth=1'); await tap('.sd [data-do="topic"]'); await p.waitForSelector('.menu'); await p.click('.menu button:has-text("Mechanical")'); await wait();
      ok(/\n•\u00a0Mike Ruiz: The boiler room door is too small for the Lutchen Bar units\.$/.test((await note(p, 'm1')).blocks[0].text), `${name}: ＋ Notes says who said it`, (await note(p, 'm1')).blocks[0].text);
      await tap('.sd [data-do="item"]'); await wait(); ok((await note(p, 'm1')).meeting.actions[0].text === 'The boiler room door is too small for the Lutchen Bar units.', `${name}: an action item is only the words`, (await note(p, 'm1')).meeting.actions);
      if (name === 'computer') { await p.click('.sd [data-do="more"]'); await p.click('.menu [data-v="copyall"]'); await wait(); const t = await p.evaluate(() => navigator.clipboard.readText()); ok(t === '0:01  Pat Lee: Okay, let’s get started.\n0:07  Mike Ruiz: The boiler room door is too small for the Lutchen Bar units.\n0:14  We’ll price the wider door by Wednesday.\n0:22  Pat Lee: The Lutchen Bar flue goes up the north shaft.\n0:37  Mike Ruiz: Who is ordering the rebar?', 'copied: who’s talking, where it changes', t); }
      await tap('.sd-l:has-text("wider door")'); await tap('.sd [data-do="more"]'); await tap('.menu [data-v="whose"]'); await p.waitForSelector('.menu button:has-text("Pat Lee")'); ok(J(await menu()) === J(['Pat Lee', 'Dana Cole · Architect', 'Sam Hill', 'Someone else…'].map((x) => x)) || /^Pat Lee,Dana Cole · Architect,Sam Hill,.*Someone else…$/.test((await menu()).join()), `${name}: a line put down to the wrong person: who it was`, await menu());
      await tap('.menu [data-v="p0"]'); await wait(); ok(J(await voices()) === J(['Pat Lee', 'Mike Ruiz', 'Dana Cole', 'Pat Lee', 'Mike Ruiz']), `${name}: that line only`, await voices());
      const s = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.sd-v')].map((b) => b.getBoundingClientRect()).filter((r) => r.right > innerWidth || r.height < (/iPhone/.test(navigator.userAgent) ? 38 : 28)).map((r) => [r.height, r.right])]); ok(s.length === 1 && s[0] <= 0, `${name}: it fits`, s);
      // words fixed: who said them stays
      await tap('.sd-l >> nth=1'); await tap('.sd [data-do="more"]'); await tap('.menu [data-v="fix"]'); await p.fill('#fx-text', 'The boiler room door is too small for the Lochinvar units.'); await tap('.dlg button[value="ok"]'); await wait();
      ok(J(await voices()) === J(['Pat Lee', 'Mike Ruiz', 'Dana Cole', 'Pat Lee', 'Mike Ruiz']) && /Lochinvar flue/.test((await lines(p)).join('\n')), `${name}: the words put right: it’s still who said them`, await lines(p));
      await who(0); await p.waitForSelector('.menu'); await tap('.menu [data-v="none"]'); await wait(); ok((await voices())[0] === 'Voice 1Who’s this?', `${name}: the name taken off`, await voices());
      await p.waitForTimeout(700); await p.goto('about:blank'); await p.goto(URL_ + '#/n/m1'); await p.waitForSelector('.sd-top'); await tap('.sd-top'); ok(J(await voices()) === J(['Voice 1Who’s this?', 'Mike Ruiz', 'Dana Cole', 'Voice 1', 'Mike Ruiz']), `${name}: there the next time`, await voices());
      // in a saved agenda, which has a copy of the words: it's the same names
      await p.evaluate(() => { const n = window.__notesmith.notes.find((x) => x.id === 'm1'), c = JSON.parse(JSON.stringify(n)); c.id = 'k1'; c.agendaOf = 'm1'; c.title = 'The agenda'; delete c.said.r2.names; window.__notesmith.notes.unshift(c); }); await go(p, '#/n/k1'); await p.waitForSelector('.sd'); if (!(await p.$('.sd-v'))) await tap('.sd-top');
      ok((await voices())[1] === 'Mike Ruiz', `${name}: a saved agenda shows them as they are now`, await voices()); await who(0); await p.waitForSelector('.menu'); await p.click('.menu button:has-text("Sam Hill")'); await wait(); ok((await note(p, 'm1')).said.r2.names[0] === 'Sam Hill' && !(await note(p, 'k1')).said.r2.names && (await voices())[0] === 'Sam Hill', `${name}: and one named there is named in the minutes`, [(await note(p, 'm1')).said.r2.names, await voices()]);
      await p.evaluate(() => { const l = window.__notesmith.notes; l.splice(l.findIndex((x) => x.id === 'k1'), 1); });
      // on a day: a note under the recording; and looking for what someone said
      await go(p, '#/n/d0'); await p.waitForSelector('.jn-sound .sd-top'); await tap('.jn-sound .sd-top'); await p.evaluate(() => document.querySelectorAll('.sd-v')[1].scrollIntoView({ block: 'center' })); await who(1); await p.waitForSelector('.menu'); await p.click('.menu button:has-text("Sam Hill")'); await wait(); await tap('.sd-l >> nth=1'); await tap('.sd [data-do="note"]'); await wait();
      const n = await note(p, 'd0'); ok(n.items[3] && n.items[3].text === 'Sam Hill: The boiler room door is too small for the Lutchen Bar units.' && n.said.r1.names[1] === 'Sam Hill', `${name}: on a day: ＋ Note, with who said it`, n.items);
      if (OUT) await p.screenshot({ path: `${OUT}/who-${name}.png` });
      if (name === 'computer') { await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.fill('.qs-in', 'Mike Ruiz Lochinvar'); await wait(600); ok(/Mike Ruiz: The boiler room door is too small for the Lochinvar units/.test(await p.evaluate(() => document.body.innerText)), 'looking for what someone said about it finds the line', (await p.evaluate(() => document.body.innerText)).slice(0, 900)); }
      ok(!errs.length, `${name}: no errors`, errs); await c.close();
    }
  },
  async live(browser) {
    const { c, p, errs } = await start(browser, PC, { at: '#/n/d0' });
    await p.waitForSelector('.jn-items'); await p.click('#note-menu'); await p.click('.menu [data-v="rec"]'); await p.waitForSelector('#rec-bar');
    await p.click('.jn-item:has-text("Written later") .jn-md'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await ahead(p, 61); await p.keyboard.type('Crane on Monday'); await p.keyboard.press('Enter'); await ahead(p, 60); await p.keyboard.type('TODO Call the super'); await p.keyboard.press('Escape');
    await p.click('.jn-item:has-text("Written later") .jn-md'); await ahead(p, 60); await p.keyboard.press('End'); await p.waitForTimeout(600);
    await p.click('#rec-bar .rec-pause'); await ahead(p, 600); await p.click('#rec-bar .rec-pause');
    await p.keyboard.press('Escape'); await p.click('.jn-item:has-text("Crane on Monday") .jn-md'); await p.keyboard.type(', early'); await p.keyboard.press('Enter'); await p.keyboard.type('After the pause');
    await p.waitForTimeout(500); await p.click('#rec-bar .rec-stop'); await p.waitForFunction(() => document.querySelectorAll('.jn-sound').length === 2);
    await p.waitForTimeout(300); let n = await note(p, 'd0'); const id = Object.keys(n.said).find((x) => x !== 'r1'), w = n.said[id].wrote.map((x) => [x[0], x[2].replace(' [[Maple St]]', '')]);
    ok(w.length === 3 && w[0][1] === 'Crane on Monday, early' && w[0][0] >= 61 && w[0][0] <= 64 && w[1][1] === 'Call the super' && w[1][0] >= 121 && w[1][0] <= 126 && w[2][1] === 'After the pause' && w[2][0] >= 181 && w[2][0] <= 190, 'recorded on Today: each line written meanwhile has its moment (a pause doesn’t count, and only looking doesn’t)', w);
    ok((await p.$$eval('.jn-mom', (l) => l.map((x) => x.textContent))).length === 5, 'shown by them when it’s done', await p.$$eval('.jn-mom', (l) => l.map((x) => x.textContent)));
    ok(/^▸?What you wrote3 you wrote$/.test(await p.textContent(`.jn-sound[data-sound="${id}"] .sd-top`)), 'and under the recording, with no words yet', await p.textContent(`.jn-sound[data-sound="${id}"] .sd`));
    ok((await p.evaluate(() => localStorage.getItem('recWrote'))) === null, 'nothing’s left over');

    console.log('In minutes, with the recording put between the lines');
    await go(p, '#/n/m1'); await p.click('.blk-text .tb-ta >> nth=0'); await p.click('#add-rec'); await p.waitForSelector('#rec-bar'); await ahead(p, 30);
    await p.evaluate(() => { const t = document.querySelector('.tb-ta'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }); await p.keyboard.press('Enter'); await p.keyboard.type('Flue is long'); await ahead(p, 30); await p.keyboard.press('Enter'); await p.keyboard.type('Liner kit first'); await p.waitForTimeout(500);
    await p.evaluate(() => { const t = document.querySelector('.tb-ta'); const k = t.value.indexOf('Flue is long') + 12; t.setSelectionRange(k, k); });
    await p.click('#rec-bar .rec-stop'); await p.waitForFunction(() => document.querySelectorAll('.blk-file').length === 2); await p.waitForTimeout(400); n = await note(p, 'm1');
    const id2 = Object.keys(n.said).find((x) => x !== 'r2'), w2 = (n.said[id2] || { wrote: [] }).wrote; ok(w2.length === 2 && w2[0][2] === 'Flue is long' && w2[0][0] >= 30 && w2[0][0] < 35 && w2[1][2] === 'Liner kit first' && w2[1][0] >= 60 && w2[1][0] < 66, 'each line has its moment', [w2, n.blocks.map((b) => b.text || b.name)]);
    await p.goto('about:blank'); await p.goto(URL_ + '#/n/m1'); await p.waitForSelector('.blk-file .sd-top'); await p.waitForTimeout(300);
    const at = await p.evaluate(() => { for (const t of document.querySelectorAll('.tb-ta')) { const k = t.value.indexOf('Liner kit'); if (k >= 0) { t.scrollIntoView({ block: 'center' }); t.focus(); t.setSelectionRange(k + 3, k + 3); t.click(); return; } } }).then(() => p.waitForTimeout(450)).then(() => p.evaluate(() => { const g = document.querySelector('.mom-go'); return g.hidden ? '' : g.textContent; }));
    ok(/^▶ 1:0\d$/.test(at), 'opened again later: the line knows when it was written', at);
    await p.keyboard.type('x'); await p.waitForTimeout(700); n = await note(p, 'm1'); ok(n.said[id2].wrote[1][2] === 'Linxer kit first' && n.said[id2].wrote[1][0] === w2[1][0], 'changed since: the same moment', n.said[id2].wrote);

    console.log('Cut short');
    await go(p, '#/n/d0'); await p.click('#note-menu'); await p.click('.menu [data-v="rec"]'); await p.waitForSelector('#rec-bar'); await ahead(p, 20); await p.click('.jn-item:has-text("After the pause") .jn-md'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('Before it closed'); await p.waitForTimeout(1300); await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await p.waitForTimeout(300);
    p.on('dialog', (d) => d.accept()); await p.goto('about:blank'); await p.goto(URL_ + '#/n/d0'); await p.waitForFunction(() => /cut short/.test(document.querySelector('#toast').textContent)); const k = await p.$$eval('.jn-sound', (l) => l.length); await p.click('#toast button'); await p.waitForFunction((k) => document.querySelectorAll('.jn-sound').length === k + 1, k); await p.waitForTimeout(300);
    n = await note(p, 'd0'); ok(Object.values(n.said).some((s) => s.wrote && s.wrote.length === 1 && /^Before it closed/.test(s.wrote[0][2]) && s.wrote[0][0] >= 20), 'kept afterwards: with what was written during it', n.said);
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async touch(browser) {
    for (const [name, o] of [['iPhone', devices['iPhone 13']], ['iPad', devices['iPad (gen 7) landscape']]]) {
      const { c, p, errs } = await start(browser, o, { at: '#/n/d0' });
      await p.waitForSelector('.sd-top'); await p.tap('.sd-top'); await p.tap('.sd-l >> nth=1'); await p.waitForTimeout(250);
      ok((await now(p)).at > 7 && !(await p.$('.jn-ta')), `${name}: a line tapped plays, and no keyboard comes`, await now(p));
      const s = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.sd-foot button, .sd-top, .sd-l')].map((b) => b.getBoundingClientRect()).filter((r) => r.width && (r.height < 34 || r.right > innerWidth)).map((r) => [r.height, r.right])]);
      ok(s.length === 1 && s[0] <= 0, `${name}: it fits, with room for a finger`, s);
      ok(!(await p.$('.sd-say')), `${name}: nothing about typing out when nothing’s synced`);
      if (OUT) await p.screenshot({ path: `${OUT}/said-${name}.png` });
      await go(p, '#/n/m1'); await p.waitForSelector('.blk-file .sd-top'); await p.tap('.blk-file .sd-top'); await p.tap('.sd-l >> nth=5'); await p.tap('.sd [data-do="item"]'); await p.waitForTimeout(150);
      ok((await note(p, 'm1')).meeting.actions.length === 1, `${name}: ＋ Action item`);
      ok(!errs.length, `${name}: no errors`, errs); await c.close();
    }
  },
  async sync(browser) {
    const ms = await require('./msmock').start(), prefs = { cloud: 'ms', msEndpoints: J({ auth: ms.url + '/login/consumers/oauth2/v2.0', graph: ms.url + '/graph/v1.0' }), msClientId: '00000000-1111-2222-3333-444444444444' };
    const a = await start(browser, PC, { prefs }), b = await start(browser, devices['iPhone 13'], { prefs, seeded: false }), A = a.p, B = b.p, idle = (p) => p.waitForFunction(() => window.__notesmith.syncState.state === 'idle', null, { timeout: 15000 });
    const sync = async (p) => { await p.evaluate(async () => { await window.__notesmith.flush(); await window.__notesmith.sync(); }); await idle(p); await p.evaluate(() => window.__notesmith.filesDone()); }, sign = async (p) => { await p.click('#new-day'); await p.click('.jn-sync'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.jn-sync-idle', { timeout: 15000 }); };
    await A.waitForSelector('.jn-items'); await sign(A); await sync(A); await sign(B); await sync(B);
    const mine = await B.evaluate(() => window.__notesmith.notes.find((n) => n.type === 'journal' && (n.items || []).some((i) => /sound:r1/.test(i.text))).id);      // (the phone had made its own Today)
    for (const [id, r] of [[mine, 'r1'], ['m1', 'r2']]) { await go(B, '#/n/' + id); await B.waitForSelector('.sd-top'); const n = await note(B, id); ok(n.said[r].words.length === 5 && n.said[r].wrote.length, `${r === 'r1' ? 'a day' : 'minutes'}: the words and the times are on the phone`, n.said); }
    await go(B, '#/n/' + mine); await B.waitForFunction(() => { const x = document.querySelector('.jn-sound audio'); return x && x.src; }); await B.tap('.sd-top'); await B.tap('.sd-l >> nth=1'); await B.waitForTimeout(300); ok((await now(B)).at > 7, 'and its sound plays from a line there'); await B.evaluate(() => document.querySelector('.jn-sound audio').pause());      // (the page isn't changed under a recording that's playing)

    console.log('A recording with no words yet, on the phone; then the laptop types it out');
    const day = (p) => note(p, p === B ? mine : 'd0');
    await A.evaluate(() => { const n = window.__notesmith.notes.find((x) => x.id === 'd0'); delete n.said.r1.words; delete n.said.r1.at; }); await A.evaluate(() => { location.hash = '#/n/p1'; }); await A.waitForTimeout(150); await go(A, '#/n/d0');
    await A.evaluate(async () => { const n = window.__notesmith.notes.find((x) => x.id === 'd0'); n.updated = new Date().toISOString(); }); await A.click('.jn-item:has-text("Written later") .jn-md'); await A.keyboard.press('End'); await A.keyboard.type('!'); await A.keyboard.press('Escape'); await sync(A); await sync(B);
    ok(!(await day(B)).said.r1.words && /your laptop can type this out/.test(await B.textContent('.jn-sound .sd')), 'the phone says where the words come from', [(await day(B)).said, await B.textContent('.jn-sound .sd')]);
    await A.evaluate((words) => { const n = window.__notesmith.notes.find((x) => x.id === 'd0'); n.said = { ...n.said, r1: { ...n.said.r1, words, at: new Date().toISOString() } }; }, WORDS);
    await B.evaluate((id) => { const n = window.__notesmith.notes.find((x) => x.id === id); n.items.push({ id: 'z9', text: 'From the phone [[Maple St]]', indent: 0 }); n.updated = new Date().toISOString(); }, mine);
    await sync(B); await sync(A); await sync(B); const x = await day(A), y = await day(B);
    ok(J(x.said) === J(y.said) && y.said.r1.words.length === 5 && y.said.r1.wrote.length === 2 && x.items.some((i) => i.id === 'z9'), 'the words come, and what the phone wrote meanwhile is kept', [x.said, y.said, x.items.map((i) => i.text)]);
    ok(/let’s get started/.test(await B.textContent('.jn-sound .sd')) && !/your laptop/.test(await B.textContent('.jn-sound .sd')), 'shown there at once', await B.textContent('.jn-sound .sd'));

    console.log('A device that still has the last version');
    const key = [...ms.drive.keys()].find((k) => /day-.*json$/.test(k)); const f = ms.drive.get(key), old = JSON.parse(f.text); delete old.said; old.items.push({ id: 'o1', text: 'From the old one', indent: 0 }); old.updated = new Date(Date.now() + 5000).toISOString(); f.text = JSON.stringify(old); f.etag = `"{old},9"`;
    await sync(A); await sync(B); const z = await day(B); ok(z.said && z.said.r1.words.length === 5 && z.items.some((i) => i.id === 'o1') && (await day(A)).said.r1.words.length === 5, 'it doesn’t know of the words, and they aren’t lost', [z.said, z.items.map((i) => i.text)]);
    ok(!a.errs.length && !b.errs.length, 'no errors', [a.errs, b.errs]); await a.c.close(); await b.c.close(); (ms.close || ms.stop || (() => {}))();
  },
};
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const want = process.argv.slice(2).filter((x) => parts[x]);
  for (const k of want.length ? want : Object.keys(parts)) { console.log(`— ${k} —`); try { await parts[k](browser); } catch (e) { ok(false, `${k}: ${e.stack || e}`); } }
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})();
