// The papers: six lined ones, and graph paper with 1/8, 1/4, 1/2 and 1 inch boxes. What's typed sits on the lines, the boxes are
// their real size (measured on the picture of the screen), and every note can have its own.
// Run: node tests/papers.test.js [lines|boxes|looks|pick|column|field|pad|days|out]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, process.env.FULL ? 60000 : 900))); if (!c) failed++; };
const LINED = ['notebook', 'legal', 'cue', 'eng', 'field', 'fine'], GRAPH = { graph8: 1 / 8, graph4: 1 / 4, graph2: 1 / 2, graph1: 1 }, ALL = [...LINED, ...Object.keys(GRAPH)];
const DEV = { computer: { viewport: { width: 1320, height: 860 } }, iPad: devices['iPad Pro 11'], iPhone: devices['iPhone 13'] };
const INCH = { computer: 96, iPad: 132, iPhone: 153.33 };

const seed = (p) => p.evaluate(async () => {
  const at = '2026-12-22T15:00:00.000Z', T = (id, text, o = {}) => ({ id, type: 'text', text, ...o }), st = { font: 'helvetica', size: 20, color: '#1f2328', paper: 'cream', lines: 'ruled', spacing: 'compact' };
  const d = new Date(), pad = (n) => String(n).padStart(2, '0'), day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, doc = (id, type, title, blocks, o = {}) => ({ id, type, title, project: 'Maple St', created: at, updated: at, style: st, blocks, ...o });
  const notes = [
    doc('n1', 'note', 'Lobby', [T('a', 'mmmm\nnnnn mmmm\nmmmm\nuuuu')]),
    doc('n2', 'note', 'Long', [T('b', 'Steel comes on the 12th\nThe riser is still waiting on the design team, so the second floor bathrooms cannot be closed up until they answer, and the tile setter has asked for a week of notice, with the boxes on site\nTile is on site')]),
    doc('m1', 'meeting', 'OAC Meeting #14', [T('s1', '• Steel comes on the 12th\n• Waiting on the riser', { head: 'Schedule' }), T('s2', '• Tile is on site', { head: 'Lobby' })], { meeting: { series: 'OAC Meeting', number: 14, when: at, attendees: [], dropped: [], actions: [], location: '', purpose: '', next: '', actionsAt: '' } }),
    { id: 'j1', type: 'journal', title: '', day, created: at, updated: at, blocks: [T('jt', '')], items: [{ id: 'l1', text: 'mmmm', indent: 0 }, { id: 'l2', text: 'TODO Price the wider door, and ask the architect whether the frame can stay where it is when the new one comes in on the 14th, before the boilers', indent: 0 }, { id: 'l3', text: 'mmmm', indent: 1 }] },
    { id: 'p1', type: 'page', title: 'Boiler', project: 'Maple St', created: at, updated: at, blocks: [T('pt', '')], items: [{ id: 'q1', text: '# Sizes', indent: 0 }, { id: 'q2', text: 'mmmm', indent: 0 }] },
  ];
  const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction(['notes'], 'readwrite');
  for (const n of notes) tx.objectStore('notes').put(n); await new Promise((r) => { tx.oncomplete = r; }); db.close();
});
async function start(browser, o, prefs = {}) {
  const c = await browser.newContext({ ...o, serviceWorkers: 'block', acceptDownloads: true }), p = await c.newPage(), errs = []; p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await c.addInitScript((s) => { delete window.showSaveFilePicker; try { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, { ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false', startDay: 'off', ...prefs });
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_ + '#/n/n1'); await p.waitForSelector('.tb-ta');
  return { c, p, errs };
}
const go = async (p, id) => { await p.evaluate((id) => { location.hash = '#/n/' + id; }, id); await p.waitForFunction((id) => window.__notesmith.current && window.__notesmith.current.id === id, id); await p.waitForTimeout(150); };
const paper = async (p, k) => { await p.click('#style-btn'); await p.click(`.style-panel [data-paper="${k}"]`); await p.click('.sp-close'); await p.evaluate(() => { document.activeElement.blur(); document.querySelector('#note-scroll').scrollTop = 0; }); await p.waitForTimeout(120); };
const cur = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.current)));
const pic = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/papers-${n}.png` }); };

/** What's drawn on the sheet, read from a picture of it: where its lines are across and down (in the page's pixels), and where the letters stand. */
async function seen(p, sel = '#blocks') {
  const r = await p.evaluate((sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), b = document.querySelector('#bottombar'), low = b && b.offsetParent ? b.getBoundingClientRect().top : innerHeight; return { x: Math.max(0, r.left), y: r.top, width: Math.min(innerWidth, r.right) - Math.max(0, r.left), height: Math.min(r.bottom, low, innerHeight) - r.top - 1 }; }, sel);
  const png = (await p.screenshot({ clip: r })).toString('base64');
  return p.evaluate(async ({ png, w }) => {
    const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob()), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, k = W / w, at = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const key = (c) => c.map((v) => v >> 2).join(), count = new Map(); for (let y = 0; y < H; y += 2) for (let x = Math.round(W * 0.6); x < W; x += 2) { const q = key(at(x, y)); count.set(q, (count.get(q) || 0) + 1); }
    const bg = [...count].sort((a, b) => b[1] - a[1])[0][0].split(',').map((v) => v * 4 + 2), off = (a) => Math.abs(a[0] - bg[0]) + Math.abs(a[1] - bg[1]) + Math.abs(a[2] - bg[2]) > 20, mid = (l) => l.map(([a, b]) => (a + b) / 2 / k);
    const runs = (n, hit) => { const out = []; for (let i = 0; i < n; i++) if (hit(i)) { const l = out[out.length - 1]; if (l && l[1] === i) l[1] = i + 1; else out.push([i, i + 1]); } return out; };
    const part = (n, f) => { let h = 0, t = 0; for (let i = 0; i < n; i += 3) { t++; if (f(i)) h++; } return h / t; };
    const x0 = Math.round(W * 0.35), y0 = Math.round(H * 0.5), rows = mid(runs(H, (y) => part(W - x0, (i) => off(at(x0 + i, y))) > 0.8)), cols = mid(runs(W, (x) => part(H - y0, (i) => off(at(x, y0 + i))) > 0.8));
    // the letters: rows with something much darker (or, in Night, lighter) than the paper and its lines
    const ink = (a) => Math.abs(a[0] - bg[0]) + Math.abs(a[1] - bg[1]) + Math.abs(a[2] - bg[2]) > 330, words = runs(H, (y) => { let n = 0; for (let x = 0; x < W; x++) if (ink(at(x, y))) n++; return n > 6 * k; }).filter(([a, b]) => b - a > 4 * k).map(([a, b]) => [a / k, b / k]);
    return { rows: rows.filter((y) => y > 2), cols: cols.filter((x) => x > 2), words, bg };
  }, { png, w: r.width });
}
const gaps = (l) => l.slice(1).map((v, i) => +(v - l[i]).toFixed(2)), even = (l, want, slack = 0.55) => l.length > 2 && gaps(l).every((g) => Math.abs(g - want) <= slack);

/** What's typed stands on the lines, on each paper and each device. */
async function lines(browser) {
  await Promise.all(Object.entries(DEV).map(async ([dev, o]) => {
    const { c, p, errs } = await start(browser, o), bad = {};
    for (const k of ALL) {
      await paper(p, k); await pic(p, `${dev}-${k}`);
      const s = await seen(p), lt = await p.evaluate(() => parseFloat(document.querySelector('#note-pane').style.getPropertyValue('--lt'))), w = s.words.slice(0, 4);
      const stand = w.map(([, b]) => { const r = s.rows.find((y) => y >= b - 1); return r === undefined ? 99 : +(r - b).toFixed(1); });
      if (w.length !== 4 || stand.some((g) => g < 0.5 || g > lt * 0.3) && !(k === 'graph2' || k === 'graph1')) bad[k] = { lt, stand, words: w, rows: s.rows.slice(0, 8) };
      if (k === 'graph2' || k === 'graph1') { const last = [...s.words].map(([, b]) => s.rows.map((y) => y - b).find((g) => g > 0 && g < lt * 0.3)).filter(Boolean); if (!last.length) bad[k] = { words: s.words, rows: s.rows }; }      // (a line of writing is half of their box, or less)
      if (LINED.includes(k) && k !== 'eng' && k !== 'field' && !even(s.rows, lt)) bad[k + ' apart'] = gaps(s.rows);
    }
    ok(!Object.keys(bad).length, `${dev}: what’s typed stands on the lines, on all ten papers`, bad);
    // they go all the way down the page, and the page is as wide as the screen
    await paper(p, 'notebook'); const s = await seen(p), all = await p.evaluate(() => { const r = document.querySelector('#blocks').getBoundingClientRect(), b = document.querySelector('#bottombar').getBoundingClientRect(), sc = document.querySelector('#note-scroll'); return { end: r.bottom >= b.top - 2, wide: sc.scrollWidth <= sc.clientWidth + 1, h: Math.min(r.bottom, b.top) - r.top }; });
    ok(all.end && all.wide && s.rows[s.rows.length - 1] > all.h - 40, `${dev}: the lines go down to the end of the page, which isn’t too wide`, [all, s.rows.slice(-2)]);
    // long lines, bigger letters, wider lines
    await go(p, 'n2'); const fits = [];
    for (const [k, fs_, sp] of [['notebook', '14', 'compact'], ['notebook', '28', 'roomy'], ['graph4', '14', 'compact'], ['graph4', '28', 'normal'], ['graph8', '16', 'roomy'], ['legal', '18', 'normal']]) {
      await p.click('#style-btn'); await p.click(`.style-panel [data-paper="${k}"]`); await p.click(`.style-panel [data-fs="${fs_}"]`); await p.click(`.style-panel [data-spacing="${sp}"]`); await p.click('.sp-close'); await p.waitForTimeout(100);
      fits.push(await p.evaluate(({ k, fs_ }) => { const t = document.querySelector('.tb-ta'), lt = parseFloat(document.querySelector('#note-pane').style.getPropertyValue('--lt')), box = parseFloat(document.querySelector('#note-pane').style.getPropertyValue('--box')) || 0, n = t.getBoundingClientRect().height / lt; return [k, fs_, lt, +n.toFixed(3), lt >= fs_ * 1.1 && Math.abs(n - Math.round(n)) < 0.02 && (!box || Math.abs(lt / box - Math.round(lt / box)) < 0.01 || Math.abs(box / lt - Math.round(box / lt)) < 0.01)]; }, { k, fs_ }));
    }
    ok(fits.every((f) => f[4]), `${dev}: any size of letter, Narrow, College or Wide, takes whole lines (and whole boxes)`, fits);
    ok(!errs.length, `${dev}: no errors`, errs); await c.close();
  }));
}

/** The boxes are their real size. */
async function boxes(browser) {
  const more = { 'iPad mini': { ...devices['iPad Mini'], viewport: { width: 744, height: 1133 }, screen: { width: 744, height: 1133 } }, 'iPad on its side': devices['iPad Pro 11 landscape'] }, IN = { ...INCH, 'iPad mini': 163, 'iPad on its side': 132 };
  await Promise.all(Object.entries({ ...DEV, ...more }).map(async ([dev, o]) => {
    const { c, p, errs } = await start(browser, o), got = {}, bad = {};
    for (const [k, b] of Object.entries(GRAPH)) {
      await paper(p, k); const s = await seen(p), want = b * IN[dev], n = Math.round(1 / b);
      const mean = (l) => (l[l.length - 1] - l[0]) / (l.length - 1); got[k] = [+mean(s.rows).toFixed(2), +mean(s.cols).toFixed(2)];
      if (k === 'graph2' || k === 'graph1' ? false : s.rows.length < 3) bad[k] = s.rows; if (!even(s.rows, want, 0.7) && s.rows.length > 2 || !even(s.cols, want, 0.7) && s.cols.length > 2 || s.cols.length < 2 || Math.abs(mean(s.cols) - want) > 0.34 || s.rows.length > 1 && Math.abs(mean(s.rows) - want) > 0.34) bad[k] = { want, rows: gaps(s.rows), cols: gaps(s.cols), n };
    }
    ok(!Object.keys(bad).length, `${dev}: the boxes measure 1/8, 1/4, 1/2 and 1 inch (${Object.values(got).map((g) => g[1]).join(', ')} of ${IN[dev]})`, bad);
    ok(!errs.length, `${dev}: no errors`, errs); await c.close();
  }));
  // a computer’s screen, matched with a ruler
  const { c, p, errs } = await start(browser, DEV.computer); await paper(p, 'graph2'); await p.click('#style-btn');
  ok(await p.isVisible('.sp-real') && /real size/.test(await p.textContent('.sp-real')), 'With graph paper on: “The boxes are their real size. Check with a ruler…”');
  await p.click('.sp-ruler'); await p.waitForSelector('.rl-dlg[open]'); await pic(p, 'ruler');
  const marks = () => p.evaluate(() => { const b = [...document.querySelectorAll('.rl-r b')].map((x) => x.getBoundingClientRect()); return [b.length, +(b[1].left + b[1].width / 2 - b[0].left - b[0].width / 2).toFixed(1), document.querySelectorAll('.rl-r i').length]; });
  const m = await marks(); ok(m[0] > 3 && Math.abs(m[1] - 96) < 0.6 && m[2] === (m[0] - 1) * 8 + 1, 'A ruler on the screen, in eighths, to hold a real one against', m);
  await p.$eval('.rl-s', (e) => { e.value = '110'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await p.click('.rl-dlg .primary'); await p.waitForTimeout(150);
  let s = await seen(p); ok(even(s.cols, 55, 0.7), 'Moved until they match: the boxes are that size here', gaps(s.cols));
  await p.reload(); await p.waitForSelector('.tb-ta'); await p.waitForTimeout(200); s = await seen(p); ok(even(s.cols, 55, 0.7), '…and stay so', gaps(s.cols));
  await p.click('#style-btn'); await p.click('.sp-ruler'); await p.click('.rl-0'); await p.click('.rl-dlg .primary'); await p.waitForTimeout(150); s = await seen(p); ok(even(s.cols, 48, 0.7), '“As it was made” puts it back', gaps(s.cols));
  ok(!errs.length, 'ruler: no errors', errs); await c.close();
}

/** In every look: the words can be read on each paper, and the lines can be seen. */
async function looks(browser) {
  await Promise.all([['office', 'site', 'paper', 'night'], ['sheet', 'aged', 'classic']].map(async (set) => {
    for (const look of set) {
      const { c, p, errs } = await start(browser, DEV.computer, { look }), bad = {};
      for (const k of ALL) {
        await paper(p, k); await pic(p, `${look}-${k}`);
        const r = await p.evaluate(() => {
          const px = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1, 1); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }, ratio = (a, b) => { const [x, y] = [lum(px(a)), lum(px(b))].sort((m, n) => n - m); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
          const pane = document.querySelector('#note-pane'), cs = getComputedStyle(document.querySelector('.tb-ta')), v = (n) => getComputedStyle(pane).getPropertyValue(n).trim(); return { ink: ratio(cs.color, v('--paper')), rule: ratio(v('--rule'), v('--paper')), paper: v('--paper') };
        });
        if (r.ink < 4.5 || r.rule < 1.12 || r.rule > 3) bad[k] = r;
      }
      ok(!Object.keys(bad).length && !errs.length, `${look}: all ten can be written on and read`, [bad, errs]); await c.close();
    }
  }));
}

/** Picking one: each note its own, and new ones start with it. */
async function pick(browser) {
  const { c, p, errs } = await start(browser, DEV.iPad); await p.click('#style-btn');
  const t = await p.evaluate(() => [...document.querySelectorAll('.style-panel .sp-sec')].map((s) => [s.querySelector('h3').textContent, [...s.querySelectorAll('.sp-paper span')].map((x) => x.textContent)]).filter((x) => x[1].length));
  ok(J(t[0]) === J(['Lined paper', ['Notebook', 'Legal pad', 'Meeting pad', 'Engineer’s pad', 'Field book', 'Fine lines']]) && J(t[1]) === J(['Graph paper', ['⅛″', '¼″', '½″', '1″']]) && t[2][0] === 'Colors', 'Aa › Style has Lined paper, Graph paper (⅛″, ¼″, ½″, 1″) and Colors', t);
  ok(J(await p.$$eval('.style-panel [data-spacing]', (l) => l.map((x) => x.textContent))) === J(['Narrow', 'College', 'Wide']), '…and Narrow, College or Wide lines'); await pic(p, 'panel');
  await p.click('.style-panel [data-paper="graph4"]'); ok(await p.$eval('.sp-lines', (e) => !e.offsetParent) && await p.$eval('.style-panel [data-paper="graph4"]', (e) => e.getAttribute('aria-pressed') === 'true'), 'Graph paper picked: lit, and no “Lines” to pick (it has its own)');
  await p.click('.style-panel [data-paper="cream"]'); ok(await p.$eval('.sp-lines', (e) => !!e.offsetParent) && !(await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet)), 'A plain color: as it was, with its lines to pick'); await p.click('.style-panel [data-paper="graph4"]'); await p.click('.sp-close');
  await go(p, 'n2'); ok(!(await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet)), 'Another note keeps its own paper'); await paper(p, 'eng');
  await go(p, 'n1'); ok((await cur(p)).style.paper === 'graph4' && await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet) === 'graph', '…and this one has its graph paper');
  await p.click('#new-note'); await p.click('.menu [data-v="t:note"]'); await p.waitForSelector('.info-dlg'); await p.fill('#info-title', 'Roof'); await p.click('.info-dlg button[value="ok"]'); await p.waitForFunction(() => window.__notesmith.current.id !== 'n1'); await p.waitForTimeout(150);
  const n = await cur(p); ok(n.id !== 'n1' && n.style.paper === 'eng', 'A new note starts on the last one you picked', [n.type, n.style]);
  await p.evaluate(() => document.querySelector('#new-scratch').click()); await p.waitForTimeout(250); const s = await cur(p); ok(s.type === 'scratch' && s.style.paper === 'eng' && await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet) === 'eng', '…the scratch pad too', [s.type, s.style]);
  // typing doesn’t move the page, and undo puts a paper back
  await go(p, 'n1'); await p.click('#style-btn'); await p.click('.style-panel [data-paper="legal"]'); await p.click('.sp-close'); await p.click('#undo'); await p.waitForTimeout(120); ok((await cur(p)).style.paper === 'graph4', 'Undo puts the paper back');
  await p.evaluate(() => window.__notesmith.flush()); await p.reload(); await p.waitForSelector('.tb-ta'); ok(await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet) === 'graph', 'Kept for the next time');
  ok(!errs.length, 'pick: no errors', errs); await c.close();
}

/** The Meeting pad: a few words beside each line. */
async function column(browser) {
  const { c, p, errs } = await start(browser, DEV.computer); await go(p, 'n2'); await paper(p, 'cue');
  const side = async () => (await cur(p)).blocks.filter((b) => b.type === 'text').map((b) => b.side || []), at = (i) => p.locator('.cue-in').nth(i);
  const level = () => p.evaluate(() => { const ta = document.querySelector('.tb-ta'), lt = parseFloat(document.querySelector('#note-pane').style.getPropertyValue('--lt')); return [...ta.parentElement.querySelectorAll('.cue-in')].map((x) => +((x.getBoundingClientRect().top - ta.getBoundingClientRect().top) / lt).toFixed(2)); });
  const l = await level(); ok(l.length === 3 && l[0] === 0 && l[1] === 1 && l[2] >= 3 && Number.isInteger(l[2]), 'A box beside each line, even where one before it took two or three', l);
  await at(1).click(); await p.keyboard.type('Ruiz'); await p.keyboard.press('ArrowDown'); await p.keyboard.type('$ 4,200'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.keyboard.type('10:05'); ok(J(await side()) === J([['10:05', 'Ruiz', '$ 4,200']]), 'Typed there: kept beside its line', await side());
  await p.keyboard.press('Enter'); ok(await p.evaluate(() => document.activeElement.classList.contains('tb-ta') && document.activeElement.selectionStart) === 23, 'Enter goes on to the line itself, at its end');
  await p.keyboard.press('Enter'); await p.keyboard.type('A new line'); ok(J(await side()) === J([['10:05', '', 'Ruiz', '$ 4,200']]), 'A line added: what’s beside the others goes with them', await side());
  const box = await level(); ok(box.length === 4 && box[2] === 2, '…and there’s a box for it', box); await pic(p, 'column');
  for (let i = 0; i < 11; i++) await p.keyboard.press('Backspace'); ok(J(await side()) === J([['10:05', 'Ruiz', '$ 4,200']]), 'Taken out: as it was', await side());
  await p.waitForTimeout(1300); await at(0).fill(''); ok(J(await side()) === J([['', 'Ruiz', '$ 4,200']]), 'Cleared'); await p.keyboard.press('Control+z'); await p.waitForTimeout(150); ok((await side())[0][0] === '10:05', 'Undo puts it back', await side());
  // search finds it
  await p.fill('#search', '4,200'); await p.waitForTimeout(350); ok(await p.evaluate(() => /Long/.test(document.querySelector('#list-pane, #note-list, body').textContent)), 'Search finds what’s in the column'); await p.fill('#search', ''); await p.waitForTimeout(200);
  // a photo or a sketch between the lines: each half keeps its own
  await go(p, 'n2'); await p.evaluate(() => { const t = document.querySelector('.tb-ta'), i = t.value.lastIndexOf('\n'); t.focus(); t.setSelectionRange(i, i); });
  const png = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); return c.toDataURL().split(',')[1]; }), 'base64'), [fc] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8000 }), p.click('#add-photo')]); await fc.setFiles({ name: 'door.png', mimeType: 'image/png', buffer: png });
  await p.waitForSelector('.blk-photo', { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(200); const sd = await side(); ok(J(sd) === J([['10:05', 'Ruiz'], ['$ 4,200']]), 'A photo put between them: each part keeps what was beside it', sd);
  // minutes: beside a topic’s name too, and none of it in what’s sent out
  await go(p, 'm1'); await paper(p, 'cue'); await p.click('.blk[data-id="s1"] .cue-in.of-head'); await p.keyboard.type('10 min'); await p.keyboard.press('ArrowDown'); await p.keyboard.type('Zebrowski'); const m = await cur(p); ok(m.blocks[0].sideHead === '10 min' && J(m.blocks[0].side) === J(['Zebrowski']), 'In minutes: beside a topic’s name, and its lines', m.blocks[0]); await pic(p, 'minutes');
  await p.evaluate(() => { document.activeElement.blur(); }); const html = await saved(p); ok(/Waiting on the riser/.test(html) && !/Zebrowski|10 min/.test(html) && !/repeating-linear|\.cl\{/.test(html), 'The minutes you send out keep their own format: no lines, and nothing from the column');
  // a plain note has it
  await go(p, 'n2'); const note = await saved(p); ok(/<i>Ruiz<\/i><span>The riser/.test(note) && /grid-template-columns:118px/.test(note), 'A plain note saved as a web page has its column'); if (OUT) fs.writeFileSync(path.join(OUT, 'papers-note.html'), note);
  // another paper: put away, not lost
  await paper(p, 'notebook'); ok(!(await p.$('.cue-in')) && (await side())[0][1] === 'Ruiz', 'On another paper it’s put away'); await paper(p, 'cue'); ok(await at(1).inputValue() === 'Ruiz', '…and back when the Meeting pad is');
  ok(!errs.length, 'column: no errors', errs); await c.close();
  // two devices: what each wrote beside its lines
  const r = await (async () => { const { c, p } = await start(browser, DEV.computer); const v = await p.evaluate(async () => {
    const { mergeDocs } = await import('./js/merge.js'), D = (text, side) => ({ id: 'n', blocks: [{ id: 'a', type: 'text', text, ...(side ? { side } : {}) }] }), base = D('one\ntwo\nthree', ['', 'Ruiz']), go = (m, t, n) => mergeDocs(base, m, t, n).result.blocks[0];
    return [go(D('zero\none\ntwo\nthree', ['', '', 'Ruiz']), D('one\ntwo\nthree', ['', 'Ruiz', 'Dana']), true), go(D('one\ntwo\nthree', ['Reed', 'Ruiz']), D('one\ntwo\nthree', ['', 'Ruiz', 'Reed']), false), go(D('one\ntwo\nthree\nfour', ['', 'Ruiz', '', 'Mine']), D('zero\none\ntwo\nthree', ['Theirs', '', 'Ruiz']), false)].map((b) => [b.text.replace(/\n/g, ' '), b.side]);
  }); await c.close(); return v; })();
  ok(J(r) === J([['zero one two three', ['', '', 'Ruiz', 'Dana']], ['one two three', ['Reed', 'Ruiz', 'Reed']], ['zero one two three four', ['Theirs', '', 'Ruiz', '', 'Mine']]]), 'Changed on two devices: each stays beside its line, and both are kept', r);
}
/** What ⋯ › Export as a web page saves. */
async function saved(p) { const d = p.waitForEvent('download'); await p.click('#note-menu'); await p.click('.menu [data-v="html"]'); const f = await (await d).path(); return fs.readFileSync(f, 'utf8'); }

/** With the Pencil: down, along and up. */
async function penOn(c, p) { const s = await c.newCDPSession(p), ev = (type, [x, y], buttons) => s.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen', force: 0.5 }); return async (...pts) => { await ev('mousePressed', pts[0], 1); for (const q of pts.slice(1)) await ev('mouseMoved', q, 1); await ev('mouseReleased', pts[pts.length - 1], 0); }; }
const canvas = (p) => p.evaluate(() => { const r = [...document.querySelectorAll('canvas')].find((x) => x.offsetParent && x.getBoundingClientRect().width > 300).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });

/** The field book: lines to write on, squares for what goes with them. */
async function field(browser) {
  const { c, p, errs } = await start(browser, DEV.iPad), pen = await penOn(c, p); await paper(p, 'field');
  const g = await p.evaluate(() => { const r = document.querySelector('#blocks').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, lt: parseFloat(document.querySelector('#note-pane').style.getPropertyValue('--lt')) }; });
  const s = await seen(p); ok(s.cols.filter((x) => x > g.w * 0.6).length > 6 && !s.cols.some((x) => x < g.w * 0.55), 'Lines on the left, squares on the right', s.cols);
  await pen([g.x + g.w * 0.8, g.y + g.lt * 1.5]); await p.waitForSelector('body.pad-open'); await p.waitForTimeout(120); const cv = await canvas(p); await pen([cv.x + 60, cv.y + 90], [cv.x + 62, cv.y + 30], [cv.x + 250, cv.y + 30], [cv.x + 250, cv.y + 90]); await p.click('#pad-done'); await p.waitForTimeout(250); await pic(p, 'field');
  let b = (await cur(p)).blocks; ok(J(b.map((x) => x.text ?? x.type)) === J(['mmmm\nnnnn mmmm', 'ink', 'mmmm\nuuuu']), 'The Pencil on the squares draws there, beside the line it’s next to', b.map((x) => x.text ?? x.type));
  const where = await p.evaluate(() => { const k = document.querySelector('.blk-ink svg').getBoundingClientRect(), t = document.querySelector('.tb-ta').getBoundingClientRect(), B = document.querySelector('#blocks').getBoundingClientRect(); return { right: k.left > B.left + B.width * 0.58, beside: k.top < t.bottom, in: k.right <= B.right }; }); ok(where.right && where.beside && where.in, '…on the squares, not between the lines', where);
  await p.touchscreen.tap(g.x + g.w * 0.8, g.y + g.lt * 12); await p.waitForTimeout(150); ok(!(await p.evaluate(() => document.body.classList.contains('pad-open'))), 'A finger there doesn’t open it');
  ok(!errs.length, 'field: no errors', errs); await c.close();
  const q = await start(browser, DEV.iPhone); await paper(q.p, 'field'); const w = await q.p.evaluate(() => { const t = document.querySelector('.tb-ta').getBoundingClientRect(); return t.width / innerWidth; }), f = await seen(q.p); ok(w > 0.85 && !f.cols.length, 'On the phone it’s all lines', [w, f.cols]); await q.c.close();
}

/** The writing pad has the note's paper, as much bigger as the writing is. */
async function pad(browser) {
  const { c, p, errs } = await start(browser, DEV.iPad), pen = await penOn(c, p), off = {};
  for (const [k, size] of [['graph4', 'm'], ['graph4', 'l'], ['graph2', 's'], ['eng', 'm'], ['legal', 'm']]) {
    await go(p, 'n1'); await paper(p, k); await p.evaluate(() => { const t = [...document.querySelectorAll('.tb-ta')].pop(); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
    await p.click('#add-ink'); await p.waitForSelector('body.pad-open'); await p.click(`#pad [data-size="${size}"], #pad-sheet [data-size="${size}"]`); await p.waitForTimeout(150); await pic(p, `pad-${k}-${size}`);
    const sel = await p.evaluate(() => { const x = [...document.querySelectorAll('canvas')].find((x) => x.offsetParent && x.getBoundingClientRect().width > 300); x.dataset.t = '1'; return 'canvas[data-t]'; }), s = await seen(p, sel), cv = await canvas(p);
    if (k === 'legal') { if (s.cols.length || !(s.rows.length > 2)) off[k] = s; await p.click('#pad-cancel, #pad [data-a="cancel"], [data-pad="cancel"]').catch(() => p.keyboard.press('Escape')); continue; }
    if (k === 'eng') { if (!(s.cols.length > 5 && Math.abs(gaps(s.cols)[1] - gaps(s.rows)[1]) < 1.1)) off[k] = [gaps(s.cols), gaps(s.rows)]; await p.click('#pad-done'); continue; }
    const big = gaps(s.cols)[1], a = s.cols[1], y = s.rows[1];      // a box drawn around two of its boxes…
    for (const [q, r] of [[[a, y], [a + 2 * big, y]], [[a, y + big], [a + 2 * big, y + big]], [[a, y], [a, y + big]]]) await pen([cv.x + q[0], cv.y + q[1]], [cv.x + (q[0] + r[0]) / 2, cv.y + (q[1] + r[1]) / 2], [cv.x + r[0], cv.y + r[1]]);
    await p.click('#pad-done'); await p.waitForTimeout(250); await pic(p, `pad-${k}-${size}-note`);
    // …is a box around two of the page's
    const at = await p.evaluate(() => { const svg = [...document.querySelectorAll('.blk-ink svg')].pop(), B = document.querySelector('#blocks').getBoundingClientRect(), n = window.__notesmith.current, b = n.blocks.filter((x) => x.type === 'ink').pop(), v = svg.viewBox.baseVal, r = svg.getBoundingClientRect(), k = r.width / v.width, pt = ([x, y]) => [r.left - B.left + (x - v.x) * k, r.top - B.top + (y - v.y) * k]; return b.strokes.map((s) => [pt(s[0]), pt(s[s.length - 1])]); });
    const pg = await seen(p), near = (l, v) => Math.min(...l.map((x) => Math.abs(x - v))), box = gaps(pg.cols)[1], wide = at[0][1][0] - at[0][0][0];
    const miss = Math.max(near(pg.cols, at[0][0][0]), near(pg.cols, at[0][1][0]), near(pg.rows, at[0][0][1]), near(pg.rows, at[1][0][1])); if (miss > 2.6 || Math.abs(wide / box - 2) > 0.08) off[k + size] = { miss, wide, box, at, cols: pg.cols.slice(0, 6), rows: pg.rows.slice(0, 14) };
  }
  ok(!Object.keys(off).length, 'The writing pad has the note’s paper: two boxes drawn around there are two boxes on the page, on its lines, at S, M and L', off);
  ok(!errs.length, 'pad: no errors', errs); await c.close();
}

/** Today and pages: ⋯ › Paper… */
async function days(browser) {
  await Promise.all(Object.entries(DEV).map(async ([dev, o]) => {
    const { c, p, errs } = await start(browser, o); await p.evaluate(() => { location.hash = '#/n/j1'; }); await p.waitForSelector('.jn-item');
    const set = async (k) => { await p.click('#note-menu'); await p.click('.menu [data-v="paper"]'); await p.click(`.pp-dlg .sp-paper${k ? `[data-paper="${k}"]` : '.sp-none'}`); await p.click('.pp-dlg .primary'); await p.waitForTimeout(200); };
    ok(!(await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet)), `${dev}: Today has no lines until you pick a paper`); const bad = {};
    for (const k of ['notebook', 'legal', 'eng', 'fine', 'graph8', 'graph4', 'graph2', 'graph1']) {
      await set(k); await pic(p, `day-${dev}-${k}`); const s = await seen(p, '.jn-items'), r = await p.evaluate(() => { const lt = parseFloat(document.querySelector('#note-pane').style.getPropertyValue('--lt')), sc = document.querySelector('#note-scroll'); return { lt, n: [...document.querySelectorAll('.jn-items > .jn-item')].map((x) => +(x.getBoundingClientRect().height / lt).toFixed(3)), wide: sc.scrollWidth <= sc.clientWidth + 1 }; });
      const stand = s.words.map(([, b]) => { const y = s.rows.find((y) => y >= b - 1); return y === undefined ? 99 : +(y - b).toFixed(1); }); if (!r.n.every((v) => Math.abs(v - Math.round(v)) < 0.02) || !r.wide || (k !== 'graph2' && k !== 'graph1' && !(stand[0] > 0.3 && stand[0] < r.lt * 0.32))) bad[k] = { ...r, stand, words: s.words, rows: s.rows };
    }
    ok(!Object.keys(bad).length, `${dev}: each of them, with the lines of the day on its lines`, bad);
    await set('graph4'); await p.click('.jn-item:nth-child(1) .jn-md'); await p.waitForSelector('.jn-ta'); const ed = await p.evaluate(() => { const lt = parseFloat(document.querySelector('#note-pane').style.getPropertyValue('--lt')); return [...document.querySelectorAll('.jn-items > .jn-item')].map((x) => +(x.getBoundingClientRect().height / lt).toFixed(3)); }); ok(ed.every((v) => Math.abs(v - Math.round(v)) < 0.02), `${dev}: a line being written stays on them`, ed);
    await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('One more'); await p.waitForTimeout(150); ok((await cur(p)).items.length === 4, `${dev}: and a new one is added as before`); await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement.blur());
    await p.evaluate(() => { location.hash = '#/n/p1'; }); await p.waitForFunction(() => window.__notesmith.current.id === 'p1'); await p.waitForTimeout(200); ok(!(await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet)), `${dev}: a page doesn’t take the days’ paper`);
    await set('eng'); ok((await cur(p)).sheet === 'eng' && await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet) === 'eng', `${dev}: it has its own`); await p.evaluate(() => { location.hash = '#/n/j1'; }); await p.waitForTimeout(250); ok(await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet) === 'graph', `${dev}: and the days keep theirs`);
    await set(''); ok(!(await p.evaluate(() => document.querySelector('#note-pane').dataset.sheet || [...document.querySelectorAll('.jn-item')].some((x) => x.style.paddingBottom))), `${dev}: None: as it was`); await p.evaluate(() => { location.hash = '#/n/n1'; }); await p.waitForTimeout(200); ok((await cur(p)).style.paper === 'cream', `${dev}: notes weren’t changed by it`);
    ok(!errs.length, `${dev}: no errors`, errs); await c.close();
  }));
}

/** In what's saved: graph paper in real inches. */
async function out(browser) {
  const { c, p, errs } = await start(browser, DEV.computer), bad = {};
  for (const k of ALL) { await paper(p, k); const h = await saved(p), q = await c.newPage(); await q.setContent(h); if (OUT) await q.screenshot({ path: `${OUT}/papers-out-${k}.png` });
    const v = await q.evaluate(() => ({ html: getComputedStyle(document.documentElement).backgroundSize, img: getComputedStyle(document.documentElement).backgroundImage + getComputedStyle(document.body).backgroundImage, text: document.body.textContent.includes('nnnn mmmm') })); await q.close();
    if (!v.text || (GRAPH[k] ? !v.html.includes(`${+(GRAPH[k] * 96).toFixed(3)}px`) : k !== 'fine' && k !== 'field' && !/gradient/.test(v.img))) bad[k] = v; }
  ok(!Object.keys(bad).length, 'A note saved as a web page is on its paper, with graph paper’s boxes in real inches', bad); ok(!errs.length, 'out: no errors', errs); await c.close();
}

(async () => {
  const PARTS = { lines, boxes, looks, pick, column, field, pad, days, out }, want = process.argv.slice(2).filter((a) => PARTS[a]), browser = await chromium.launch();
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  for (const [k, f] of Object.entries(PARTS)) if (!want.length || want.includes(k)) { console.log('\n' + k); try { await f(browser); } catch (e) { ok(false, k + ' stopped: ' + e.message.split('\n')[0]); } }
  await browser.close(); console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})();
