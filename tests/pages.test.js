// Pages: everything about a subject in one place, links and Markdown, the buttons for writing on a phone or iPad.
// Run: node tests/pages.test.js [brain|write|notes|touch]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };
const seed = (p, many) => p.evaluate(async (many) => {
  const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); }, iso = (k, t = '10:00') => new Date(`${day(k)}T${t}`).toISOString();
  const A = (o) => ({ status: 'open', done: false, due: '', created: day(-21), note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], ...o }), P = (...l) => l.map(([name, company]) => ({ name, company }));
  const ppl = P(['Dana Cole', 'Cole Architects'], ['Maria Lopez', 'Apex Mechanical']), T = (id, head, text, topic) => ({ id, type: 'text', head, text, ...(topic ? { topic } : {}) });
  const M = (id, no, k, blocks, actions, title) => ({ id, type: 'meeting', title: title || `Team check-in #${no}`, project: 'Maple St', created: iso(k), updated: iso(k), blocks, meeting: { series: title ? '' : 'Team check-in', number: no, when: iso(k), next: '', location: 'Trailer', purpose: '', attendees: ppl, actions } });
  const bo = { id: 'x1', seq: 1, text: 'Get the boiler submittal', owner: 'Maria Lopez', due: day(-3) };
  const notes = [
    M('m1', 1, -21, [T('a1', 'Schedule', '• Boiler room slab pours Friday\n\t◦ If the rain stops\n• Steel is two weeks out', 't1'), T('a2', 'Roof', '• Two drains to add', 't2')], [A(bo)]),
    M('m2', 2, -14, [T('b1', 'Schedule', '• Steel arrives the 20th', 't1'), T('b2', 'Roof', '• Membrane is on order', 't2')], [A({ ...bo, carried: true, from: 1, note: 'Waiting on the factory' })]),
    { id: 's1', type: 'note', title: 'Cellar walk', project: 'Maple St', created: iso(-5), updated: iso(-5), blocks: [T('f1', '', 'The boilerplate is fine\nThe DFB needs a pad')] },
    { id: 'r1', type: 'submittal', title: 'Boilers', project: 'Maple St', created: iso(-1), updated: iso(-1), blocks: [], rec: { no: '12', ref: '23 52 00', moves: [{ id: 'k', who: 'Dana Cole', at: day(-6) }] } },
    { id: 'j1', type: 'journal', day: day(-2), created: iso(-2), updated: iso(-2), blocks: [], items: [{ id: 'l1', text: 'Call about the [[Boiler]]', indent: 0 }, { id: 'l2', text: 'Ships in six weeks', indent: 1 }, { id: 'l3', text: 'Boiler price is up', indent: 0 }, { id: 'l4', text: 'Ask [[Fire pump]] people, and [[fire pump]] again', indent: 0 }] },
    { id: 'pg', type: 'page', title: 'Boiler', created: iso(-30), updated: iso(-30), blocks: [], items: [{ id: 'q1', text: 'What to check', indent: 0 }, { id: 'q2', text: 'Flue size', indent: 1 }, { id: 'q3', text: 'Gas pressure', indent: 1 }, { id: 'q4', text: 'Who makes them', indent: 0 }] },
    { id: 'p2', type: 'page', title: 'Roof', project: 'Maple St', created: iso(-9), updated: iso(-9), blocks: [], items: [{ id: 'u1', text: 'alias:: Roofing, Membrane', indent: 0 }, { id: 'u2', text: 'Warranty is 20 years', indent: 0 }] },
    ...Array.from({ length: many }, (_, i) => M('w' + i, 0, -40 - i, [T('v' + i, 'Progress', Array.from({ length: 30 }, (_, k) => `• Line ${k} about the formwork and the crane on level ${i}`).join('\n'))], [], `Old meeting ${i}`)),
  ];
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res) => { tx.oncomplete = res; }); db.close();
}, many);
async function start(browser, o, at, many = 0) {
  const c = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/New_York', acceptDownloads: true, ...o });
  await c.addInitScript(() => { delete window.showSaveFilePicker; try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off' })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* the blank page */ } });
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack || e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p, many); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 5);
  return { c, p, errs };
}
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/pages-${n}.png` }); };
const noteOf = (p, id) => p.evaluate((id) => JSON.parse(JSON.stringify(window.__notesmith.notes.find((n) => n.id === id || n.title === id) || null)), id);
const page = (p, id) => noteOf(p, id).then((n) => n && n.items.map((x) => '-'.repeat(x.indent) + x.text));
const brain = async (p) => { await p.waitForFunction(() => document.querySelector('.jn-brain h3')); return p.$$eval('.jn-brain .qs-i', (l) => l.map((x) => x.querySelector('.qs-t').textContent.replace(/\s+/g, ' ').trim())); };
const acs = (p) => p.$$eval('.jn-ac .jn-ac-t', (l) => l.map((x) => x.textContent));
const edit = (p, k) => p.click(`.jn-item >> nth=${k} >> .jn-md`);

(async () => {
  const only = process.argv.slice(2), want = (s) => !only.length || only.includes(s), browser = await chromium.launch(), PC = { viewport: { width: 1280, height: 860 } };
  if (want('brain')) {
    const { c, p, errs } = await start(browser, PC, '#/n/pg');
    console.log('What a page gathers');
    let l = await brain(p);
    ok(l.includes('Boiler price is up') && l.includes('Boiler room slab pours Friday') && l.some((x) => /Get the boiler submittal/.test(x)), 'every line that says its name, from days, meetings and action items', l);
    ok(l.includes('If the rain stops') && !l.includes('Steel is two weeks out'), 'with what’s under a line, not what’s beside it', l);
    ok(!l.some((x) => /boilerplate|DFB/.test(x)), 'whole words only', l);
    ok(!l.some((x) => /Call about the/.test(x)) && /Call about the/.test(await p.textContent('.jn-refs:not(.jn-brain)')), 'a line that links to it is under Linked references, once');
    ok(l.filter((x) => /Get the boiler submittal/.test(x)).length === 1, 'an item carried over is there once', l);
    await shot(p, 'boiler');
    await p.click('.jn-brain [data-kind="item"]'); l = await brain(p); ok(l.some((x) => /boiler submittal/.test(x)) && !l.includes('Boiler price is up'), 'only the action items', l);
    await p.click('.jn-brain [data-kind=""]');
    await p.click('.jn-brain .qs-i:has-text("slab pours")'); await p.waitForSelector('.at-flash'); ok(/m1$/.test(p.url()), 'a tap opens the very line');
    await p.goBack(); await p.waitForSelector('.jn-brain h3');
    await p.click('[data-aka]'); await p.fill('#page-aka', 'DFB, [[Heating plant]]'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    ok(J((await page(p, 'pg'))[0]) === J('alias:: DFB, Heating plant'), 'other names are a line on the page', await page(p, 'pg'));
    l = await brain(p); ok(l.includes('The DFB needs a pad'), 'and lines with one of them show too', l);
    await p.evaluate(() => { location.hash = '#/n/p2'; }); await p.waitForFunction(() => /Roof/.test(document.querySelector('.jn-pagetitle, .jn-pagehead').textContent + (document.querySelector('.jn-pagehead input') || {}).value)); await p.waitForTimeout(200);
    l = await brain(p); ok(l.includes('Two drains to add') && l.includes('Membrane is on order'), 'what was said under a topic with its name', l);
    ok(/Also called/.test(await p.textContent('.jn-item >> nth=0')), 'the line with the other names reads plainly');
    await p.evaluate(() => { location.hash = '#/n/j1'; }); await p.waitForTimeout(200);

    console.log('All the pages');
    await p.click('#new-pages'); await p.waitForSelector('.pg-r'); await p.click('.pg-list .jn-forb'); await p.click('.menu [data-v="all"]'); await p.waitForSelector('.pp-c:has-text("All pages")');
    ok((await p.$$('.pg-list .pg-r')).length === 2 && /1 link/.test(await p.textContent('.pg-r:has-text("Boiler")')), 'every page, with how many lines link to it');
    ok(/Fire pump 2/i.test(await p.textContent('.pg-list')), 'names linked to that have no page yet', await p.textContent('.pg-list'));
    await p.click('.pg-r:has-text("Roof") .pg-star'); ok(/Favorites/.test(await p.textContent('.pg-list .pp-c >> nth=0')), 'a favorite goes first');
    await p.click('[data-do="sort:az"]'); ok(/^Boiler/.test(await p.textContent('.pp-c:has-text("All pages") .pg-r >> nth=0')), 'A to Z'); await shot(p, 'all');
    await p.fill('.pg-in', 'membrane'); ok((await p.$$('.pg-list .pg-r')).length === 1 && /Roof/.test(await p.textContent('.pg-r')), 'found by another name');
    await p.fill('.pg-in', 'roof'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); ok(/p2$/.test(p.url()), 'Enter opens the one with that name');
    await p.click('#new-pages'); await p.fill('.pg-in', 'steel'); await p.keyboard.press('Enter'); await p.waitForSelector('.jn-brain .qs-i');
    l = await brain(p); ok((await noteOf(p, 'Steel')) && l.includes('Steel arrives the 20th') && l.includes('Steel is two weeks out'), 'a new one starts with what’s already known', l);
    await p.click('#new-meets'); await p.waitForTimeout(300); await p.click('#new-pages'); await p.waitForSelector('.pg-r'); ok((await p.$$eval('.pg-r .pp-t', (x) => x.map((y) => y.textContent))).includes('Steel'), 'and is kept with nothing written on it');
    await p.click('[data-do="want"]'); await p.waitForTimeout(300); ok(!!(await noteOf(p, 'Fire pump')) || /Fire pump/i.test(await p.inputValue('.jn-pagehead input').catch(() => p.textContent('.jn-pagehead'))), 'a tap makes the page that was missing');

    console.log('In a project, and from a search');
    await p.evaluate(() => { location.hash = '#/p/Maple%20St'; }); await p.waitForSelector('#note-proj .pp-c');
    ok(/Roof/.test(await p.textContent('#note-proj .pp-c:has(h2:text("Pages"))')) && !/Roof/.test(await p.textContent('#note-proj .pp-c:has(h2:text("Notes"))')), 'its pages have their own card');
    await p.click('#note-proj .pp-c:has(h2:text("Pages")) .pp-l'); await p.fill('#page-name', 'elevator'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    ok(((await noteOf(p, 'Elevator')) || {}).project === 'Maple St', 'a new one belongs to the project', await noteOf(p, 'Elevator'));
    await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.fill('.qs-in', 'factory'); await p.waitForSelector('.qs .qs-make'); ok(/Make a page called “factory”/.test(await p.textContent('.qs-make')), 'a search offers a page');
    await p.fill('.qs-in', 'boiler'); await p.waitForFunction(() => document.querySelectorAll('.qs .qs-i').length > 3); ok(!(await p.$('.qs-make')), 'but not one there is');
    await p.fill('.qs-in', 'factory'); await p.waitForSelector('.qs .qs-make'); await p.click('.qs-make'); await p.waitForTimeout(300); ok(!!(await noteOf(p, 'Factory')), 'and makes it');
    ok(!errs.length, 'no errors', errs); await c.close();
  }
  if (want('write')) {
    const { c, p, errs } = await start(browser, PC, '#/n/pg');
    console.log('Writing on a page, with a keyboard');
    await edit(p, 3); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('/to'); await p.waitForSelector('.jn-ac'); ok(J((await acs(p)).filter((x) => x !== 'Send to a meeting')) === J(['To do', 'Photo', 'Link to a page', 'Today', 'Tomorrow']), '/ offers what can go in', await acs(p));
    await p.keyboard.press('Enter'); await p.keyboard.type('Call Lochinvar'); ok((await page(p, 'pg'))[4] === 'TODO Call Lochinvar' && !!(await p.$('.jn-item >> nth=4 >> .jn-box')), 'To do gives it a box', await page(p, 'pg'));
    await p.keyboard.type(' /today'); await p.waitForSelector('.jn-ac'); await p.keyboard.press('Enter'); const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    ok((await page(p, 'pg'))[4].startsWith(`TODO Call Lochinvar [[${today}]]`), 'Today puts in the day', await page(p, 'pg'));
    await p.keyboard.press('Enter'); await p.keyboard.type('/smaller'); await p.keyboard.press('Enter'); await p.keyboard.type('Notes'); ok((await page(p, 'pg'))[5] === '## Notes', 'a heading', await page(p, 'pg'));
    await p.keyboard.press('Enter'); await p.keyboard.type('a 1/2 in. and/or b'); ok(!(await p.$('.jn-ac')), 'a / in a word is only a /');
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    ok(!/20\d\d-/.test(await p.textContent('.jn-dayl')), 'a day reads as a day', await p.textContent('.jn-dayl')); await shot(p, 'write');
    await p.click('.jn-dayl'); await p.waitForTimeout(300); ok(/Linked to this day/.test(await p.textContent('#note-journal')) && /Call Lochinvar/.test(await p.textContent('.jn-refs')), 'and opens it, where the line shows');
    await p.goBack(); await p.waitForSelector('.jn-fold');

    console.log('Folding');
    const seen = () => p.$$eval('.jn-item', (l) => l.filter((x) => !x.hidden).length), all0 = await seen();
    await p.hover('.jn-item >> nth=0'); await p.click('.jn-item >> nth=0 >> .jn-fold'); ok(await seen() === all0 - 2, 'what’s under a line folds away'); await shot(p, 'folded');
    await edit(p, 0); await p.keyboard.press('End'); await p.keyboard.press('ArrowDown'); ok(await p.evaluate(() => document.activeElement.value) === 'Who makes them', 'the arrow keys pass over it');
    await p.keyboard.press('Escape'); await edit(p, 0); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('Beside'); ok(J((await page(p, 'pg')).slice(0, 5)) === J(['What to check', '-Flue size', '-Gas pressure', 'Beside', 'Who makes them']), 'Enter goes after what’s folded', await page(p, 'pg'));
    await p.keyboard.press('ArrowUp'); await p.keyboard.press('Control+ArrowDown'); ok(await seen() === all0 + 1, 'Ctrl+↓ opens it'); await p.keyboard.press('Control+ArrowUp'); ok(await seen() === all0 - 1, 'Ctrl+↑ folds it');
    await p.keyboard.press('Escape'); await p.waitForTimeout(900); await p.reload(); await p.waitForSelector('.jn-folded'); ok(await seen() === all0 - 1, 'it’s as it was when you come back');
    await p.keyboard.press('Control+k'); await p.fill('.qs-in', 'gas pressure'); await p.waitForSelector('.qs .qs-line'); await p.click('.qs .qs-line'); await p.waitForTimeout(500); ok(await seen() === all0 + 1, 'a search opens what hides a line');

    console.log('Moving lines');
    await edit(p, 0); await p.keyboard.press('Alt+Shift+ArrowDown'); ok(J((await page(p, 'pg')).slice(0, 4)) === J(['Beside', 'What to check', '-Flue size', '-Gas pressure']) && await p.evaluate(() => document.activeElement.value) === 'What to check', 'Alt+Shift+↓ moves a line with those under it, and you stay in it', await page(p, 'pg'));
    await p.keyboard.press('Tab'); ok((await page(p, 'pg'))[2] === '--Flue size', 'Tab takes them along', await page(p, 'pg')); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Alt+Shift+ArrowUp'); ok((await page(p, 'pg'))[0] === 'What to check' && (await page(p, 'pg'))[3] === 'Beside', 'and back', await page(p, 'pg'));
    ok(J(await p.$$eval('.jn-item', (l) => l.map((x) => x.dataset.id))) === J((await noteOf(p, 'pg')).items.map((x) => x.id)), 'what’s shown is what’s kept');
    await p.keyboard.press('Control+Enter'); ok((await page(p, 'pg'))[0] === 'TODO What to check', 'Ctrl+Enter makes it a to-do'); await p.keyboard.press('Control+Enter'); await p.keyboard.press('Control+Enter'); ok((await page(p, 'pg'))[0] === 'What to check', 'done, then a plain line', await page(p, 'pg'));
    await p.keyboard.press('Escape');

    console.log('Out of Notesmith');
    await p.click('#note-menu'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('.menu button:has-text("Save as Markdown")')]), md = require('fs').readFileSync(await d.path(), 'utf8');
    ok(d.suggestedFilename() === 'Boiler.md' && md.startsWith('- What to check\n\t- Flue size\n\t- Gas pressure\n- Beside\n'), 'a page saves as Markdown, as Logseq keeps it', md);
    ok(!errs.length, 'no errors', errs); await c.close();
  }
  if (want('notes')) {
    const { c, p, errs } = await start(browser, PC, '#/n/m2');
    console.log('Links and Markdown in notes and minutes');
    const TA = '.blk-text[data-id="b1"] .tb-ta', blk = () => noteOf(p, 'm2').then((n) => n.blocks.find((b) => b.id === 'b1')), marks = async () => (await blk()).fmt.map((r) => [(r[0]), r[1], r[2]]), said = async (k) => { const b = await blk(); return (b.fmt || []).filter((r) => r[2][k]).map((r) => b.text.slice(r[0], r[1])); };
    await p.click(TA); await p.keyboard.press('Control+End'); await p.keyboard.type('. **Sign off** is *late*, ~~March~~ ==April==. Load 5*4*3, a_b_c ');
    let b = await blk(); ok(b.text === '• Steel arrives the 20th. Sign off is late, March April. Load 5*4*3, a_b_c ', 'the marks go, the words stay', b.text);
    ok(J(await said('b')) === J(['Sign off']) && J(await said('i')) === J(['late']) && J(await said('s')) === J(['March']) && J(await said('h')) === J(['April']), 'bold, italic, struck and highlighted', await marks());
    await p.keyboard.type('See [[boi'); await p.waitForSelector('.jn-ac'); ok((await acs(p))[0] === 'Boiler' && /Page/.test(await p.textContent('.jn-ac-i >> nth=0')), '[[ offers your pages', await p.textContent('.jn-ac'));
    await p.keyboard.press('Enter'); await p.keyboard.type(' now and [[Chase wall]] too, [code](https://example.com/a)'); b = await blk();
    ok(b.text.endsWith('See Boiler now and Chase wall too, code') && J(b.fmt.filter((r) => r[2].a).map((r) => r[2].a)) === J(['page:Boiler', 'page:Chase wall', 'https://example.com/a']), 'a link is the page’s name; a web address is a link', b);
    await p.keyboard.press('Control+z'); b = await blk(); ok(b.text.endsWith('[code](https://example.com/a)'), 'undo gives back what was typed', b.text); await p.keyboard.press('Control+y'); await shot(p, 'note');
    const at = b.text.indexOf('Boiler') + 3; await p.evaluate(([s, at]) => { const t = document.querySelector(s); t.focus(); t.setSelectionRange(at, at); t.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); }, [TA, at]); await p.waitForSelector('.ln-go:not([hidden])');
    ok(/Boiler/.test(await p.textContent('.ln-go')), 'where the cursor is in a link, a button opens it'); await shot(p, 'note-go'); await p.click('.ln-go'); await p.waitForTimeout(300); ok(/pg$/.test(p.url()) && await p.$eval('.ln-go', (x) => x.hidden), 'it opens the page');
    let l = await brain(p); ok(l.some((x) => /^Steel arrives the 20th/.test(x)), 'which has that line', l);
    await p.goBack(); await p.waitForSelector(TA); await p.click(TA); await p.evaluate((s) => { const t = document.querySelector(s), i = t.value.indexOf('Steel'); t.setSelectionRange(i, i + 5); }, TA); await p.click('#keybar [data-key="link"]');
    b = await blk(); ok(b.fmt.some((r) => r[2].a === 'page:Steel' && r[0] === 2 && r[1] === 7), 'the [[ ]] key links the words picked', b.fmt); await p.click('#keybar [data-key="link"]'); ok(!(await blk()).fmt.some((r) => r[2].a === 'page:Steel'), 'and again, takes the link off');
    await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.type('# Big news'); b = await blk(); const last = b.fmt[b.fmt.length - 1]; ok(/Big news$/.test(b.text) && !/#/.test(b.text) && last[2].z === 150 && last[2].b === 1, '# and a space makes a heading', b);
    ok(!/page:/.test(await p.evaluate(async () => { const F = await import('./js/format.js'), b = window.__notesmith.notes.find((n) => n.id === 'm2').blocks.find((x) => x.id === 'b1'); return F.inlineHTML ? F.inlineHTML(b.text, b.fmt) : ''; })), 'what’s sent or printed has the words, not the link');
    await p.evaluate(() => { location.hash = '#/n/pg'; }); await p.waitForSelector('.jn-pagehead'); await p.evaluate(() => window.__renamed = 0);
    const ti = await p.$('.jn-pagehead input, .jn-pagetitle'); await ti.click(); await p.keyboard.press('Control+a'); await p.keyboard.type('Boiler plant'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    b = await blk(); ok(b.fmt.some((r) => r[2].a === 'page:Boiler plant'), 'a renamed page keeps its links, in notes too', b.fmt);
    ok(!errs.length, 'no errors', errs); await c.close();
  }
  if (want('touch')) for (const [name, dev] of [['iPad', { ...devices['iPad Pro 11 landscape'], deviceScaleFactor: 1 }], ['iPhone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }]]) {
    const { c, p, errs } = await start(browser, dev, '#/n/pg', 250);
    console.log(`On the ${name}`);
    const key = async (k) => { await p.tap(`#jn-bar [data-jn="${k}"]`); await p.waitForTimeout(60); }, val = () => p.evaluate(() => document.activeElement.value);
    await brain(p); ok(await p.$eval('#jn-bar', (x) => x.hidden), 'the buttons wait');
    const y0 = (await (await p.$('.jn-item >> nth=3')).boundingBox()).y; await p.tap('.jn-item >> nth=3 >> .jn-md'); await p.waitForTimeout(150);
    ok(!(await p.$eval('#jn-bar', (x) => x.hidden)) && (await (await p.$('.jn-item >> nth=3')).boundingBox()).y === y0, 'they come when a line is tapped, and the page doesn’t move');
    const fits = await p.$$eval('#jn-bar button', (l) => l.filter((x) => x.offsetParent).map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), r.right <= innerWidth && r.bottom <= innerHeight]; })); ok(fits.every((x) => x[0] >= 34 && x[1] >= 44 && x[2]), 'all in reach, and big enough', fits);
    await key('in'); ok((await page(p, 'pg'))[3] === '-Who makes them' && await val() === 'Who makes them', 'in', await page(p, 'pg')); await key('out'); ok((await page(p, 'pg'))[3] === 'Who makes them', 'out');
    await key('task'); ok(await val() === 'TODO Who makes them', 'to do'); await key('task'); await key('task'); ok(await val() === 'Who makes them', 'done, then plain', await val());
    await key('up'); ok((await page(p, 'pg'))[0] === 'Who makes them' && await val() === 'Who makes them', 'up', await page(p, 'pg')); await key('down'); ok((await page(p, 'pg'))[3] === 'Who makes them', 'down');
    await key('page'); await p.waitForSelector('.jn-ac'); await p.keyboard.type('ro'); const box = await (await p.$('.jn-ac')).boundingBox(), bar = await (await p.$('#jn-bar')).boundingBox(); ok(box.y >= 0 && box.y + box.height <= bar.y + bar.height, 'a link’s pages show');
    await p.tap('.jn-ac-i:has-text("Roof")'); ok((await page(p, 'pg'))[3] === 'Who makes them [[Roof]]', 'and go in', await page(p, 'pg'));
    await key('slash'); await p.waitForSelector('.jn-ac'); ok((await acs(p)).length > 8, '＋ has the rest', await acs(p)); await shot(p, name + '-more'); await p.tap('.jn-ac-i:has-text("Tomorrow")'); ok(/\[\[\d{4}-\d\d-\d\d\]\]/.test(await val()), 'like a date', await val());
    await key('proj'); await p.waitForSelector('.menu-scrim'); ok(/Maple St/.test(await p.textContent('.menu')), 'a project', await p.textContent('.menu')); await p.evaluate(() => document.querySelector('.menu-scrim').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); await p.waitForTimeout(150);
    if (name === 'iPad') {
      if (await p.$eval('#jn-bar', (x) => x.hidden)) await p.tap('.jn-item >> nth=3 >> .jn-md');
      await p.waitForFunction(() => document.activeElement.matches('.jn-item textarea')); await p.evaluate(() => { const t = document.activeElement; t.setSelectionRange(t.value.length, t.value.length); });
      const v = await val(); await key('bksp'); ok(await val() === v.slice(0, -1), '⌫'); await key('enter'); ok(await val() === '' && (await page(p, 'pg')).length === 5, '↵ starts a line');
      const im = () => p.evaluate(() => document.activeElement.matches('.jn-ta') && document.activeElement.inputMode), m0 = await im(); await p.keyboard.type('Pump'); await key('kbd'); ok(await im() && await im() !== m0 && await val() === 'Pump', '⌨ brings the keyboard up, and you stay in the line', [m0, await im(), await val()]); await key('kbd'); ok(await im() === m0, 'and puts it away'); await p.evaluate(() => { const t = document.activeElement; t.setSelectionRange(4, 4); });
    }
    await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(150); ok(await p.$eval('#jn-bar', (x) => x.hidden), 'and go when you’re done');
    await p.tap('.jn-item >> nth=0 >> .jn-fold'); ok(await p.$eval('.jn-item >> nth=1', (x) => x.hidden), 'a tap folds');
    if (name === 'iPhone') { await p.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(400); }
    await p.tap('#new-pages'); await p.waitForSelector('.pg-r'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !(await p.evaluate(() => document.activeElement.matches('.pg-in'))), 'the pages fit, and no keyboard comes up by itself'); await shot(p, name + '-all');
    const t = Date.now(); await p.tap('.pg-r:has-text("Boiler") .pp-r'); await brain(p); ok(Date.now() - t < 2500, 'quick with 250 old meetings', Date.now() - t);
    await p.evaluate(() => { location.hash = '#/n/m2'; }); await p.waitForSelector('.blk-text[data-id="b1"] .tb-ta'); await p.tap('.blk-text[data-id="b1"] .tb-ta'); await p.keyboard.press('Control+End'); await p.keyboard.type(' [[roo'); await p.waitForSelector('.jn-ac'); await p.tap('.jn-ac-i >> nth=0');
    const b = (await noteOf(p, 'm2')).blocks.find((x) => x.id === 'b1'); ok(/Roof$/.test(b.text) && b.fmt.some((r) => r[2].a === 'page:Roof'), 'a link in a note', b); await shot(p, name + '-note');
    ok(!errs.length, 'no errors', errs); await c.close();
  }
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
