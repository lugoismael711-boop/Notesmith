// A meeting's action items as cards: in columns by status, by person and by target, opened, added to, and dragged.
// Run: node tests/cards.test.js [computer|moving|phone|tablet|words]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };

/** A series of two meetings, the second with a board's worth of items, and its agenda as it was. */
const seed = (p) => p.evaluate(async () => {
  const pad = (k) => String(k).padStart(2, '0'), day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }, iso = (k) => new Date(day(k) + 'T10:00').toISOString();
  const A = (o) => ({ owner: '', status: 'open', done: o.status === 'closed', note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], due: '', created: day(-7), ...o });
  const ppl = [['Sam Hill', 'Builder'], ['Maria Lopez', 'Apex Electric'], ['Dana Cole', 'Architect']].map(([name, company]) => ({ name, company, at: 'present' }));
  const mt = (o) => ({ series: 'OAC Meeting', number: 0, when: '', attendees: ppl, dropped: [], actions: [], location: 'Site trailer', purpose: '', next: '', actionsAt: '', ...o });
  const one = [A({ id: 'a1', seq: 1, text: 'Submit the panel schedule for approval', owner: 'Maria Lopez', due: day(-4), note: 'Waiting on the load letter' }), A({ id: 'a2', seq: 2, text: 'Answer RFI 041, stair landing', owner: 'Dana Cole', due: day(2), files: [{ id: 'f1', media: 'x', name: 'RFI 041.pdf' }] }), A({ id: 'a3', seq: 3, text: 'Confirm the crane pad', owner: 'Sam Hill', status: 'closed' })];
  const c = { carried: true, from: 1 }, two = [A({ ...one[0], ...c, note: '', nextAct: 'Call Con Ed for the letter', nextOwner: 'Sam Hill' }), A({ ...one[1], ...c, files: [] }),
    A({ id: 'b1', seq: 1, text: 'Send the updated three-week lookahead', owner: 'Sam Hill', due: day(1), created: day(0) }), A({ id: 'b2', seq: 2, text: 'Walk the roof drains with the plumber and mark what has to move before the pour', owner: 'Sam Hill, Tom Reed', due: 'ASAP', created: day(0) }),
    A({ id: 'b3', seq: 3, text: 'Door schedule, second floor', due: 'TBD', status: 'hold', created: day(0), note: 'Held for the owner’s hardware choice' }), A({ id: 'b4', seq: 4, text: 'Price the lobby lighting <option B>', owner: 'Dana Cole', due: day(12), created: day(0) }), A({ id: 'b5', seq: 5, text: 'Badge list to the gate', owner: 'Tom Reed', status: 'closed', created: day(0) })];
  const T = (id, text) => ({ id, type: 'text', text }), notes = [
    { id: 'm1', type: 'meeting', title: 'OAC Meeting #1', project: 'Maple St', created: iso(-7), updated: iso(-7), blocks: [T('t1', 'x')], meeting: mt({ number: 1, when: iso(-7), actions: one }) },
    { id: 'm2', type: 'meeting', title: 'OAC Meeting #2', project: 'Maple St', created: iso(0), updated: iso(0), blocks: [T('t2', 'Schedule\nThe deck pour is set for Friday.')], meeting: mt({ number: 2, when: iso(0), actions: two }) },
    { id: 'm2a', type: 'agenda', title: 'OAC Meeting #2', project: 'Maple St', created: iso(0), updated: iso(0), blocks: [T('t3', 'Schedule')], agendaOf: 'm2', meeting: mt({ number: 2, when: iso(0), actions: two }) }];
  const db = await new Promise((res, rej) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close();
});

async function start(browser, o, prefs = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...o });
  await ctx.addInitScript((x) => { if (location.protocol === 'about:') return; for (const [k, v] of Object.entries(x)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, { ownerName: 'Sam Hill', aiOpen: '{"m1":1,"m2":1,"m2a":1}', backupLater: '9999999999999', ...prefs });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank');
  await p.goto(URL_ + '#/n/m2'); await p.waitForSelector('.ai-views');
  return p;
}
const reopen = async (p, id = 'm2') => { await p.goto('about:blank'); await p.goto(URL_ + '#/n/' + id); await p.waitForSelector('.ai-views'); };
/** What's on the board: { column title: ['2.01 words', …] }. */
const board = (p) => p.$$eval('.ac-col', (cs) => Object.fromEntries(cs.map((c) => [c.querySelector('.ac-h b').textContent, [...c.querySelectorAll('.ac-card')].map((x) => `${x.querySelector('.ac-num').textContent} ${x.querySelector('.ac-text').textContent}`)])));
/** An item as it's kept (saved, not just on the screen). */
const kept = async (p, id, n = 'm2') => { await p.waitForTimeout(700); return p.evaluate(async ([n, id]) => { const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), x = await new Promise((r) => { const q = db.transaction('notes').objectStore('notes').get(n); q.onsuccess = () => r(q.result); }); db.close(); return id ? x.meeting.actions.find((a) => a.id === id) || null : x; }, [n, id]); };
const card = (id) => `.ac-card[data-ai="${id}"]`;
const top = (p) => p.$eval('#note-scroll', (s) => s.scrollTop);
const by = async (p, t) => { await p.click('.ac-by'); await p.click(`.menu >> text=By ${t}`); await p.waitForSelector(`.ac-board[data-by="${t}"]`); };
/** Drag a card, with the mouse, to the middle of something (`y`: how far down it, 0 to 1). */
async function pull(p, id, to, y = 0.5, drop = true) {
  const a = await p.locator(card(id) + ' .ac-text').first().boundingBox(), b = await p.locator(to).first().boundingBox();
  await p.mouse.move(a.x + 12, a.y + 8); await p.mouse.down(); await p.mouse.move(a.x + 30, a.y + 14, { steps: 3 }); await p.mouse.move(b.x + b.width / 2, b.y + b.height * y, { steps: 6 });
  if (drop) { await p.mouse.up(); await p.waitForTimeout(80); }
}

async function computer(browser) {
  console.log('On a computer');
  const p = await start(browser, { viewport: { width: 1320, height: 900 } });
  ok((await p.$$('.ai-row')).length === 7 && !(await p.$('.ac-board')) && (await p.getAttribute('[data-view="list"]', 'aria-pressed')) === 'true', 'the list is there as before, with a switch to cards over it');
  const was = await kept(p);
  await p.click('[data-view="cards"]');
  const b1 = await board(p);
  ok(J(Object.keys(b1)) === J(['Open', 'On hold', 'Closed']) && b1.Open.length === 5 && b1['On hold'].length === 1 && b1.Closed.length === 1, 'cards, in columns by status', b1);
  ok(J(b1.Open.map((x) => x.split(' ')[0])) === J(['1.01', '1.02', '2.01', '2.02', '2.04']), 'in the order of their numbers, those from earlier meetings first', b1.Open);
  const c1 = (await p.innerText(card('a1'))).replace(/\s+/g, ' ');
  ok(/1\.01 From #1 Submit the panel schedule for approval Next: Call Con Ed for the letter .*Maria Lopez/.test(c1) && (await p.$(card('a1') + '.late')), 'a card says its number, words, next action, who and when; a late one is red', c1);
  ok((await p.textContent(card('b4') + ' .ac-text')) === 'Price the lobby lighting <option B>' && /ASAP/.test(await p.textContent(card('b2'))) && (await p.$$(card('b2') + ' .ac-av')).length === 2, 'words as they’re written, and everyone on it');
  ok(/1 late/.test(await p.textContent('.ac-col[data-col="open"] .ac-h')), 'the column says how many are late');
  ok(/📎 1/.test(await p.textContent(card('a2'))) && /💬 1/.test(await p.textContent(card('a1'))), 'what was attached or said at earlier meetings counts');
  const xs = await p.$$eval('.ac-col', (c) => c.map((x) => Math.round(x.getBoundingClientRect().left))); ok(xs[0] < xs[1] && xs[1] < xs[2], 'side by side', xs);
  const now_ = await kept(p); ok(now_.updated === was.updated && J(now_.meeting) === J(was.meeting), 'nothing about the meeting changed by looking');
  if (OUT) await p.screenshot({ path: `${OUT}/cards-pc.png` });
  await reopen(p); ok(await p.$('.ac-board'), 'it stays on cards the next time');

  console.log('Opening one');
  await p.evaluate(() => { document.querySelector('#note-scroll').scrollTop = 120; }); const t0 = await top(p);
  await p.click(card('a1') + ' .ac-open'); await p.waitForSelector('#ai-card .ai-row');
  const open = (await p.innerText('#ai-card')).replace(/\s+/g, ' ');
  ok(/Action item 1\.01/.test(open) && /from #1/.test(open) && /Waiting on the load letter/.test(open) && /Becomes action item 1\.01\.01/.test(open) && (await p.inputValue('#ai-card .ai-owner-in')) === 'Maria Lopez', 'everything on it: history, status, notes, files, the next action', open);
  await p.fill('#ai-card .ai-text', 'Submit the revised panel schedule'); await p.press('#ai-card .ai-text', 'Enter');
  ok((await p.$$('#ai-card .ai-row')).length === 1 && (await p.evaluate(() => document.activeElement.className)) !== 'ai-text', 'Enter: its words are done');
  await p.click('#ai-card .ai-note'); await p.keyboard.type('Letter came in'); await p.keyboard.press('Enter'); await p.keyboard.type('Sent to Dana');
  await p.click('#ai-card .ai-pick'); await p.click('.rp-pop [data-name="Dana Cole"]'); ok((await p.inputValue('#ai-card .ai-owner-in')) === 'Maria Lopez, Dana Cole', 'the attendees to pick from');
  await p.keyboard.press('Escape'); ok(!(await p.$('.rp-pop')) && (await p.isVisible('#ai-card')), 'Esc closes the people');
  await p.click('#ai-card .ai-tpick'); await p.click('.menu >> text=TBD'); ok((await p.inputValue('#ai-card .ai-due')) === 'TBD', 'the targets to pick from');
  await p.selectOption('#ai-card .ai-status', 'hold'); ok((await p.isVisible('#ai-card')) && (await p.inputValue('#ai-card .ai-note')).includes('Sent to Dana'), 'its status; the card stays open');
  await p.click('.acp-close'); ok(!(await p.isVisible('#ai-card')) && (await board(p))['On hold'].includes('1.01 Submit the revised panel schedule'), 'Done: the card is where it belongs now', await board(p));
  ok((await top(p)) === t0, 'and the page hasn’t moved', [t0, await top(p)]);
  const a1 = await kept(p, 'a1'); ok(a1.status === 'hold' && a1.due === 'TBD' && a1.owner === 'Maria Lopez, Dana Cole' && /•\s*Letter came in\n\s*•\s*Sent to Dana/.test(a1.note), 'all of it is saved', a1);
  await p.click(card('b1') + ' .ac-open'); await p.keyboard.press('Escape'); ok(!(await p.isVisible('#ai-card')), 'Esc closes a card'); await p.click(card('b1') + ' .ac-open'); await p.mouse.click(330, 840 - 30); ok(!(await p.isVisible('#ai-card')), 'so does a click beside it');
  await p.click(card('b4') + ' .ac-open'); await p.click('#ai-card .ai-del'); ok(!(await p.isVisible('#ai-card')) && !(await p.$(card('b4'))), 'deleted: gone, and its card closes'); await p.click('#toast button'); ok(await p.$(card('b4')), 'Undo brings it back');

  console.log('Closing and adding');
  await p.click(card('b1') + ' .ai-check'); ok((await board(p)).Closed.includes('2.01 Send the updated three-week lookahead') && /2\.01 is closed/.test(await p.textContent('#toast')) && !(await p.isVisible('#ai-card')), 'the circle closes it');
  await p.click('#toast button'); ok((await board(p)).Open.includes('2.01 Send the updated three-week lookahead'), 'Undo opens it again');
  await p.click('.ac-new'); await p.keyboard.type('Order the door hardware'); const n0 = (await kept(p)).meeting.actions; ok(n0.length === 8 && n0[7].text === 'Order the door hardware' && n0[7].seq === 6, 'a new one is saved as it’s written', n0[7]);
  await p.keyboard.press('Enter'); ok((await board(p)).Open.includes('2.06 Order the door hardware') && (await p.evaluate(() => document.activeElement.className)) === 'ac-new' && (await p.inputValue('.ac-new')) === '', 'Enter: it’s a card, ready for the next one');
  await p.keyboard.type('Second one'); await p.click(card('b2') + ' .ac-open'); ok((await p.isVisible('#ai-card')) && /2\.02/.test(await p.textContent('#ai-card .cs-name')), 'straight on to another card: the click isn’t lost'); await p.click('.acp-close');
  await p.waitForTimeout(300); ok((await board(p)).Open.includes('2.07 Second one'), 'and what was written is a card');
  await p.click('.ac-new'); await p.keyboard.type('x'); await p.keyboard.press('Backspace'); await p.click('.ai-title'); await p.waitForTimeout(300); ok((await kept(p)).meeting.actions.length === 9, 'rubbed out: nothing is added');
  await p.click('#ai-fold .aif-add'); ok((await p.evaluate(() => document.activeElement.className)) === 'ac-new', '＋ Add, on the bar, goes to where they’re written');
  await p.evaluate((sel) => { const d = new DataTransfer(); d.items.add(new File(['x'], 'Submittal 12.txt', { type: 'text/plain' })); for (const t of ['dragenter', 'dragover', 'drop']) document.querySelector(sel).dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: d })); }, card('b1') + ' .ac-text');
  await p.waitForSelector(card('b1') + ' .ac-bits'); const b1f = await kept(p, 'b1'); ok(b1f.files.length === 1 && b1f.files[0].name === 'Submittal 12.txt', 'a file dropped on a card is attached to it', b1f.files);

  console.log('The list again, the filter, the kept agenda and the side pane');
  await p.click('.ac-filter'); await p.click('.menu >> text=Responsible party'); await p.click('.menu >> text="Dana Cole"'); const bf = await board(p); ok(bf.Open.length === 2 && bf['On hold'].length === 1 && /Responsible: Dana Cole/.test(await p.textContent('.ai-fbar')), 'filtered by who', bf);
  await p.click('.ai-fclear'); ok((await board(p)).Open.length === 6, 'and not');
  await p.click('[data-view="list"]'); ok((await p.$$('.ai-row')).length === 9 && !(await p.$('.ac-board')), 'back to the list, with the same items'); await p.click('[data-view="cards"]');
  await p.evaluate(() => { location.hash = '#/n/m2a'; }); await p.waitForFunction(() => document.body.classList.contains('frozen')); ok(!(await p.$('.ac-new')) && (await p.$$('.ac-card')).length === 7, 'the agenda as it was only reads: nothing to add to');
  await p.click(card('b1') + ' .ac-open'); ok((await p.$eval('#ai-card .ai-note', (t) => t.readOnly)) && (await p.$eval('#ai-card .ai-status', (t) => t.disabled)), 'its cards open, to read');
  await p.evaluate(() => { location.hash = '#/n/m2'; }); await p.waitForFunction(() => !document.body.classList.contains('frozen')); ok(!(await p.isVisible('#ai-card')), 'going to another document closes an open card');
  await p.click('#ai-fold .aif-side'); await p.waitForSelector('#ai-side .ac-board'); const sx = await p.$$eval('#ai-side .ac-col', (c) => c.map((x) => Math.round(x.getBoundingClientRect().left))); ok(new Set(sx).size === 1, 'in the side pane, one under the other', sx);
  await p.click('#ai-side ' + card('b1') + ' .ac-open'); ok(await p.isVisible('#ai-card'), 'and they open there too'); await p.click('.acp-close'); await p.click('.ais-close');
  await p.click('#new-day'); await p.waitForSelector('#note-journal'); const mine = p.locator('#note-journal :text("Walk the roof drains")').first(); await mine.click(); await p.waitForSelector('#ai-card .ai-row'); ok(/2\.02/.test(await p.textContent('#ai-card .cs-name')), 'from Today, an item opens as its card');
  ok(!p.errs.length, 'no errors', p.errs); await p.context().close();
}

async function moving(browser) {
  console.log('Dragging');
  const p = await start(browser, { viewport: { width: 1320, height: 900 } }, { aiView: 'cards' });
  await p.evaluate(() => document.querySelector('.ai-title').scrollIntoView({ block: 'start' }));
  await pull(p, 'b1', '.ac-col[data-col="hold"]', 0.5, false); ok((await p.$('.ac-ghost')) && (await p.$('.ac-col[data-col="hold"].drop-here')), 'the card is in hand, and the column it’s over shows'); await p.mouse.up(); await p.waitForTimeout(80);
  ok((await board(p))['On hold'].includes('2.01 Send the updated three-week lookahead') && !(await p.$('.ac-ghost')) && !(await p.isVisible('#ai-card')) && /2\.01 is on hold/.test(await p.textContent('#toast')), 'to On hold', await board(p));
  ok((await kept(p, 'b1')).status === 'hold', 'saved'); await p.click('#toast button'); ok((await board(p)).Open.includes('2.01 Send the updated three-week lookahead'), 'Undo puts it back');
  await pull(p, 'b2', '.ac-col[data-col="closed"]'); ok((await kept(p, 'b2')).done === true, 'to Closed'); await pull(p, 'b2', '.ac-col[data-col="open"]', 0.3); ok((await kept(p, 'b2')).status === 'open', 'and back');
  await pull(p, 'b4', card('b1'), 0.15); ok(J((await board(p)).Open.map((x) => x.split(' ')[0])) === J(['1.01', '1.02', '2.04', '2.01', '2.02']), 'up its own column: a new order, the same numbers', (await board(p)).Open);
  await pull(p, 'b2', card('a1'), 0.1); ok((await board(p)).Open[0].startsWith('1.01'), 'those from earlier meetings stay first');
  await pull(p, 'b1', '.ac-col[data-col="hold"]', 0.5, false); await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(80); ok((await board(p)).Open.some((x) => x.startsWith('2.01')) && !(await p.isVisible('#ai-card')), 'Esc lets go of it where it was');
  await p.click(card('b1') + ' .ac-open'); ok(await p.isVisible('#ai-card'), 'and a click still opens one'); await p.click('.acp-close');

  console.log('By person, and by target');
  await by(p, 'person'); const bp = await board(p); ok(J(Object.keys(bp)) === J(['No one yet', 'Sam Hill', 'Dana Cole', 'Maria Lopez', 'Tom Reed', 'Closed']) && bp['Sam Hill'].length === 2 && J(bp['Tom Reed']) === J(['2.02 Walk the roof drains with the plumber and mark what has to move before the pour']), 'a column each, you first; what two people share is under both', bp);
  ok(/with.*Tom Reed/.test(await p.textContent('[data-col="p:sam hill"] ' + card('b2'))) && !/Sam Hill/.test(await p.textContent('[data-col="p:sam hill"] ' + card('b1') + ' .ac-foot')), 'who else is on it, not whose column it is');
  await pull(p, 'a2', '[data-col="p:maria lopez"]'); ok((await kept(p, 'a2')).owner === 'Maria Lopez' && /1\.02 is Maria Lopez’s/.test(await p.textContent('#toast')), 'from one person to another');
  await pull(p, 'b2', '[data-col="p:dana cole"]'); ok((await kept(p, 'b2')).owner === 'Dana Cole, Tom Reed', 'of two, the one it’s pulled from changes', (await kept(p, 'b2')).owner);
  await pull(p, 'b1', '[data-col="none"]'); ok((await kept(p, 'b1')).owner === '', 'to no one');
  await p.click('[data-col="p:dana cole"] .ac-new'); await p.keyboard.type('Stamp the drawings'); await p.keyboard.press('Enter'); const last = (await kept(p)).meeting.actions.at(-1); ok(last.owner === 'Dana Cole' && last.text === 'Stamp the drawings', 'added under someone, it’s theirs', last);
  await by(p, 'target'); const bt = await board(p); ok(J(Object.keys(bt)) === J(['Late', 'Next 7 days', 'Later', 'No set date', 'Closed']) && bt.Late.length === 1 && bt['Next 7 days'].length === 3 && bt.Later.length === 1 && bt['No set date'].length === 2, 'by when they’re due, ASAP with what’s next', bt);
  ok(bt['Next 7 days'][0].startsWith('2.02') && bt['Next 7 days'][1].startsWith('2.01'), 'the soonest first', bt['Next 7 days']);
  const dueWas = (await kept(p, 'a1')).due; await pull(p, 'a1', '[data-col="later"]'); ok((await kept(p, 'a1')).due === dueWas && (await board(p)).Late.length === 1, 'a date isn’t made up by dragging'); await pull(p, 'b4', '[data-col="none"]'); ok((await kept(p, 'b4')).due === '', 'to No set date');
  await reopen(p); ok((await p.$('.ac-board[data-by="target"]')), 'the columns are as they were left');
  await p.keyboard.press('Control+z'); ok(!p.errs.length, 'no errors', p.errs); await p.context().close();

  console.log('Bringing in what’s open');
  const q = await start(browser, { viewport: { width: 1320, height: 900 } }, { aiView: 'cards' });
  await q.click(card('a2') + ' .ac-open'); await q.click('#ai-card .ai-del'); ok(!(await q.$(card('a2'))), 'taken off this meeting');
  await q.evaluate(async () => { const db = await new Promise((r) => { const x = indexedDB.open('notesmith'); x.onsuccess = () => r(x.result); }); await new Promise((r) => setTimeout(r, 700)); const tx = db.transaction('notes', 'readwrite'), s = tx.objectStore('notes'), n = await new Promise((r) => { const g = s.get('m2'); g.onsuccess = () => r(g.result); }); n.meeting.dropped = []; s.put(n); await new Promise((r) => { tx.oncomplete = r; }); db.close(); });
  await reopen(q); await q.click('.ai-bring'); ok((await board(q)).Open.some((x) => x.startsWith('1.02')), 'the last meeting’s open items come in as cards'); ok(!q.errs.length, 'no errors', q.errs); await q.context().close();
}

async function phone(browser) {
  console.log('On a phone');
  const p = await start(browser, { ...devices['iPhone 13'] }), cdp = await p.context().newCDPSession(p);
  await p.tap('[data-view="cards"]'); await p.waitForSelector('.ac-board');
  const at = await p.evaluate(() => { const s = document.querySelector('#note-scroll'); return { sw: s.scrollWidth, w: s.clientWidth, x: [...new Set([...document.querySelectorAll('.ac-col')].map((c) => Math.round(c.getBoundingClientRect().left)))] }; }); ok(at.sw <= at.w && at.x.length === 1, 'one list, no sideways scrolling', at); ok((await p.$eval('.ai-title', (t) => t.offsetHeight)) < 50, 'the buttons over it fit in one row');
  ok(!(await p.isVisible('.ac-col[data-col="closed"] .ac-card')) && (await p.isVisible('.ac-col[data-col="hold"] .ac-card')), 'what’s closed is folded up'); await p.tap('.ac-col[data-col="closed"] .ac-h'); ok(await p.isVisible('.ac-col[data-col="closed"] .ac-card'), 'a tap shows it');
  await p.evaluate(() => document.querySelector('.ac-card[data-ai="a1"]').scrollIntoView({ block: 'start' })); const t0 = await top(p);
  await p.tap(card('b1') + ' .ac-text'); await p.waitForSelector('#ai-card .ai-row'); const r = await p.$eval('.acp', (x) => { const b = x.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, sw: x.querySelector('.acp-body').scrollWidth, cw: x.querySelector('.acp-body').clientWidth, W: innerWidth }; }); ok(r.l >= 0 && r.r <= r.W && r.t > 0 && r.sw <= r.cw, 'a tap opens one, from the bottom', r);
  if (OUT) await p.screenshot({ path: `${OUT}/cards-phone-open.png` });
  await p.tap('.acp-close'); ok((await top(p)) === t0, 'and the page is where it was', [t0, await top(p)]);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const c = await p.locator(card('b2') + ' .ac-text').boundingBox(), x = c.x + 40, y = c.y + 10;
  await touch('touchStart', x, y); for (let i = 1; i <= 8; i++) { await touch('touchMove', x, y - i * 12); await p.waitForTimeout(12); } await p.waitForTimeout(120); await touch('touchEnd'); await p.waitForTimeout(350);
  ok(!(await p.isVisible('#ai-card')) && (await top(p)) > t0 + 40 && !(await p.$('.ac-ghost')), 'a scroll that starts on a card scrolls, and opens nothing', [t0, await top(p)]);
  await p.evaluate(() => document.querySelector('.ac-card[data-ai="b4"]').scrollIntoView({ block: 'center' }));
  const f = await p.locator(card('b4') + ' .ac-text').boundingBox(), h = await p.locator('.ac-col[data-col="hold"] .ac-card').boundingBox();
  await touch('touchStart', f.x + 40, f.y + 10); await p.waitForTimeout(480); ok(await p.$('.ac-ghost'), 'held, a card comes up'); for (let i = 1; i <= 6; i++) await touch('touchMove', f.x + 40, f.y + 10 + ((h.y + 20 - f.y - 10) * i) / 6); await p.waitForTimeout(50); await touch('touchEnd'); await p.waitForTimeout(200);
  ok((await kept(p, 'b4')).status === 'hold' && !(await p.isVisible('#ai-card')), 'and can be moved to another part of the list');
  await p.tap(card('b1') + ' .ai-check'); ok((await kept(p, 'b1')).status === 'closed', 'the circle closes one');
  await p.tap('.ac-new'); await p.keyboard.type('Ask about the hoist'); await p.keyboard.press('Enter'); ok((await board(p)).Open.includes('2.06 Ask about the hoist'), 'and one can be added');
  if (OUT) await p.screenshot({ path: `${OUT}/cards-phone.png` });
  ok(!p.errs.length, 'no errors', p.errs); await p.context().close();
}

async function tablet(browser) {
  console.log('On an iPad, with the Pencil');
  const p = await start(browser, { ...devices['iPad Pro 11 landscape'] }, { aiView: 'cards' });
  ok((await p.getAttribute('.ac-new', 'inputmode')) === 'none', 'the keyboard stays away: the Pencil writes');
  await p.tap('.ac-new'); await p.evaluate(() => { const t = document.activeElement; t.value = 'Level the slab edge'; t.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })); });     // as Scribble does
  ok((await kept(p)).meeting.actions.at(-1).text === 'Level the slab edge', 'what the Pencil writes is saved');
  await p.tap('#keybar .enter-key'); ok((await board(p)).Open.includes('2.06 Level the slab edge') && (await p.evaluate(() => document.activeElement.className)) === 'ac-new', 'Enter, on the bar: it’s a card, and the next can be written');
  await p.evaluate(() => { document.activeElement.blur(); document.querySelector('.ai-title').scrollIntoView({ block: 'start' }); });
  const pen = (t, x, y, sel) => p.evaluate(([t, x, y, sel]) => (sel ? document.querySelector(sel) : document).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: 'pen', pointerId: 7, isPrimary: true, button: t === 'pointermove' ? -1 : 0, buttons: 1, clientX: x, clientY: y })), [t, x, y, sel]);
  const a = await p.locator(card('b1') + ' .ac-text').boundingBox(), b = await p.locator('.ac-col[data-col="hold"]').boundingBox();
  await pen('pointerdown', a.x + 10, a.y + 8, card('b1') + ' .ac-text'); await pen('pointermove', a.x + 30, a.y + 8); await pen('pointermove', b.x + 60, b.y + 60); await pen('pointerup', b.x + 60, b.y + 60); await p.waitForTimeout(450);
  ok((await kept(p, 'b1')).status === 'hold', 'the Pencil moves a card without holding it first');
  await p.tap(card('b2') + ' .ac-text'); await p.waitForSelector('#ai-card .ai-row'); const k = await p.evaluate(() => { const r = document.querySelector('.acp').getBoundingClientRect(), q = document.querySelector('#keybar').getBoundingClientRect(); return [r.bottom, q.top]; }); ok(k[0] <= k[1], 'an open card leaves the bar’s keys in reach', k);
  await p.tap('#ai-card .ai-note'); await p.evaluate(() => { const t = document.activeElement; t.setRangeText('Marked in red', t.value.length, t.value.length, 'end'); t.dispatchEvent(new InputEvent('input', { bubbles: true })); }); await p.tap('#keybar .enter-key'); ok(/Marked in red\n\s*•/.test((await p.inputValue('#ai-card .ai-note'))), 'and they work in its notes', await p.inputValue('#ai-card .ai-note'));
  if (OUT) await p.screenshot({ path: `${OUT}/cards-pad.png` });
  ok(!p.errs.length, 'no errors', p.errs); await p.context().close();
}

async function words(browser) {
  console.log('Who, and where a card goes');
  const p = await (await browser.newContext({ serviceWorkers: 'block' })).newPage(); await p.goto(URL_);
  const r = await p.evaluate(async () => {
    const C = await import('./js/cards.js'), set = (a, s) => { a.status = s; }, mv = (a, ps, by, f, t, n = '') => { const x = { owner: ps.join(', '), status: 'open', due: '2026-01-02', ...a }, did = C.moveTo(x, ps, by, f, t, n, set); return [did, x.owner, x.status, x.due]; };
    return { ini: ['Maria Lopez', 'ACME', 'J. R. Smith', 'Élodie', 'Con Ed (utility)', '', '李 雷'].map(C.initials), same: C.tint('Maria Lopez') === C.tint(' maria lopez '),
      moves: [mv({}, ['A', 'B'], 'person', 'p:a', 'p:b', 'B'), mv({}, ['A'], 'person', 'p:a', 'none'), mv({}, [], 'person', 'none', 'p:c d', 'C D'), mv({ status: 'closed' }, ['A'], 'person', 'closed', 'p:a', 'A'), mv({ status: 'closed' }, ['A'], 'person', 'closed', 'p:b', 'B'),
        mv({}, ['A'], 'status', 'open', 'open'), mv({}, ['A'], 'target', 'late', 'later'), mv({}, ['A'], 'target', 'late', 'closed'), mv({ status: 'closed' }, ['A'], 'target', 'closed', 'later')], none: C.columns([], 'person').map((c) => c.title) };
  });
  ok(J(r.ini) === J(['ML', 'AC', 'JS', 'ÉL', 'CE', '?', '李雷']) && r.same, 'initials, and a color that stays theirs', r.ini);
  ok(J(r.moves) === J([[true, 'B', 'open', '2026-01-02'], [true, '', 'open', '2026-01-02'], [true, 'C D', 'open', '2026-01-02'], [true, 'A', 'open', '2026-01-02'], [true, 'B', 'open', '2026-01-02'], [false, 'A', 'open', '2026-01-02'], [false, 'A', 'open', '2026-01-02'], [true, 'A', 'closed', '2026-01-02'], [true, 'A', 'open', '2026-01-02']]), 'what a move changes', r.moves);
  ok(J(r.none) === J(['No one yet', 'Closed']), 'with nothing in it', r.none); await p.context().close();
}

(async () => {
  const browser = await chromium.launch(), only = process.argv[2], parts = { computer, moving, phone, tablet, words };
  for (const [k, f] of Object.entries(parts)) if (!only || only === k) { try { await f(browser); } catch (e) { ok(false, `${k} ran to its end`, (e.stack || e.message).split('\n').slice(0, 6).join(' | ')); } }
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
