// The looks: every screen in each of them on a computer, an iPad and an iPhone (words that can be read, nothing too wide),
// the phone's bar at the bottom, the line icons, a note's own font, ink and paper, handwriting in Night, and the old notebooks.
// Run: node tests/looks.test.js [screens|pick|notes|phone|own]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, process.env.FULL ? 60000 : 1200))); if (!c) failed++; };
const LOOKS = ['office', 'site', 'paper', 'night', 'sheet'], NAMES = { office: 'Office', site: 'Jobsite', paper: 'Fine paper', night: 'Night', sheet: 'Drawing sheet', aged: 'Worn notebook', classic: 'Classic notebook' };
const DEV = { computer: { viewport: { width: 1320, height: 860 } }, iPad: devices['iPad Pro 11'], iPhone: devices['iPhone 13'] };

const seed = (p) => p.evaluate(async () => {
  const pad = (k) => String(k).padStart(2, '0'), day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }, iso = (k) => new Date(day(k) + 'T10:00').toISOString();
  const A = (o) => ({ owner: '', status: 'open', done: o.status === 'closed', note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], due: '', created: day(-20), ...o }), T = (id, text = '', o = {}) => ({ id, type: 'text', text, ...o });
  const ppl = [['Sam Hill', 'Builder', 'present'], ['Maria Lopez', 'Apex Electric', 'present'], ['Dana Cole', 'Architect', 'absent']].map(([name, company, at]) => ({ name, company, at }));
  const mt = (o) => ({ series: 'OAC Meeting', number: 2, when: iso(-7), attendees: ppl, dropped: [], actions: [], location: 'Site trailer', purpose: '', next: iso(5), actionsAt: '', ...o });
  const old = { font: 'hand', size: 20, color: '#1a237e', paper: 'cream', lines: 'ruled', spacing: 'compact' };      // (as every note had it, before there were looks)
  const doc = (id, type, title, project, k, blocks, o = {}) => ({ id, type, title, project, created: iso(k), updated: iso(k), style: old, blocks, ...o });
  const notes = [
    doc('m2', 'meeting', 'OAC Meeting #2', 'Maple St', -7, [T('m2t', 'Schedule\n• Steel arrives the 20th')], { meeting: mt({ actions: [A({ id: 'a1', seq: 1, text: 'Submit the panel schedule', owner: 'Maria Lopez', due: day(-4) }), A({ id: 'a2', seq: 2, text: 'Send the lookahead', owner: 'Sam Hill', due: day(3) }), A({ id: 'a3', seq: 3, text: 'Door schedule', status: 'hold' })] }) }),
    doc('n1', 'note', 'Lobby options', 'Maple St', -3, [T('n1a', 'Three fixtures to price by Friday', { fmt: [[0, 5, { c: '#8b0000' }], [6, 14, { h: '#ffff00' }], [24, 33, { b: 1 }]] }), { id: 'ik', type: 'ink', w: 300, h: 60, width: 3.5, color: '#1a237e', strokes: [[[10, 20, 0, 0.5], [90, 40, 10, 0.5], [160, 15, 20, 0.5]]] }, T('n1c', 'After it')]),
    doc('n2', 'note', 'In red', 'Maple St', -2, [T('n2a', 'Typed in red')], { style: { ...old, font: 'typewriter', color: '#c62828', paper: 'yellow' } }),
    { id: 'r1', type: 'rfi', title: 'Stair landing', project: 'Maple St', created: iso(-9), updated: iso(-9), blocks: [T('r1t')], rec: { no: '041', ref: 'A-201', due: day(-1), done: '', result: '', moves: [{ who: 'Dana Cole', at: day(-9), note: '' }] } },
    { id: 'j1', type: 'journal', title: '', day: day(-1), created: iso(-1), updated: iso(-1), blocks: [T('j1t')], items: [{ id: 'l1', text: 'Delay: Rain (weather, 2 days) [[Maple St]]', indent: 0 }, { id: 'l2', text: 'TODO Call the **inspector** [[Maple St]]', indent: 0 }] },
    { id: 'pg', type: 'page', title: 'Boiler', project: 'Maple St', created: iso(-5), updated: iso(-5), blocks: [T('pgt')], items: [{ id: 'q1', text: 'Flue size', indent: 0 }, { id: 'q2', text: 'Gas pressure', indent: 1 }] },
    doc('o1', 'note', 'Not of a project', '', -1, [T('o1t')]),
  ];
  const db = await new Promise((res, rej) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction(['notes'], 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close();
});
async function start(browser, o, prefs = {}) {
  const c = await browser.newContext({ ...o, serviceWorkers: 'block' }), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await c.addInitScript((s) => { delete window.showSaveFilePicker; try { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, { ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false', startDay: 'off', ...prefs });
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_); await p.waitForSelector('.pl-i');
  return { c, p, errs };
}
const go = async (p, h) => { await p.evaluate((h) => { location.hash = h; }, h); await p.waitForTimeout(160); };
const wear = (p, id) => p.evaluate((id) => { localStorage.setItem('look', id); }, id).then(() => pick(p, id));
/** Through the menu, as you would. */
async function pick(p, id) { await p.click('#app-menu'); await p.click('.menu [data-v="look"]'); await p.click(`[data-look-pick="${id}"]`); await p.click('.lk-dlg .primary'); await p.waitForSelector('.lk-dlg', { state: 'detached' }); }
const shut = async (p) => { for (let i = 0; i < 4 && await p.$('.menu-scrim, dialog[open]'); i++) { const m = await p.$('.menu-scrim'); if (m) await m.dispatchEvent('pointerdown'); else await p.keyboard.press('Escape'); await p.waitForTimeout(80); } };

/** What can't be read (the contrast of each word with what's behind it), and what's too wide. */
const check = (p) => p.evaluate(() => {
  const parse = (s) => { const m = s.match(/[\d.]+/g); if (!m) return [0, 0, 0, 0]; if (/^color\(srgb/.test(s)) return [m[0] * 255, m[1] * 255, m[2] * 255, m[3] === undefined ? 1 : +m[3]]; return [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1), lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const bad = [], seen = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const test = (e, text) => {
    if (seen.has(e) || !text.trim() || e.closest('[hidden], script, style, .lk-mini, .ph-open, [disabled], .blk-photo')) return; seen.add(e);
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e); if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || parseFloat(cs.fontSize) === 0) return;
    const at = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 20))), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); if (!at || !(at === e || e.contains(at) || at.contains(e))) return;      // (covered)
    let stack = [], op = 1; for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x), b = parse(c.backgroundColor); op *= parseFloat(c.opacity); if (b[3] > 0) { stack.push(b); if (b[3] === 1) break; } }
    let bg = [255, 255, 255, 1]; for (const b of stack.reverse()) bg = over(b, bg);
    let fg = parse(cs.color); if (!fg[3]) return;      // (an empty box’s tick)
    fg = over([fg[0], fg[1], fg[2], fg[3] * op], bg);
    const k = ratio(fg, bg), big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && cs.fontWeight >= 600), need = op < 0.75 ? 2 : big || /^.{1,2}$/u.test(text.trim()) && /\p{So}|\p{Extended_Pictographic}/u.test(text) ? 3 : 4.4;      // (a sign on its own needs less than words)
   
    if (k < need) bad.push([text.trim().slice(0, 30), +k.toFixed(2), (e.id ? '#' + e.id : e.className || e.tagName).toString().slice(0, 40), cs.color, bg.slice(0, 3).map(Math.round).join()]);
  };
  for (let n; (n = w.nextNode());) test(n.parentElement, n.data);
  for (const t of document.querySelectorAll('textarea, input:not([type=checkbox]):not([type=date]):not([type=file])')) if (t.value) test(t, t.value);
  const sc = document.querySelector('#note-scroll'), wide = [document.documentElement.scrollWidth > innerWidth && 'the page', sc.offsetParent && sc.scrollWidth > sc.clientWidth + 1 && 'the note', (() => { const e = document.querySelector('.sp-fonts [data-font=""]'); return e && e.scrollWidth > e.clientWidth + 1 && 'the font’s name'; })(), document.querySelector('#note-list').scrollWidth > document.querySelector('#note-list').clientWidth + 1 && 'the list'].filter(Boolean);
  return { bad, wide };
});

/** Every screen. */
async function screens(browser, only) {
  const list = { list: '', project: '#/p/Maple St', minutes: '#/n/m2', note: '#/n/n1', red: '#/n/n2', day: '#/n/j1', page: '#/n/pg', meetings: '#/meetings', pages: '#/pages', rfi: '#/n/r1' };
  await Promise.all(Object.entries(DEV).filter(([k]) => !only || k === only).map(async ([dev, o]) => {
    const { c, p, errs } = await start(browser, o, { look: LOOKS[0] });
    for (const look of LOOKS) {
      await go(p, ''); await wear(p, look); const bad = {}, wide = [];
      const see = async (name) => { const r = await check(p); if (r.bad.length) bad[name] = r.bad; if (r.wide.length) wide.push(name + ': ' + r.wide.join()); if (OUT) await p.screenshot({ path: `${OUT}/look-${look}-${dev}-${name}.png` }); };
      for (const [name, h] of Object.entries(list)) { await go(p, h); await see(name); }
      await go(p, ''); await p.click('#new-day'); await p.waitForTimeout(200); await see('today');
      await go(p, '#/n/m2'); await p.click('#ai-fold button, #ai-fold').catch(() => {}); await p.waitForTimeout(150); await see('items'); await p.click('#note-menu'); await see('menu'); await shut(p);
      await go(p, '#/n/n1'); await p.click('#style-btn'); await see('style'); await p.click('.sp-close'); await go(p, ''); await p.click('#new-note'); await see('new'); await shut(p); await p.click('#app-menu'); await p.click('.menu [data-v="look"]'); await see('looks'); await shut(p);
      await go(p, '#/p/Maple St'); await p.click('[data-card="people"] .pp-l'); await p.waitForSelector('dialog[open]'); await see('directory'); await shut(p);
      ok(!Object.keys(bad).length, `${NAMES[look]}, ${dev}: everything can be read`, bad); ok(!wide.length, `${NAMES[look]}, ${dev}: nothing’s too wide`, wide);
    }
    ok(!errs.length, `${dev}: no errors`, errs); await c.close();
  }));
}

/** Choosing one: it starts in Office, it's put on at once, it's kept, and the old notebooks are as they were. */
async function picking(browser) {
  const { c, p, errs } = await start(browser, DEV.computer), html = () => p.evaluate(() => [document.documentElement.dataset.look, document.documentElement.className.split(' ').filter((x) => /^(pro|dark|aged)$/.test(x)).join(' ')].join(' '));
  ok((await html()) === 'office pro', 'it starts in Office', await html());
  const rules = () => p.evaluate(() => { const s = [...document.styleSheets].find((x) => /app\.css/.test(x.href)), out = []; const go = (l) => { for (const r of l) { if (r.cssRules && r.cssRules.length) go(r.cssRules); if (r.style) out.push(r.selectorText + '{' + r.style.cssText + '}'); } }; go(s.cssRules); return out; });
  await go(p, '#/n/n1'); await p.click('#app-menu'); ok(/Look: Office…/.test(await p.textContent('.menu [data-v="look"]')) && !(await p.$('.menu [data-v^="c-"]')), 'the menu says which it is, with no cover to pick'); await p.click('.menu [data-v="look"]');
  ok(J(await p.$$eval('.lk-t b', (e) => e.map((x) => x.textContent))) === J(Object.values(NAMES)) && (await p.getAttribute('[data-look-pick="office"]', 'aria-pressed')) === 'true', 'all of them to pick from');
  await p.click('[data-look-pick="night"]'); ok((await html()) === 'night pro dark' && await p.isVisible('.lk-dlg') && (await p.getAttribute('[data-look-pick="night"]', 'aria-pressed')) === 'true', 'a tap puts it on at once, behind the choices'); await p.click('.lk-dlg .primary');
  ok(await p.evaluate(() => document.querySelector('meta[name="theme-color"]').content) === '#16181c', 'the bar of the browser or the iPhone has its color');
  // before anything is drawn
  await p.addInitScript(() => { new MutationObserver((_, o) => { if (document.body) { window.__first = document.documentElement.className + ' ' + document.documentElement.dataset.look; o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
  await p.reload(); await p.waitForSelector('.pl-i'); ok((await html()) === 'night pro dark' && /pro dark.*night/.test(await p.evaluate(() => window.__first)), 'the next time it’s there from the start, with no flash of the other', await p.evaluate(() => window.__first));
  const night = await rules(); await pick(p, 'classic'); const classic = await rules(); ok((await html()) === 'classic ' && J(night) !== J(classic), 'the Classic notebook', await html());
  const fresh = await browser.newContext(), q = await fresh.newPage(); await q.addInitScript(() => localStorage.setItem('look', 'classic')); await q.goto(URL_); await q.waitForFunction(() => window.__notesmith);
  const was = await q.evaluate(() => { const s = [...document.styleSheets].find((x) => /app\.css/.test(x.href)), out = []; const go = (l) => { for (const r of l) { if (r.cssRules && r.cssRules.length) go(r.cssRules); if (r.style) out.push(r.selectorText + '{' + r.style.cssText + '}'); } }; go(s.cssRules); return out; }); await fresh.close();
  const moved = (s) => s.split(/[{;}]/).map((x) => x.trim()).filter(Boolean).sort().join(';'), off = classic.map((x, i) => [x, was[i]]).filter(([a, b]) => moved(a) !== moved(b)); ok(classic.length === was.length && !off.length, 'every color is back as it was written', off.slice(0, 4));
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('#note-pane')).getPropertyValue('--paper').trim()) === '#fbf6e4', 'on its cream paper'); await p.click('#app-menu'); await p.click('.menu [data-v="c-red"]'); ok(await p.evaluate(() => document.documentElement.style.getPropertyValue('--cover')) === '#7c2323', 'with its covers to pick');
  await pick(p, 'aged'); ok((await html()) === 'aged aged' && await p.evaluate(() => /^url/.test(getComputedStyle(document.documentElement).getPropertyValue('--paper-grain').trim())), 'the Worn notebook, with its grain');
  ok(!errs.length, 'no errors', errs); await c.close();
  // someone who had picked one of them keeps it
  const o = await start(browser, DEV.computer, { look: 'aged' }); ok(await o.p.evaluate(() => document.documentElement.classList.contains('aged')), 'who had picked the old one keeps it'); await o.c.close();
  // the icons: one for each sign it says it has
  const i = await start(browser, DEV.computer), css = fs.readFileSync(path.join(__dirname, '..', 'css', 'looks.css'), 'utf8'), range = /unicode-range: ([^;]+);/.exec(css)[1].split(',').map((x) => x.trim().slice(2).split('-').map((h) => parseInt(h, 16))).filter(([a]) => a < 0xe000 || a > 0xf000).flatMap(([a, b = a]) => Array.from({ length: b - a + 1 }, (_, k) => a + k));
  const miss = await i.p.evaluate(async (l) => { await document.fonts.load('100px "NS Icons"', String.fromCodePoint(l[0])); const g = document.createElement('canvas').getContext('2d'); g.font = '100px "NS Icons"'; return l.filter((c) => Math.abs(g.measureText(String.fromCodePoint(c)).width - 122) > 0.5).map((c) => c.toString(16)); }, range);
  ok(range.length > 50 && !miss.length, `the ${range.length} signs have a line icon`, miss);
  const said = new Set([...fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8').matchAll(/label: [`'](\p{Extended_Pictographic})/gu)].map((m) => m[1].codePointAt(0))), none = [...said].filter((x) => !range.includes(x) && x > 0x2b00); ok(!none.length, 'no colored one left in the menus', none.map((x) => String.fromCodePoint(x)));
  ok(await i.p.evaluate(() => getComputedStyle(document.querySelector('#app-menu'), '::before').content.charCodeAt(1)) === 0xe00c, 'the main buttons have the icon itself (no device puts its own there)'); await i.c.close();
}

/** A note's font, ink and paper: the look's own until you pick, and then yours in every look. */
async function notes(browser) {
  const { c, p, errs } = await start(browser, DEV.computer), now = () => p.evaluate(() => { const t = document.querySelector('.tb-ta, .tb-rich, #blocks [contenteditable]'), s = getComputedStyle(t); return { font: s.fontFamily, ink: s.color, paper: getComputedStyle(document.querySelector('#blocks')).backgroundColor }; }), saved = (id) => p.evaluate((i) => JSON.parse(JSON.stringify(window.__notesmith.notes.find((n) => n.id === i))), id);
  await go(p, '#/n/o1'); let s = await now(); ok(/apple-system|Segoe UI/.test(s.font) && !/Noteworthy/.test(s.font) && s.ink === 'rgb(31, 35, 40)' && s.paper === 'rgb(255, 255, 255)', 'an old note nothing was picked for has the look’s own font, ink and paper', s);
  ok(J((await saved('o1')).style) === J({ font: 'hand', size: 20, color: '#1a237e', paper: 'cream', lines: 'ruled', spacing: 'compact' }), 'and it’s kept as it was written');
  await p.click('#style-btn'); ok((await p.getAttribute('.style-panel [data-font=""]', 'aria-pressed')) === 'true' && (await p.textContent('.style-panel [data-font=""]')) === 'Office’s own' && (await p.getAttribute('[data-font="hand"]', 'aria-pressed')) === 'false', 'Style says so');
  await p.click('.style-panel [data-font="hand"]'); await p.click('.style-panel [data-paper="cream"]'); s = await now(); ok(/^"?Noteworthy/.test(s.font) && s.paper === 'rgb(251, 246, 228)' && s.ink === 'rgb(31, 35, 40)', 'picking the font and the paper they always had: now they’re yours', s);
  await p.click('.style-panel [data-font=""]'); await p.click('.style-panel [data-paper=""]'); s = await now(); ok(!/Noteworthy/.test(s.font) && s.paper === 'rgb(255, 255, 255)' && J((await saved('o1')).style.own || {}) === '{}', 'and back to the look’s own', s); await p.click('.sp-close');
  await go(p, '#/n/n2'); s = await now(); ok(/Typewriter/.test(s.font) && s.ink === 'rgb(198, 40, 40)' && s.paper === 'rgb(253, 242, 166)', 'what was picked for a note stays', s);
  await pick(p, 'paper'); s = await now(); ok(/Typewriter/.test(s.font) && s.ink === 'rgb(198, 40, 40)', 'in the other looks too', s); await go(p, '#/n/o1'); s = await now(); ok(/ui-serif|Georgia/.test(s.font), 'Fine paper writes in a book’s type', s);
  await pick(p, 'night'); await go(p, '#/n/n2'); s = await now(); const L = (c) => c.match(/\d+/g).slice(0, 3).reduce((a, x) => a + +x, 0) / 3; ok(L(s.paper) < 60 && L(s.ink) > 130 && (await saved('n2')).style.color === '#c62828', 'Night: a dark page of its color, with the ink made light (kept as the red it is)', s);
  await go(p, '#/n/n1'); const w = await p.evaluate(() => { const e = [...document.querySelectorAll('#blocks span')].filter((x) => x.style.color || x.style.backgroundColor).map((x) => [x.textContent, getComputedStyle(x).color, getComputedStyle(x).backgroundColor]); return e; });
  ok(w.some(([t, c]) => t === 'Three' && L(c) > 130) && w.some(([t, c, b]) => t === 'fixtures' && b === 'rgb(255, 255, 0)' && L(c) < 60), 'a word’s own color can be read, and a highlighted one is dark on it', w); ok((await saved('n1')).blocks[0].fmt[0][2].c === '#8b0000', 'the color itself is kept');
  ok(await p.evaluate(() => /invert/.test(getComputedStyle(document.querySelector('.blk-ink svg')).filter)), 'handwriting is light on the dark page');
  const [d] = await Promise.all([p.waitForEvent('download'), (async () => { await p.click('#note-menu'); await p.click('.menu button:has-text("web page"), .menu button:has-text("HTML")'); })()]).catch((e) => [null, e]); if (d) { const t = fs.readFileSync(await d.path(), 'utf8'); ok(/#8b0000/i.test(t) && /#1a237e/i.test(t) && !/invert/.test(t), 'what’s saved to send has the real colors'); } else console.log('  (no web page to save from this menu)');
  await pick(p, 'office'); await go(p, ''); await p.click('#new-note'); await p.click('.menu button:has-text("Note")'); await p.waitForTimeout(300); if (await p.$('dialog[open]')) await p.click('dialog[open] button[value="ok"]').catch(() => {}); ok(!errs.length, 'no errors', errs); await c.close();
  // the handwriting pad, on an iPad in Night
  const i = await start(browser, DEV.iPad, { look: 'night' }); await go(i.p, '#/n/o1'); const b = await i.p.$('#add-ink, [data-add="ink"]'); if (b && await b.isVisible()) { await b.click(); await i.p.waitForSelector('#pad-canvas'); await i.p.waitForTimeout(250); const k = await i.p.evaluate(() => { const v = document.querySelector('#pad-canvas'), x = v.getContext('2d').getImageData(4, 4, 1, 1).data; return [x[0] + x[1] + x[2], getComputedStyle(v).filter]; }); ok(k[0] > 600 && /invert/.test(k[1]), 'the pad: ink on light paper underneath, shown light on dark', k); if (OUT) await i.p.screenshot({ path: `${OUT}/look-night-pad.png` }); } else ok(false, 'the handwriting button'); ok(!i.errs.length, 'no errors on the iPad', i.errs); await i.c.close();
}

/** The bar at the bottom of a phone. */
async function phone(browser) {
  const { c, p, errs } = await start(browser, DEV.iPhone), bar = () => p.isVisible('#tabbar'), tabs = () => p.$$eval('#tabbar .new-btn', (e) => e.map((x) => x.id));
  ok(await bar() && J(await tabs()) === J(['new-day', 'new-meets', 'new-note', 'tab-home', 'new-pages']), 'Today, Meetings, New, Projects and Pages at the bottom', await tabs()); ok(await p.evaluate(() => { const r = document.querySelector('#tabbar').getBoundingClientRect(); return Math.abs(r.bottom - innerHeight) < 1 && [...document.querySelectorAll('#tabbar .new-btn')].every((x) => { const b = x.getBoundingClientRect(); return b.width >= 60 && b.height >= 44; }); }), 'easy to tap');
  ok(await p.isVisible('.new-row #new-scratch'), 'Scratch pad is over the list');
  await p.tap('#new-meets'); await p.waitForSelector('#note-meets:not([hidden]), [data-type="meetings"]'); ok(await bar() && (await p.getAttribute('#new-meets', 'aria-current')) !== null, 'Meetings: lit, and the bar stays'); await p.tap('#new-day'); await p.waitForTimeout(250); ok(await bar() && (await p.getAttribute('#new-day', 'aria-current')) !== null && (await p.getAttribute('#new-meets', 'aria-current')) === null, 'Today: lit');
  await p.tap('.jn-md, .jn-add, .jn-item').catch(() => {}); await p.waitForTimeout(250); ok(!(await p.isVisible('#jn-bar')) || !(await bar()), 'the keys of a line you write take its place'); await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.evaluate(() => document.documentElement.classList.add('kbd-up')); ok(!(await bar()), 'it’s away with the keyboard up'); await p.evaluate(() => document.documentElement.classList.remove('kbd-up'));
  await p.tap('#tab-home'); await p.waitForSelector('#list-pane:visible'); ok(await p.isVisible('.pl-i'), 'Projects: the list'); await p.tap('#new-note'); const m = await p.evaluate(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right, innerHeight, innerWidth]; }); await p.waitForTimeout(80); const m2 = await p.evaluate(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right, innerHeight, innerWidth]; }); ok(m2[0] >= 0 && m2[1] <= m2[4] && m2[2] >= 0 && m2[3] <= m2[5], '＋ New: its menu opens over the bar, all of it on the screen', [m, m2]); await shut(p);
  await go(p, '#/n/n1'); ok(!(await bar()) && await p.isVisible('#bottombar'), 'in a note: the note’s own bar'); await go(p, '#/p/Maple St'); ok(await bar(), 'on a project: it’s there'); await go(p, '');
  await pick(p, 'aged'); ok(!(await bar()) && J(await p.$$eval('.new-row .new-btn', (e) => e.filter((x) => x.offsetParent).map((x) => x.id))) === J(['new-day', 'new-meets', 'new-pages', 'new-scratch', 'new-note']), 'the old notebook has its buttons back at the top', await p.$$eval('.new-row .new-btn', (e) => e.map((x) => x.id)));
  await pick(p, 'site'); ok(await bar(), 'and a look puts them back at the bottom'); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(200); ok(!(await bar()) && await p.isVisible('.new-row #new-day'), 'on its side: in the list'); ok(!errs.length, 'no errors', errs); await c.close();
}

/** What only one of them has. */
async function own(browser) {
  const { c, p, errs } = await start(browser, DEV.computer, { look: 'site' }); await go(p, '#/p/Maple St');
  const nums = () => p.$$eval('.pp-nums button', (e) => e.map((x) => x.textContent)); ok(J(await nums()) === J(['1Overdue', '3Open items', '1RFIs, submittals', '2Days lost']), 'Jobsite: a project’s numbers across the top', await nums());
  const cards = () => p.$$eval('#note-proj .pp-c', (e) => e.filter((x) => x.offsetParent).map((x) => x.dataset.card)), all = await cards(); await p.click('.pp-tabs button:has-text("Open items")'); ok(J(await cards()) === J(['items']) && !(await p.isVisible('.pp-nums')) && (await p.getAttribute('.pp-tabs button:has-text("Open items")', 'aria-pressed')) === 'true', 'its tabs: one thing at a time', await cards());
  const w = await p.evaluate(() => { const a = document.querySelector('[data-card="items"]').getBoundingClientRect(), b = document.querySelector('.pp-grid').getBoundingClientRect(); return a.width / b.width; }); ok(w > 0.95, 'as wide as the page', w);
  await p.click('.pp-tabs button:has-text("RFIs")'); ok((await cards()).includes('asks') && !(await cards()).includes('items'), 'RFIs and changes', await cards()); await p.click('.pp-tabs button:has-text("Overview")'); ok(J(await cards()) === J(all), 'Overview: everything again'); await p.click('.pp-nums button:has-text("Days lost")'); ok((await cards()).includes('delays') && (await cards()).length < 3, 'a number opens what it counts', await cards());
  await go(p, '#/meetings'); await go(p, '#/p/Maple St'); ok(J(await cards()) === J(all), 'another time, it opens on everything');
  await pick(p, 'sheet'); ok(!(await p.isVisible('.pp-tabs')) && !(await p.$('.pp-nums')), 'the other looks have neither'); const tb = () => p.$$eval('#title-block b', (e) => e.map((x) => x.textContent)); ok(await p.isVisible('#title-block') && (await tb())[0] === 'Maple St' && (await tb())[3] === 'Sam Hill', 'Drawing sheet: a title block along the bottom', await tb());
  ok(await p.evaluate(() => /counter\(sec\)/.test(getComputedStyle(document.querySelector('.pp-c h2'), '::before').content)), 'its sections are numbered'); await go(p, '#/n/m2'); ok(J((await tb()).slice(0, 2)) === J(['Maple St', 'OAC Meeting #2']) && (await tb())[4] === '2', 'a meeting’s: what it is, and its number', await tb()); await go(p, '#/meetings'); ok((await tb())[1] === 'Meetings', 'and on the Meetings page', await tb());
  await pick(p, 'office'); ok(!(await p.isVisible('#title-block')), 'not in the others'); ok(!errs.length, 'no errors', errs); await c.close();
}

(async () => {
  const browser = await chromium.launch(), args = process.argv.slice(2), parts = { screens, pick: picking, notes, phone, own };
  const dev = args.find((a) => DEV[a]), only = args.filter((a) => parts[a]);
  for (const [k, f] of Object.entries(parts)) if (!only.length || only.includes(k)) { console.log(`— ${k} —`); try { await f(browser, dev); } catch (e) { ok(false, `${k} stopped`, (e.stack || e.message).split('\n').slice(0, 5).join(' | ')); } }
  await browser.close(); console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})();
