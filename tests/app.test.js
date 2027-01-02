// End-to-end checks on an emulated iPad, iPhone and computer (Chromium). Run: node tests/app.test.js  (with the app served on URL)
// Scribble can't be automated: try it by hand on a real iPad before each release.
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');

// a new document of a type, from the ＋ New menu (its info form asks for a title)
async function newDoc(p, type = 'note', title = 'Test document') {
  await p.click('#new-note');
  await p.click(`.menu [data-v="t:${type}"]`);
  await p.waitForSelector('.info-dlg');
  await p.fill('#info-title', title);
  await p.click('.dlg button[value="ok"]');
  await p.waitForSelector('.info-dlg', { state: 'detached' });
}
const URL_ = process.env.URL || 'http://localhost:8765/';
const OUT = process.env.OUT || null;

/** These look at the list with every document in it (Sort › Projects’ documents here too). tests/project.test.js has a project's documents on its page only. */
const launch = async (o) => { const b = await chromium.launch(o), make = b.newContext.bind(b); b.newContext = async (x) => { const c = await make(x); await c.addInitScript(() => { try { if (localStorage.getItem('projDocs') === null) localStorage.setItem('projDocs', 'list'); } catch { /* about:blank */ } }); return c; }; return b; };
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) failed++; };

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ ...devices['iPad (gen 7) landscape'], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  const pen = async (pts) => {
    const ev = (type, [x, y], buttons) => cdp.send('Input.dispatchMouseEvent',
      { type, x, y, button: 'left', buttons, clickCount: 1, pointerType: 'pen', force: 0.5 });
    await ev('mousePressed', pts[0], 1);
    for (const p of pts.slice(1)) await ev('mouseMoved', p, 1);
    await ev('mouseReleased', pts[pts.length - 1], 0);
  };
  const fingers = async (n, x = 700, y = 600) => {
    const pts = Array.from({ length: n }, (_, i) => ({ x: x + i * 60, y }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(50);
  };
  const note = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.current)));
  // dialogs finish asynchronously: wait (up to 3 s) until the note matches
  const noteWhen = async (fn) => {
    const t = Date.now();
    let n;
    do { n = await note(); if (fn(n)) return n; await page.waitForTimeout(50); } while (Date.now() - t < 3000);
    return n;
  };

  await page.goto(URL_);

  console.log('Text and lists');
  await newDoc(page);
  // the empty paper is part of the text box, so Scribble works anywhere on the page
  const writable = await page.evaluate(() => {
    const sc = document.querySelector('#note-scroll').getBoundingClientRect();
    const pts = [0.45, 0.7, 0.9].map((f) => document.elementFromPoint(sc.left + sc.width * 0.6, sc.top + sc.height * f));
    return pts.every((e) => e && e.classList.contains('tb-ta'));
  });
  ok(writable, 'empty paper anywhere down the page is writable');
  const marginWritable = await page.evaluate(() => {
    const sc = document.querySelector('#note-scroll').getBoundingClientRect();
    return [sc.left + 12, sc.right - 8].every((x) => { const e = document.elementFromPoint(x, sc.top + sc.height * 0.6); return e && e.classList.contains('tb-ta'); });
  });
  ok(marginWritable, 'the left margin and the right edge are writable too');
  ok((await page.getAttribute('#note-title', 'inputmode')) === 'none' && (await page.getAttribute('.tb-ta', 'inputmode')) === 'none',
    'iPad: the keyboard does not come up by itself');
  await page.fill('#note-title', 'Site walk — Level 4');
  await page.click('.tb-ta');
  await page.keyboard.type('Walk with the engineer');
  await page.keyboard.press('Enter');
  await page.click('[data-key="bullets"]');
  await page.keyboard.type('Rebar');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Grid B-3');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');   // empty child: out one level
  await page.keyboard.type('Cover');
  let n = await note();
  let text = n.blocks[0].text.replace(/ /g, '_');
  ok(text === 'Walk with the engineer\n•_Rebar\n____–_Grid B-3\n•_Cover', 'bullets with a child: ' + JSON.stringify(text));
  await page.click('[data-key="numbers"]');
  n = await note();
  ok(n.blocks[0].text.split('\n')[3].replace(/ /g, '_') === '1._Cover', 'numbering toggles the line');

  console.log('Undo');
  await page.click('#undo');
  n = await note();
  ok(n.blocks[0].text.endsWith('• Cover'), 'undo brings back the bullet');
  await page.click('#redo');
  await page.focus('.blk-text .tb-ta');
  await page.keyboard.press('Control+z');
  ok((await note()).blocks[0].text.split('\n')[3].replace(/\u00a0/g, '_') === '•_Cover', 'Ctrl+Z undoes');
  await page.keyboard.press('Control+y');
  ok((await note()).blocks[0].text.split('\n')[3].replace(/\u00a0/g, '_') === '1._Cover', 'Ctrl+Y redoes');

  const enterBox = await page.locator('[data-key="enter"]').boundingBox();
  const bkspBox = await page.locator('[data-key="bksp"]').boundingBox();
  ok(enterBox.width >= 3 * bkspBox.width && enterBox.height > bkspBox.height, `Enter is a big key (${Math.round(enterBox.width)}×${Math.round(enterBox.height)})`);
  const lines0 = (await note()).blocks[0].text.split('\n').length;
  await page.click('[data-key="enter"]');
  ok((await note()).blocks[0].text.split('\n').length === lines0 + 1, 'Enter starts a new line');
  await page.click('#undo');

  console.log('Finger taps');
  console.log('    before:', JSON.stringify(await page.evaluate(() => window.__notesmith.debug)));
  const last = async () => (await note()).blocks[0].text.split('\n')[3].replace(/\u00a0/g, '_');
  const lastWhen = async (want) => { for (let i = 0; i < 20; i++) { if ((await last()) === want) return want; await page.waitForTimeout(50); } return last(); };
  await fingers(2);
  const undone = (await lastWhen('•_Cover')) === '•_Cover';
  if (!undone) console.log('    debug:', JSON.stringify(await page.evaluate(() => window.__notesmith.debug)), JSON.stringify(await last()));
  ok(undone, 'two-finger tap undoes');
  await fingers(3);
  ok((await lastWhen('1._Cover')) === '1._Cover', 'three-finger tap redoes');
  await fingers(1);
  ok((await last()) === '1._Cover', 'a one-finger tap does neither');

  console.log('Handwriting');
  await page.keyboard.press('End');
  await page.click('#add-ink');
  await page.waitForSelector('#pad:not([hidden])');
  const box = await page.locator('#pad-canvas').boundingBox();
  const x = box.x + 40, y = box.y + 20;
  await pen([[x, y + 30], [x + 10, y + 10], [x + 20, y + 40], [x + 30, y + 12], [x + 40, y + 38]]);
  await pen([[x + 60, y + 20], [x + 60, y + 44]]);
  // a resting palm: once a Pencil is seen, fingers scroll and don't draw
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + 200, y: y + 30 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 240, y: y + 40 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  if (OUT) await page.screenshot({ path: OUT + '/pad.png' });
  await page.click('#pad-done');
  n = await note();
  const ink = n.blocks.find((b) => b.type === 'ink');
  ok(ink && ink.strokes.length === 2, 'two pen strokes placed, the palm ignored');
  ok(ink && ink.strokes[0][0].length === 4, 'points keep time and pressure');
  ok(await page.locator('.blk-ink svg path').count() === 1, 'ink shown in the note');
  ok(n.blocks.map((b) => b.type).join() === 'text,ink,text', 'blocks: text, ink, text');

  console.log('Convert to text');
  await page.click('.blk-ink .blk-more');
  await page.click('.menu [data-v="convert"]');
  await page.fill('#conv-ta', 'check cover');
  await page.click('.dlg button[value="keep"]');
  n = await noteWhen((x) => x.blocks.some((b) => b.recognized));
  ok(n.blocks.find((b) => b.type === 'ink').recognized === 'check cover', 'handwriting kept, with search text');

  console.log('Photos');
  const chooser = page.waitForEvent('filechooser');
  await page.click('#add-photo');
  await (await chooser).setFiles(path.join(__dirname, '..', 'icons', 'icon-512.png'));
  await page.waitForSelector('.dlg textarea');
  await page.fill('.dlg textarea', 'Rebar at grid B-3 before the pour');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.blocks.some((b) => b.desc));
  const ph = n.blocks.find((b) => b.type === 'photo');
  ok(ph && ph.desc === 'Rebar at grid B-3 before the pour', 'photo added with its description');
  ok(ph && ph.name.endsWith('.jpg') && ph.w === 512, 'photo re-encoded as JPEG');
  await page.waitForFunction(() => document.querySelector('.blk-photo img').naturalWidth > 0);
  ok(true, 'photo shown in the note');

  console.log('Viewer and markup');
  await page.click('.ph-open');
  await page.waitForSelector('.viewer');
  ok((await page.textContent('.pv-desc')) === 'Rebar at grid B-3 before the pour', 'viewer shows the description');
  await page.click('.pv-actions [data-a="markup"]');
  await page.waitForSelector('.photo-editor canvas');
  await page.waitForTimeout(100);
  const cb = await page.locator('.photo-editor canvas').boundingBox();
  await pen([[cb.x + 20, cb.y + 20], [cb.x + 80, cb.y + 60], [cb.x + 120, cb.y + 50]]);
  await page.click('.pe-bar [data-a="save"]');
  await page.waitForSelector('.photo-editor', { state: 'detached' });
  n = await note();
  const ph2 = n.blocks.find((b) => b.type === 'photo');
  ok(ph2.orig === ph.media && ph2.media !== ph.media && ph2.marks.length === 1, 'markup saved as a new image, original kept');
  if (OUT) await page.screenshot({ path: OUT + '/viewer.png' });
  await page.click('.pv-close');

  console.log('Photo size');
  const phPx = () => page.evaluate(() => { const f = document.querySelector('.blk-photo'); return [f.querySelector('.ph-frame').getBoundingClientRect().width, f.clientWidth]; });
  await page.click('.blk-photo .blk-more');
  await page.click('.menu [data-v="sz:50"]');
  n = await noteWhen((x) => x.blocks.some((b) => b.pct === 50));
  let [fw, cw] = await phPx();
  ok(n.blocks.find((b) => b.type === 'photo').pct === 50 && Math.abs(fw / cw - 0.5) < 0.01, 'Medium, in the ⋯ menu: the photo is half the page wide');
  await page.locator('.blk-photo .ph-grip').scrollIntoViewIfNeeded();
  const top0 = await page.evaluate(() => document.querySelector('#note-scroll').scrollTop);
  const gb = await page.locator('.blk-photo .ph-grip').boundingBox(), gx = gb.x + gb.width / 2, gy = gb.y + gb.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gx, y: gy }] });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: gx + cw * 0.25 * i / 8, y: gy + 10 * i / 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  n = await noteWhen((x) => x.blocks.some((b) => b.type === 'photo' && b.pct === 75));
  [fw, cw] = await phPx();
  ok(n.blocks.find((b) => b.type === 'photo').pct === 75 && Math.abs(fw / cw - 0.75) < 0.01, 'drag the ⤡ corner with a finger: it grows with it (and holds at ¾)');
  ok((await page.evaluate(() => document.querySelector('#note-scroll').scrollTop)) === top0 && !(await page.isVisible('.menu')), 'the page didn’t scroll, and no menu');
  await page.click('#undo');
  n = await noteWhen((x) => x.blocks.some((b) => b.type === 'photo' && b.pct === 50));
  ok(n.blocks.find((b) => b.type === 'photo').pct === 50, 'undo takes a resize back');
  await page.waitForTimeout(300);
  await page.click('.blk-photo .ph-grip');
  await page.click('.menu [data-v="sz:auto"]');
  n = await noteWhen((x) => x.blocks.some((b) => b.type === 'photo' && !b.pct));
  [fw, cw] = await phPx();
  const fit = await page.evaluate(() => Math.min(document.querySelector('.blk-photo').clientWidth, innerHeight * 0.6));
  ok(!n.blocks.find((b) => b.type === 'photo').pct && Math.abs(fw - fit) < 2, 'tap the corner for the sizes: Auto is as wide as fits again');

  console.log('Style: fonts, colors, paper');
  await page.click('#style-btn');
  await page.waitForSelector('.style-panel');
  await page.click('.style-panel [data-font="typewriter"]');
  await page.click('.style-panel [data-ink="#c62828"]');
  await page.click('.style-panel [data-paper="yellow"]');
  await page.click('.style-panel [data-lines="grid"]');
  await page.click('.style-panel [data-fs="28"]');
  n = await note();
  ok(n.style.font === 'typewriter' && n.style.color === '#c62828' && n.style.paper === 'yellow' && n.style.lines === 'grid' && n.style.size === 28,
    'style saved with the note: ' + JSON.stringify(n.style));
  const look = await page.evaluate(() => {
    const ta = document.querySelector('.tb-ta'), cs = getComputedStyle(ta);
    return { font: cs.fontFamily, color: cs.color, paper: getComputedStyle(document.querySelector('#blocks')).backgroundColor, lt: cs.lineHeight };
  });
  const rgbOf = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
  ok(/Typewriter|Courier/.test(look.font) && look.color === rgbOf('#c62828') && look.paper === rgbOf('#fdf2a6') && look.lt === '39px',
    'page shows the font, ink color, paper and size (compact lines): ' + JSON.stringify(look));
  const ltNow = () => page.evaluate(() => getComputedStyle(document.querySelector('.tb-ta')).lineHeight);
  await page.click('.style-panel [data-spacing="roomy"]');
  ok((await ltNow()) === '48px' && (await note()).style.spacing === 'roomy', 'Line spacing: Roomy spreads the lines out');
  await page.click('.style-panel [data-spacing="compact"]');
  ok((await ltNow()) === '39px', '…Compact (the usual) keeps them close');
  // every handwriting and photo block is a whole number of lines tall, so text stays on the lines
  const aligned = await page.evaluate(() => {
    const lt = parseFloat(getComputedStyle(document.querySelector('#blocks')).getPropertyValue('--lt'));
    return [...document.querySelectorAll('.blk')].every((b) => Math.abs(b.getBoundingClientRect().height / lt - Math.round(b.getBoundingClientRect().height / lt)) < 0.05);
  });
  ok(aligned, 'blocks line up with the page lines');
  await page.click('.style-panel [data-step="1"]');
  ok((await note()).style.size === 32 && (await page.textContent('.sp-size')) === '32 pt', 'A+ steps up to the next size');
  await page.click('.style-panel [data-step="-1"]');
  if (OUT) await page.screenshot({ path: OUT + '/style-panel.png' });
  await page.click('.sp-close');
  await page.click('#undo');
  n = await note();
  ok(n.style.size === 32 && n.style.font === 'typewriter', 'undo takes back one style change');
  await page.click('#redo');
  await newDoc(page);
  n = await note();
  ok(n.style.font === 'typewriter' && n.style.paper === 'yellow', 'a new note starts with the last look');
  await page.goBack();
  await page.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.title === 'Site walk — Level 4');

  console.log('The looks');
  const scrollPaper = () => page.evaluate(() => getComputedStyle(document.querySelector('#note-scroll')).backgroundColor);
  const wear = async (id) => { await page.click('#app-menu'); await page.click('.menu [data-v="look"]'); await page.click(`[data-look-pick="${id}"]`); await page.click('.lk-dlg .primary'); await page.waitForSelector('.lk-dlg', { state: 'detached' }); };
  ok(await page.evaluate(() => document.documentElement.dataset.look === 'office' && !document.documentElement.classList.contains('aged')), 'it starts in Office');
  await wear('aged');
  const agedPaper = rgbOf(await page.evaluate(() => window.__notesmith.shown('#fdf2a6', 'paper')));
  ok(await page.evaluate(() => document.documentElement.classList.contains('aged')) && (await scrollPaper()) === agedPaper && agedPaper !== 'rgb(253, 242, 166)', 'Worn notebook: the paper is yellowed: ' + agedPaper);
  ok(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper-grain').trim().startsWith('url(')), 'the paper has grain');
  if (OUT) await page.screenshot({ path: OUT + '/aged.png' });
  await wear('classic');
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('aged'))) && (await scrollPaper()) === 'rgb(253, 242, 166)', 'Classic notebook: the paper as chosen');
  await wear('office');

  console.log('Hiding the notes list');
  const pageW = async () => (await page.locator('#note-pane').boundingBox()).width;
  const w0 = await pageW();
  await page.click('#side-btn');
  ok(!(await page.isVisible('#list-pane')) && (await pageW()) > w0 + 200, 'list hidden, the page takes the whole screen');
  await page.reload();
  await page.waitForSelector('.blk-photo');
  ok(!(await page.isVisible('#list-pane')), 'stays hidden after reopening');
  await page.click('#side-btn');
  ok(await page.isVisible('#list-pane'), 'the button brings the list back');

  console.log('Scrolling: fingers yes, Pencil no');
  const sb = await page.locator('#note-scroll').boundingBox();
  const sx = sb.x + sb.width * 0.6;
  await page.evaluate(() => { document.querySelector('#note-scroll').scrollTop = 0; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sb.y + 500 }] });
  for (let k = 1; k <= 10; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx, y: sb.y + 500 - k * 30 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(600);
  const fingerTop = await page.evaluate(() => document.querySelector('#note-scroll').scrollTop);
  ok(fingerTop > 200, 'a finger drag scrolls the page (' + Math.round(fingerTop) + ' px)');
  // (the flick glides on for a moment, longer on a busy computer: the Pencil comes once the page is still)
  await page.evaluate(() => new Promise((r) => { const s = document.querySelector('#note-scroll'); let was = -1, n = 0; const f = () => { n = s.scrollTop === was ? n + 1 : 0; was = s.scrollTop; if (n > 9) r(); else requestAnimationFrame(f); }; f(); }));
  await page.evaluate(() => { document.querySelector('#note-scroll').scrollTop = 0; });
  await pen([[sx, sb.y + 500], [sx, sb.y + 420], [sx, sb.y + 340], [sx, sb.y + 260], [sx, sb.y + 200]]);
  ok((await page.evaluate(() => document.querySelector('#note-scroll').scrollTop)) === 0, 'the Pencil never scrolls the page');
  ok((await page.evaluate(() => getComputedStyle(document.querySelector('#note-scroll')).touchAction)) === 'none', 'the browser does not pan the page by touch');

  console.log('Saving and search');
  await page.evaluate(() => window.__notesmith.flush());
  await page.reload();
  await page.waitForSelector('.blk-photo');
  n = await note();
  ok(n.title === 'Site walk — Level 4' && n.blocks.map((b) => b.type).join() === 'text,ink,text,photo,text', 'note is there after reloading: ' + n.blocks.map((b) => b.type).join());
  await page.fill('#search', 'pour');
  ok(await page.locator('.note-item').count() === 1, 'search finds a photo description');
  if (OUT) await page.screenshot({ path: OUT + '/list.png' });
  await page.fill('#search', 'check cover');
  ok(await page.locator('.note-item').count() === 1, 'search finds handwriting search text');
  await page.fill('#search', 'zebra');
  ok(await page.locator('.note-item').count() === 0, 'search hides what does not match');
  await page.fill('#search', '');
  if (OUT) await page.screenshot({ path: OUT + '/note.png' });

  console.log('Deleting with Undo');
  await page.click('.blk-photo .blk-more');
  await page.click('.menu [data-v="delete"]');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => !x.blocks.some((b) => b.type === 'photo'));
  ok(!n.blocks.some((b) => b.type === 'photo'), 'photo deleted');
  await page.click('#toast button');
  n = await note();
  ok(n.blocks.some((b) => b.type === 'photo'), 'Undo brings the photo back');

  await page.click('#note-menu');
  await page.click('.menu [data-v="delete"]');
  await page.click('.dlg button[value="ok"]');
  await page.waitForFunction(() => document.querySelectorAll('.note-item').length === 1).catch(() => {});
  ok(await page.locator('.note-item').count() === 1, 'note deleted');
  await page.click('#toast button');
  await page.waitForFunction(() => document.querySelectorAll('.note-item').length === 2);
  ok(await page.locator('.note-item').count() === 2, 'Undo brings the note back');

  console.log('Finger taps on the handwriting pad');
  await newDoc(page);
  await page.click('#add-ink');
  await page.waitForSelector('#pad:not([hidden])');
  const pb = await page.locator('#pad-canvas').boundingBox();
  await pen([[pb.x + 40, pb.y + 30], [pb.x + 80, pb.y + 40]]);
  await pen([[pb.x + 120, pb.y + 30], [pb.x + 160, pb.y + 40]]);
  await pen([[pb.x + 200, pb.y + 30], [pb.x + 240, pb.y + 40]]);
  await page.waitForTimeout(1100);                      // right after the Pencil, taps are treated as a hand resting
  await fingers(2, pb.x + 300, pb.y + 60);
  await fingers(2, pb.x + 300, pb.y + 60);
  await fingers(3, pb.x + 300, pb.y + 60);
  await page.click('#pad-done');
  n = await note();
  const padInk = n.blocks.find((b) => b.type === 'ink');
  ok(padInk && padInk.strokes.length === 2, 'two-finger taps undo strokes, three fingers redo one');

  console.log('Writing with a pen keeps the page still');
  await newDoc(page);
  await page.click('.tb-ta');
  for (let i = 1; i <= 25; i++) { await page.keyboard.type('Line ' + i); await page.keyboard.press('Enter'); }
  // long after any key or pen event (Scribble may keep the pen's own events from the page)
  await page.waitForTimeout(2600);
  // Safari's engine (WebKit) pulls the page's scroll back at once when a measurement shrinks the page;
  // Chromium waits. Do as WebKit does here, so this test sees what an iPad does.
  await page.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight');
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get() {
      const v = d.get.call(this);
      const sc = document.querySelector('#note-scroll'), max = d.get.call(sc) - sc.clientHeight;
      if (sc.scrollTop > max) sc.scrollTop = max;
      return v;
    } });
  });
  const still = await page.evaluate(() => {
    const sc = document.querySelector('#note-scroll'), ta = document.querySelector('.tb-ta');
    sc.scrollTop = sc.scrollHeight - sc.clientHeight;
    const before = sc.scrollTop;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
    document.execCommand('insertText', false, 'and the stair rail');     // text without key presses, as Scribble writes it
    return [Math.round(before), Math.round(sc.scrollTop)];
  });
  ok(still[0] > 100 && still[0] === still[1], `the page stays put while writing turns into text (${still[0]} → ${still[1]})`);
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector('#note-scroll').scrollTop = 0; });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const ta = document.querySelector('.tb-ta'); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); });
  await page.waitForTimeout(400);
  ok((await page.evaluate(() => document.querySelector('#note-scroll').scrollTop)) === 0, 'starting to write does not scroll the page');

  console.log('Document types, info and projects');
  await page.click('#new-scratch');
  n = await note();
  ok(n.type === 'scratch' && !(await page.isVisible('.info-dlg')), 'one tap makes a scratch pad, no questions');
  let card = page.locator('.note-item.current');
  ok((await card.locator('.type-pill').textContent()) === 'Scratch pad' && (await card.locator('b').textContent()) === 'Scratch pad',
    'its card shows the type (and the type as its title, until it has one)');
  const docs0 = await page.locator('.note-item').count();
  await page.click('#new-note');
  await page.click('.menu [data-v="t:meeting"]');
  await page.waitForSelector('.info-dlg');
  await page.click('.dlg button[value="ok"]');
  ok(await page.isVisible('.info-dlg') && await page.isVisible('[data-err="doctitle"]'), 'a new document needs a title');
  await page.click('.dlg button[value="cancel"]');
  ok((await page.locator('.note-item').count()) === docs0, 'cancel: nothing is made');
  await page.click('#new-note');
  await page.click('.menu [data-v="t:meeting"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-title', 'OAC meeting #12');
  await page.fill('#info-project', 'Riverside Tower');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.title === 'OAC meeting #12');
  ok(n.type === 'meeting' && n.project === 'Riverside Tower', '＋ New makes a document of the type picked, with its title and project');
  await page.waitForFunction(() => { const e = document.querySelector('.note-item.current .ni-project'); return e && e.textContent === 'Riverside Tower'; });
  ok((await page.textContent('#note-project')) === 'Riverside Tower', 'the card and the page show the project');
  await page.click('#new-note');
  await page.click('.menu [data-v="t:site"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-title', 'Level 4 walk');
  await page.click('.proj-chip:has-text("Riverside Tower")');
  ok((await page.inputValue('#info-project')) === 'Riverside Tower', 'a project typed once is there to pick next time');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.title === 'Level 4 walk');
  ok(n.project === 'Riverside Tower' && n.type === 'site', 'the picked project is saved');
  await newDoc(page, 'meeting', 'Kickoff');
  n = await note();
  ok(n.project === '' && n.title === 'Kickoff', 'the project is optional');
  await page.click('#note-info');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-title', 'Stand-up — Level 4');
  await page.click('.type-chip:has-text("Daily stand-up")');
  await page.fill('#info-created', '');
  await page.click('.dlg button[value="ok"]');
  ok(await page.isVisible('[data-err="created"]'), 'the date created is required');
  await page.fill('#info-created', '2025-03-14T08:30');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.type === 'standup');
  const when = await page.evaluate(() => { const d = new Date(window.__notesmith.current.created); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join(); });
  ok(n.title === 'Stand-up — Level 4' && n.type === 'standup' && when === '2025,3,14,8,30', 'document info sets the title, type and date created');
  await page.waitForFunction(() => { const p = document.querySelector('.note-item.current .type-pill'); return p && p.textContent === 'Daily stand-up'; });
  card = page.locator('.note-item.current');
  ok((await card.locator('.nd-date').textContent()) === '3/14/25' && (await card.getAttribute('title')).includes('Mar 14, 2025'), 'its line in the list shows the type, title and date created');
  ok((await page.textContent('#note-type')) === 'Daily stand-up' && (await page.textContent('#note-date')).includes('Mar 14, 2025'), 'the page shows the type and date');
  ok((await page.textContent('#note-list li:last-child')).includes('Stand-up — Level 4'), 'the list is in order of date created');
  await page.click('#note-info');
  await page.waitForSelector('.info-dlg');
  await page.fill('.info-dlg input[name="newtype"]', 'Punch list');
  await page.click('.add-type-btn');
  ok(await page.isChecked('.type-chip input[value="custom:Punch list"]'), 'a new type can be added, and is picked');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.type === 'custom:Punch list');
  ok(n.type === 'custom:Punch list', 'the document takes the new type');
  await page.click('#undo');
  n = await noteWhen((x) => x.type === 'standup');
  ok(n.type === 'standup', 'undo takes back a change of type');
  await page.click('#new-note');
  ok(await page.isVisible('.menu [data-v="t:custom:Punch list"]'), 'the new type is offered for new documents');
  await page.click('.menu [data-v="t:custom:Punch list"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-title', 'Level 2 items');
  await page.click('.dlg button[value="ok"]');
  ok((await noteWhen((x) => x.title === 'Level 2 items')).type === 'custom:Punch list', 'a document of the new type');
  await page.fill('#search', 'punch');
  ok(await page.locator('.note-item').count() === 1, 'search finds documents by type');
  await page.fill('#search', 'riverside');
  ok(await page.locator('.note-item').count() === 2 && (await page.textContent('#note-count')).includes('2 found'), 'search finds documents by project');
  await page.fill('#search', '');
  await page.click('#note-info');
  await page.waitForSelector('.info-dlg');
  await page.fill('.info-dlg input[name="newtype"]', 'Temp');
  await page.click('.add-type-btn');
  await page.click('.type-chip:has-text("Temp") .chip-x');
  ok(!(await page.isVisible('.type-chip:has-text("Temp")')), 'a type no document uses can be removed');
  await page.click('.dlg button[value="cancel"]');

  console.log('Sorting the list');
  await page.click('#sort-btn');
  await page.click('.menu [data-v="sort:edited"]');
  ok(!(await page.textContent('#note-list li:last-child')).includes('Stand-up') && (await page.textContent('#sort-label')) === 'Last edited', 'by last edited');
  await page.click('#sort-btn');
  await page.click('.menu [data-v="sort:title"]');
  const titles = await page.$$eval('.note-item b', (bs) => bs.map((x) => x.textContent));
  const sortedTitles = await page.evaluate((t) => [...t].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })), titles);
  ok(JSON.stringify(titles) === JSON.stringify(sortedTitles), 'by title, A–Z');
  await page.click('#sort-btn');
  await page.click('.menu [data-v="sort:project"]');
  const pheads = await page.$$eval('#note-list .group-head', (hs) => hs.map((h) => h.textContent));
  ok(pheads[0] === 'Riverside Tower' && pheads[pheads.length - 1] === 'No project', 'by project, in groups: ' + pheads.join(' | '));
  await page.click('#sort-btn');
  await page.click('.menu [data-v="sort:type"]');
  const theads = await page.$$eval('#note-list .group-head', (hs) => hs.map((h) => h.textContent));
  ok(theads[0] === 'Scratch pad' && theads.includes('Meeting minutes') && theads.includes('Punch list'), 'by type, in groups: ' + theads.join(' | '));
  if (OUT) await page.screenshot({ path: OUT + '/sorted.png' });
  await page.click('#sort-btn');
  await page.click('.menu [data-v="sort:created-asc"]');
  ok((await page.textContent('#note-list li.nd-li >> nth=0')).includes('Stand-up'), 'by date created, oldest first');
  await page.click('#sort-btn');
  await page.click('.menu [data-v="sort:created"]');
  ok((await page.locator('#note-list .group-head').count()) === 0 && (await page.textContent('#sort-label')) === 'Date created', 'back to date created');

  await page.click('#note-list .note-item:has-text("Stand-up")');
  await page.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.type === 'standup');
  const dl = page.waitForEvent('download');
  await page.click('#note-menu');
  await page.click('.menu [data-v="html"]');
  const exported = fs.readFileSync(await (await dl).path(), 'utf8');
  ok(exported.includes('Daily stand-up') && exported.includes('Stand-up — Level 4'), 'the export carries the type and title');

  console.log('Handwriting goes where the cursor is');
  await newDoc(page, 'note', 'Cursor test');
  await page.click('.tb-ta');
  await page.keyboard.type('Walk with the engineer');
  // tap to put the cursor after "Walk"
  await page.evaluate(() => { const ta = document.querySelector('.tb-ta'); ta.setSelectionRange(4, 4); ta.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForTimeout(700);
  // Scribble, for writing lower down the page: it moves the selection to the end and adds new lines first
  const scribble = (text) => page.evaluate((t) => {
    const ta = document.querySelector('.tb-ta');
    ta.setSelectionRange(ta.value.length, ta.value.length);
    document.execCommand('insertText', false, t);
    return ta.value;
  }, text);
  ok((await scribble('\n\nquickly')) === 'Walk quickly with the engineer', 'writing lands at the cursor, on the same line, spaced');
  ok((await scribble('\n')) === 'Walk quickly with the engineer', 'a new line from writing is dropped');
  ok((await scribble('\nslowly')) === 'Walk quickly slowly with the engineer', 'the next writing follows on from the last');
  await page.evaluate(() => { const ta = document.querySelector('.tb-ta'); ta.setSelectionRange(ta.value.length, ta.value.length); ta.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForTimeout(700);
  ok((await scribble('\n\n\nDone.')) === 'Walk quickly slowly with the engineer Done.', 'at the end of the text too');
  await page.evaluate(() => { const ta = document.querySelector('.tb-ta'); ta.setSelectionRange(9, 9); document.execCommand('insertText', false, ' '); });
  ok((await note()).blocks[0].text === 'Walk quic kly slowly with the engineer Done.', 'a single space (splitting a word) stays where it was drawn');
  await page.evaluate(() => { const ta = document.querySelector('.tb-ta'); ta.setSelectionRange(9, 10); document.execCommand('delete'); ta.setSelectionRange(ta.value.length, ta.value.length); });
  await page.keyboard.press('Enter');
  await page.keyboard.type('Next');
  ok((await note()).blocks[0].text === 'Walk quickly slowly with the engineer Done.\nNext', 'Enter still starts a new line');
  const sk = await page.locator('#keybar [data-key="space"]').boundingBox(), ek = await page.locator('#keybar [data-key="enter"]').boundingBox();
  const fits = await page.evaluate(() => { const b = document.querySelector('#bottombar'); return b.scrollWidth <= b.clientWidth + 1; });
  ok(sk.width >= 150 && sk.width > ek.width && fits, `a long space bar (${Math.round(sk.width)} px, Enter ${Math.round(ek.width)}), and every key still fits on the bar`);
  await page.click('#keybar [data-key="space"]');
  ok((await note()).blocks[0].text === 'Walk quickly slowly with the engineer Done.\nNext ', 'the space bar puts a space at the cursor');
  await page.waitForTimeout(700);
  ok((await scribble('\nsteps')) === 'Walk quickly slowly with the engineer Done.\nNext steps', 'and writing carries on after it, on the same line');

  console.log('Meeting minutes: attendees and details');
  await page.click('#new-note');
  await page.click('.menu [data-v="t:meeting"]');
  await page.waitForSelector('.info-dlg');
  ok(await page.isVisible('.meeting-sec'), 'meeting minutes ask for the meeting details');
  const modes = await page.$$eval('.info-dlg input[inputmode]', (xs) => [...new Set(xs.map((x) => x.getAttribute('inputmode')))]);
  ok(modes.length === 1 && modes[0] === 'text' && (await page.getAttribute('#note-title', 'inputmode')) === 'none',
    'document info brings up the keyboard (the page stays Pencil-first)');
  await page.fill('#info-title', 'OAC meeting #13');
  await page.fill('#info-project', 'Riverside Tower');
  await page.fill('#info-location', 'Site trailer');
  await page.fill('#info-purpose', 'Weekly OAC');
  await page.fill('.info-dlg input[name="attname"]', 'Jane Doe');
  await page.fill('.info-dlg input[name="attco"]', 'Owner');
  await page.click('.att-add-btn');
  await page.fill('.info-dlg input[name="attname"]', 'Sam Lee');
  await page.fill('.info-dlg input[name="attco"]', 'Architect');
  await page.press('.info-dlg input[name="attco"]', 'Enter');
  ok(await page.locator('.att-list li').count() === 2, 'attendees are added (Add, or Enter)');
  await page.click('.att-list li:has-text("Sam Lee") .chip-x');
  ok(await page.locator('.att-list li').count() === 1, 'and removed');
  await page.fill('.info-dlg input[name="attname"]', 'Sam Lee');
  await page.fill('.info-dlg input[name="attco"]', 'Architect');           // not added with ＋ Add: still counts
  await page.fill('#info-next', '2026-12-05T10:00');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.title === 'OAC meeting #13');
  ok(n.meeting && n.meeting.attendees.length === 2 && n.meeting.location === 'Site trailer' && n.meeting.purpose === 'Weekly OAC' && !!n.meeting.next,
    'the attendees and details are saved');
  const mbox = await page.textContent('#note-meeting');
  ok(mbox.includes('Jane Doe') && mbox.includes('Architect') && mbox.includes('Site trailer') && mbox.includes('Weekly OAC'), 'the page shows them');
  await page.waitForFunction(() => { const c = document.querySelector('.note-item.current'); return c && c.title.includes('2 attendees'); });
  ok(true, 'the card counts the attendees');
  await page.click('#new-note');
  await page.click('.menu [data-v="t:meeting"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-title', 'OAC meeting #14');
  await page.fill('#info-project', 'Riverside Tower');
  const roster = await page.evaluate(() => JSON.parse(localStorage.getItem('projectPeople'))['riverside tower']);
  ok(roster && roster.people.length === 2 && roster.people.some((a) => a.name === 'Sam Lee' && a.company === 'Architect'), 'the attendees were saved to the project');
  ok(await page.isVisible('.att-suggest [data-person="Jane Doe"]') && (await page.textContent('.att-suggest')).includes('Riverside Tower people'),
    "the project's people are offered at once");
  ok((await page.textContent('.att-all')).includes('Riverside Tower (2)'), 'and all of them in one tap');
  ok((await page.textContent('.att-copy')).includes('OAC meeting #13'), 'the next meeting offers the same people as the last one of the project');
  await page.click('.att-copy');
  ok(await page.locator('.att-list li').count() === 2, 'all of them in one tap');
  await page.click('.att-list li:has-text("Jane Doe") .chip-x');
  await page.fill('.info-dlg input[name="attname"]', 'jan');
  ok(await page.isVisible('.att-suggest [data-person="Jane Doe"]'), 'people from earlier meetings are suggested as you write a name');
  await page.click('.att-suggest [data-person="Jane Doe"]');
  ok(await page.locator('.att-list li').count() === 2, 'tap one to add them');
  await page.click('.type-chip:has-text("Site visit notes")');
  ok(!(await page.isVisible('.meeting-sec')), 'other types have no meeting details');
  await page.click('.type-chip:has-text("Meeting minutes")');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.title === 'OAC meeting #14');
  ok(n.meeting.attendees.length === 2, 'saved');
  await page.click('#new-note');
  await page.click('.menu [data-v="t:meeting"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-project', 'Harbor Point Garage');
  ok(!(await page.isVisible('.att-suggest [data-person="Jane Doe"]')), "another project doesn't offer Riverside Tower's people");
  await page.fill('#info-project', 'Riverside Tower');
  await page.click('.att-suggest .proj-chip-wrap:has([data-person="Jane Doe"]) .chip-x');
  ok(!(await page.isVisible('.att-suggest [data-person="Jane Doe"]')) &&
    !(await page.evaluate(() => JSON.parse(localStorage.getItem('projectPeople'))['riverside tower'].people.some((a) => a.name === 'Jane Doe'))),
    'someone can be taken off a project');
  await page.click('.dlg button[value="cancel"]');
  await page.fill('#search', 'architect');
  ok(await page.locator('.note-item').count() === 2, 'search finds meetings by attendee');
  await page.fill('#search', '');
  ok(/Site trailer/.test(await page.textContent('#note-meeting')), 'the next one starts with the last one’s place');
  await page.click('#note-meeting .mt-k');
  await page.waitForSelector('.info-dlg');
  await page.click('.att-list li:has-text("Sam Lee") .chip-x');
  await page.click('.dlg button[value="ok"]');
  await noteWhen((x) => x.meeting.attendees.length === 1);
  await page.click('#undo');
  ok((await noteWhen((x) => x.meeting.attendees.length === 2)).meeting.attendees.length === 2, 'tap the box to edit; undo brings an attendee back');
  const dl2 = page.waitForEvent('download');
  await page.click('#note-menu');
  await page.click('.menu [data-v="html"]');
  const ex2 = fs.readFileSync(await (await dl2).path(), 'utf8');
  ok(ex2.includes('Attendees') && ex2.includes('Sam Lee<div class="co">Architect') && ex2.includes('Weekly OAC') === false, 'the export lists the attendees');
  if (OUT) await page.screenshot({ path: OUT + '/meeting.png' });

  console.log('Meeting minutes: action items');
  ok(await page.isVisible('#note-actions .ai-add'), 'meeting minutes have an action items table');
  await page.click('#note-actions .ai-add');
  await page.waitForSelector('.ai-row');
  ok(await page.evaluate(() => document.activeElement.classList.contains('ai-text')), 'a new action item is ready to write in');
  await page.keyboard.type('Send revised schedule');
  await page.click('.ai-row >> nth=0 >> .ai-owner-in');
  ok(await page.isVisible('.rp-pop [data-name="Jane Doe"]'), 'going to the responsible party brings up the meeting’s attendees');
  await page.click('.rp-pop [data-name="Jane Doe"]');
  await page.click('.rp-pop [data-name="Sam Lee"]');
  ok((await page.inputValue('.ai-row >> nth=0 >> .ai-owner-in')) === 'Jane Doe, Sam Lee', 'one or more responsible parties');
  await page.click('.rp-pop [data-name="Sam Lee"]');
  await page.click('.rp-pop .rp-done');
  ok(!(await page.isVisible('.rp-pop')), 'Done puts the list away');
  await page.fill('.ai-row >> nth=0 >> .ai-due', '12/2/26');
  await page.press('.ai-row >> nth=0 >> .ai-due', 'Tab');
  await page.click('.ai-row >> nth=0 >> .ai-text');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  ok(await page.locator('.ai-row').count() === 2 && await page.evaluate(() => document.activeElement.closest('.ai-row') === document.querySelectorAll('.ai-row')[1]),
    'Enter starts the next action item');
  await page.keyboard.type('Confirm steel delivery');
  await page.fill('.ai-row >> nth=1 >> .ai-owner-in', 'Sam Lee');
  await page.fill('.ai-row >> nth=1 >> .ai-due', '2020-01-15');
  await page.press('.ai-row >> nth=1 >> .ai-due', 'Tab');
  n = await noteWhen((x) => x.meeting.actions.length === 2 && x.meeting.actions[1].due === '2020-01-15');
  const [a1, a2] = n.meeting.actions;
  ok(a1.text === 'Send revised schedule' && a1.owner === 'Jane Doe' && a1.due === '2026-12-02' && a2.text === 'Confirm steel delivery' && a2.owner === 'Sam Lee',
    'action items keep their text, responsible party and target date (12/2/26 is a date)');
  ok((await page.inputValue('.ai-row >> nth=0 >> .ai-due')) === '12/2/26', 'shown as 12/2/26');
  ok(a1.created === await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }),
    'each action item has the date it was created');
  ok(await page.evaluate(() => document.querySelectorAll('.ai-row')[1].classList.contains('overdue')), 'past their due date, open items are marked overdue');
  await page.waitForFunction(() => { const c = document.querySelector('.note-item.current'); return c && c.title.includes('2 open action items') && c.querySelector('.nd-open').textContent === '2'; });
  ok(true, 'the card counts the open action items');
  await page.click('.ai-row >> nth=1 >> .ai-check');
  n = await noteWhen((x) => x.meeting.actions[1].done);
  ok(n.meeting.actions[1].done && await page.evaluate(() => document.querySelectorAll('.ai-row')[1].classList.contains('done')), 'an action item can be checked off');
  await page.click('.ai-row >> nth=0 >> .ai-del');
  n = await noteWhen((x) => x.meeting.actions.length === 1);
  ok(n.meeting.actions[0].text === 'Confirm steel delivery', 'and deleted');
  await page.click('#toast button');
  n = await noteWhen((x) => x.meeting.actions.length === 2);
  ok(n.meeting.actions[0].text === 'Send revised schedule', 'Undo brings it back');
  await page.click('.ai-row >> nth=0 >> .ai-del');
  n = await noteWhen((x) => x.meeting.actions.length === 1);
  await page.keyboard.press('Control+z');
  n = await noteWhen((x) => x.meeting.actions.length === 2);
  ok(n.meeting.actions[0].text === 'Send revised schedule', 'Ctrl+Z brings it back too');
  await page.fill('#search', 'steel');
  ok(await page.locator('.note-item').count() === 1, 'search finds action items');
  await page.fill('#search', '');
  await page.click('#note-info');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-location', 'Zoom');
  await page.click('.dlg button[value="ok"]');
  n = await noteWhen((x) => x.meeting.location === 'Zoom');
  ok(n.meeting.actions.length === 2, 'changing the document info keeps the action items');
  const dl3 = page.waitForEvent('download');
  await page.click('#note-menu');
  await page.click('.menu [data-v="html"]');
  const ex3 = fs.readFileSync(await (await dl3).path(), 'utf8');
  ok(ex3.includes('Action items') && ex3.includes('Send revised schedule') && ex3.includes('Jane Doe') && ex3.includes('Closed'), 'the export has the action items table');
  if (OUT) await page.screenshot({ path: OUT + '/actions.png' });
  await page.click('#note-list .note-item:has-text("Stand-up")');
  await page.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.type === 'standup');
  ok(!(await page.isVisible('#note-actions')), 'other types have no action items table');

  console.log('Meeting series: action items carried to the next meeting');
  const cur_ = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.current)));
  const curWhen = async (fn) => { const t = Date.now(); let c; do { c = await cur_(); if (c && fn(c)) return c; await page.waitForTimeout(50); } while (Date.now() - t < 3000); return c; };
  await page.click('#new-note');
  await page.click('.menu [data-v="t:meeting"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-project', 'Harbor Point');
  await page.fill('#info-series', 'OAC Meeting');
  ok((await page.inputValue('#info-title')) === 'OAC Meeting #1' && (await page.inputValue('#info-number')) === '1', 'a series: the first meeting is #1, and titled for it');
  await page.fill('input[name="attname"]', 'Pat Kim');
  await page.fill('input[name="attco"]', 'Owner');
  await page.click('.att-add-btn');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.info-dlg', { state: 'detached' });
  ok((await page.textContent('#note-meeting')).includes('OAC Meeting #1'), 'the page says which meeting of the series it is');
  for (const t of ['Submit shop drawings', 'Confirm crane date', 'Pour slab']) {
    await page.click('#note-actions .ai-add');
    await page.keyboard.type(t);
  }
  await page.click('.ai-row >> nth=2 >> .ai-check');
  let s1 = await curWhen((c) => c.meeting.actions.length === 3 && c.meeting.actions[2].status === 'closed');
  ok((await page.$$eval('.ai-num', (x) => x.map((e) => e.textContent))).join() === '1.01,1.02,1.03', 'action items are numbered by meeting: 1.01, 1.02…');
  ok(s1.meeting.actions[2].done, 'checked off: closed');

  // ⋯ › Next meeting in this series
  await page.click('#note-menu');
  await page.click('.menu [data-v="next-meeting"]');
  let s2 = await curWhen((c) => c.id !== s1.id && c.type === 'agenda');
  ok(s2.title === 'OAC Meeting #2' && s2.meeting.number === 2 && s2.project === 'Harbor Point' && s2.meeting.series === 'OAC Meeting', 'Next meeting in this series: an agenda for #2');
  ok(s2.meeting.attendees.length === 1 && s2.meeting.attendees[0].name === 'Pat Kim', '…with the same people');
  ok(s2.meeting.actions.length === 2 && s2.meeting.actions.every((a) => a.carried && a.from === 1) && s2.meeting.actions[0].id === s1.meeting.actions[0].id,
    'the open items are carried over (not the closed one), keeping who they are');
  ok((await page.textContent('#ai-fold')).includes('2 from earlier meetings') && !(await page.isVisible('#note-actions')),
    'a bar says what’s there; the table is folded up, out of the way');
  ok(await page.evaluate(() => !!document.querySelector('#blocks .blk-text #ai-wrap') && document.querySelector('#ai-wrap').closest('.blk-text').querySelector('.tb-head-btn').textContent === 'Open items'),
    'under the agenda’s “Open items” heading');
  await page.click('#ai-fold .aif-toggle');
  ok(await page.isVisible('.ai-review') && (await page.textContent('.ai-review')).includes('Review first') && await page.locator('.ai-review .ai-row').count() === 2,
    'tap the bar: it drops down, the items from before first');
  ok((await page.$$eval('.ai-review .ai-num', (x) => x.map((e) => e.textContent))).join() === '1.01,1.02', 'they keep their numbers');
  ok((await page.textContent('.ai-review .ai-row >> nth=0 >> .ai-notes-btn')).includes('Notes') && !(await page.isVisible('.ai-review .ai-note')), 'each item has its notes, folded under it');
  await page.click('.ai-review .ai-row >> nth=0 >> .ai-notes-btn');
  await page.click('.ai-review .ai-row >> nth=1 >> .ai-notes-btn');
  ok((await page.textContent('.ai-review .ai-hist')).includes('Raised'), 'drop them down: where it came from');
  await page.selectOption('.ai-review .ai-row >> nth=0 >> .ai-status', 'hold');
  await page.fill('.ai-review .ai-row >> nth=0 >> .ai-note', 'Waiting on architect');
  await page.fill('.ai-review .ai-row >> nth=0 >> .ai-next', 'Ask the architect for the revised details');
  await page.fill('.ai-review .ai-row >> nth=0 >> .ai-ndue', '12/15/30');
  await page.press('.ai-review .ai-row >> nth=0 >> .ai-ndue', 'Tab');
  await page.fill('.ai-review .ai-row >> nth=0 >> .ai-nowner-in', 'jane doe ; Bob');
  await page.press('.ai-review .ai-row >> nth=0 >> .ai-nowner-in', 'Tab');
  await page.click('.ai-review .ai-row >> nth=1 >> .ai-check');
  await page.click('#note-actions .ai-add');
  await page.keyboard.type('Order rebar');
  s2 = await curWhen((c) => c.meeting.actions.length === 3 && c.meeting.actions[0].note === '•\u00a0Waiting on architect' && c.meeting.actions[1].status === 'closed');
  ok(s2.meeting.actions[0].status === 'hold', 'an item can be put on hold, with an update for this meeting');
  ok((await page.$$eval('.ai-num', (x) => x.map((e) => e.textContent))).join() === '1.01,1.02,2.01', 'new items at #2 are 2.01…');
  ok(s1.meeting.actions[0].status === 'open', '(the earlier minutes stay as they were)');
  if (OUT) await page.screenshot({ path: OUT + '/series.png' });

  // the next one, from ＋ New: picking the series carries the open items too
  await page.click('#new-note');
  await page.click('.menu [data-v="t:meeting"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-project', 'Harbor Point');
  await page.waitForSelector('.series-chips [data-series="OAC Meeting"]');
  await page.click('.series-chips [data-series="OAC Meeting"]');
  ok((await page.inputValue('#info-title')) === 'OAC Meeting #3' && (await page.inputValue('#info-number')) === '3', '＋ New in a series: the next number');
  ok((await page.textContent('.ser-hint')).includes('3 open action items will be carried over (1 from next actions'), 'it says what will be carried over (the note as a follow-up)');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.info-dlg', { state: 'detached' });
  let s3 = await curWhen((c) => c.title === 'OAC Meeting #3');
  await page.click('#ai-fold .aif-toggle');
  ok(s3.meeting.actions.filter((a) => !a.parent).map((a) => a.text).join() === 'Submit shop drawings,Order rebar' && s3.meeting.actions[1].from === 2,
    'open and on-hold items carry on; closed ones stop');
  const fu = s3.meeting.actions.find((a) => a.parent);
  ok(fu && fu.text === 'Ask the architect for the revised details' && fu.parent === s3.meeting.actions[0].id && fu.pnum === '1.01' && fu.sub === 1 && fu.status === 'open' && fu.due === '2030-12-15' && fu.owner === 'jane doe, Bob' &&
    fu.created === (await page.evaluate((id) => { const n = window.__notesmith.notes.find((x) => x.id === id), w = n.meeting.when || n.created, d = new Date(w); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, s2.id)),
    'an item’s next action becomes its next action item at the next meeting, with its own responsible party and target, created on the day of the meeting it was set at (the notes stay the record)');
  ok((await page.$$eval('.ai-review .ai-num', (x) => x.map((e) => e.textContent))).join() === '1.01,1.01.01,2.01', '…numbered 1.01.01, under its item');
  ok(await page.locator('.ai-review .ai-row.sub').count() === 1, '(shown under it)');
  ok((await page.textContent('.ai-review .ai-row >> nth=0 >> .ai-peek')).includes('Waiting on architect'), 'folded, the last note shows');
  await page.click('.ai-review .ai-row >> nth=0 >> .ai-notes-btn');
  ok((await page.textContent('.ai-review .ai-row >> nth=0 >> .ai-hist')).includes('#2') && (await page.textContent('.ai-review .ai-row >> nth=0 >> .ai-hist')).includes('On hold: •\u00a0Waiting on architect'),
    'the history of each item, meeting by meeting');

  // take one off, and it isn't offered again; reopen one in the minutes before, and it is
  await page.click('.ai-review .ai-row >> nth=2 >> .ai-del');
  s3 = await curWhen((c) => c.meeting.actions.length === 2);
  ok(!(await page.isVisible('.ai-bring')), 'an item taken off the meeting isn’t offered back');
  await page.click('#note-list .note-item:has-text("OAC Meeting #2")');
  await curWhen((c) => c.title === 'OAC Meeting #2');
  await page.click('.ai-review .ai-row >> nth=1 >> .ai-check');
  await curWhen((c) => c.meeting.actions[1].status === 'open');
  await page.click('#note-list .note-item:has-text("OAC Meeting #3")');
  await curWhen((c) => c.title === 'OAC Meeting #3');
  ok((await page.textContent('.ai-bring')).includes('Bring in 1 open item'), 'items reopened in the meeting before can be brought in');
  await page.click('.ai-bring');
  s3 = await curWhen((c) => c.meeting.actions.length === 3);
  ok(s3.meeting.actions[2].text === 'Confirm crane date', 'brought in');

  // attendance in the minutes
  await page.click('#note-meeting [data-att="0"]');
  s3 = await curWhen((c) => c.meeting.attendees[0].at === 'present');
  await page.click('#note-meeting [data-att="0"]');
  s3 = await curWhen((c) => c.meeting.attendees[0].at === 'absent');
  ok(!(await page.isVisible('.info-dlg')), 'tap a name in the minutes: present, absent… (without opening the details)');

  // a target: a date, or words
  await page.click('.ai-review .ai-row >> nth=0 >> .ai-tpick');
  ok(await page.isVisible('.menu [data-v="w:TBD"]') && await page.isVisible('.menu [data-v="date"]'), 'the target offers a date, TBD, prior to the next meeting…');
  await page.click('.menu [data-v="w:TBD"]');
  s3 = await curWhen((c) => c.meeting.actions[0].due === 'TBD');
  ok((await page.inputValue('.ai-review .ai-row >> nth=0 >> .ai-due')) === 'TBD', 'TBD');
  await page.fill('.ai-review .ai-row >> nth=0 >> .ai-due', 'Prior to 12/8 call');
  await page.press('.ai-review .ai-row >> nth=0 >> .ai-due', 'Tab');
  s3 = await curWhen((c) => c.meeting.actions[0].due === 'Prior to 12/8 call');
  ok(true, 'or written: “Prior to 12/8 call”');

  // the side pane: add to the action items as the meeting goes, and start the next meeting from it
  await page.click('#ai-fold .aif-side');
  await page.waitForSelector('#ai-side:not([hidden]) #note-actions');
  ok((await page.textContent('#ai-fold')).includes('in the side pane'), 'the action items open in a side pane');
  await page.click('#ai-side .ai-add');
  await page.keyboard.type('Send updated logistics plan');
  s3 = await curWhen((c) => c.meeting.actions.some((a) => a.text === 'Send updated logistics plan'));
  ok(true, 'new action items are added there');
  await page.click('#ai-side .ais-next');
  const s4 = await curWhen((c) => c.title === 'OAC Meeting #4');
  ok(s4.meeting.actions.length === 4 && s4.meeting.actions.every((a) => a.carried) && s4.meeting.actions.some((a) => a.text === 'Send updated logistics plan'),
    'Next meeting in this series, from the side pane: its items carried over');
  ok(await page.isVisible('#ai-side #note-actions .ai-review'), 'the side pane stays open on the new meeting');
  await page.click('#ai-side .ais-close');
  ok(!(await page.isVisible('#ai-side')) && await page.isVisible('#ai-fold'), 'Done: back on the page');
  await page.click('#note-list .note-item:has-text("OAC Meeting #3")');
  s3 = await curWhen((c) => c.title === 'OAC Meeting #3');

  // the series log
  await page.click('#note-actions .ai-log');
  await page.waitForSelector('.series-dlg');
  ok(await page.locator('.sl-meetings li').count() === 4 && (await page.textContent('.series-dlg')).includes('Open action items (5)'), 'the series log: its meetings and open items');
  await page.click('.sl-meetings li >> nth=0 >> button');
  await curWhen((c) => c.title === 'OAC Meeting #1');
  ok(true, 'and opens any of them');
  await page.click('#note-list .note-item:has-text("OAC Meeting #3")');
  await curWhen((c) => c.title === 'OAC Meeting #3');

  // exported and copied
  const dlSer = page.waitForEvent('download');
  await page.click('#note-menu');
  await page.click('.menu [data-v="html"]');
  const exSer = fs.readFileSync(await (await dlSer).path(), 'utf8');
  const today_ = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; });
  ok((await dlSer).suggestedFilename() === `${today_} - Harbor Point - OAC Meeting #3.html`, 'exports are named by date, project and title: ' + (await dlSer).suggestedFilename());
  ok(await page.evaluate((id) => { const n = window.__notesmith.notes.find((x) => x.id === id), t = n.title, p = n.project;
    n.title = 'Harbor Point - Weekly Team Check-In'; const a = window.__notesmith.exportName(id); n.title = t; return a.endsWith(' - Harbor Point - Weekly Team Check-In') && !a.includes('Point - Harbor'); }, s3.id),
    'a title that starts with the project doesn’t say it twice');
  ok(exSer.includes('Open items from earlier meetings') && exSer.includes('1.01') && exSer.includes('Waiting on architect') && exSer.includes('Absent') && exSer.includes('OAC Meeting #3'),
    'the export has the series, attendance, and the items carried over with their history');
  const txt = await page.evaluate((id) => window.__notesmith.text ? window.__notesmith.text(id) : '', s3.id);
  if (txt) ok(txt.includes('Open items from earlier meetings:') && txt.includes('1.01. Submit shop drawings'), 'and the copy as text');
  ok(exSer.includes('1.01.01') && exSer.indexOf('>Ask the architect for the revised details<') > exSer.indexOf('Submit shop drawings') && exSer.indexOf('>Ask the architect for the revised details<') < exSer.indexOf('Confirm crane date'),
    'the export has the follow-up under its item');
  if (txt) ok(txt.includes('1.01. Submit shop drawings') && txt.includes('\n   1.01.01. Ask the architect for the revised details'), 'and the text, indented under it');

  // put the items in the order you want: drag one by its number (its number stays)
  const nums = () => page.$$eval('.ai-review .ai-num', (x) => x.map((e) => e.textContent).join());
  const dragTo = async (from, to, below = false) => {
    await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.style.display = 'none'; });   // (a toast over the rows)
    const a = await page.locator(from).boundingBox(), b = await page.locator(to).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + a.width / 2, a.y + (b.y + (below ? b.height - 3 : 3) - a.y) * i / 6 + (i === 6 ? 0 : 0));
    await page.mouse.up();
    await page.evaluate(() => { document.getElementById('toast').style.display = ''; });
  };
  while (await page.locator('#note-actions .ai-notes-btn[aria-expanded="true"]').count()) await page.locator('#note-actions .ai-notes-btn[aria-expanded="true"]').first().click();
  await page.locator('.ai-review').evaluate((x) => x.scrollIntoView({ block: 'center' }));
  ok((await nums()) === '1.01,1.01.01,1.02', '(before: 1.01, its follow-up, 1.02)');
  await dragTo('.ai-review .ai-row >> nth=2 >> .ai-num', '.ai-review .ai-row >> nth=0');
  s3 = await curWhen((c) => c.meeting.actions[0].text === 'Confirm crane date');
  ok((await nums()) === '1.02,1.01,1.01.01' && s3.meeting.actions.map((a) => a.text).slice(0, 3).join() === 'Confirm crane date,Submit shop drawings,Ask the architect for the revised details',
    'drag an item by its number: it moves (with its follow-ups), keeping its number');
  await dragTo('.ai-review .ai-row >> nth=2 >> .ai-num', '.ai-review .ai-row >> nth=0');
  await page.waitForTimeout(150);
  ok((await nums()) === '1.02,1.01,1.01.01', 'a follow-up stays under its item');
  await page.focus('.ai-review .ai-row >> nth=0 >> .ai-text');
  await page.keyboard.press('Alt+ArrowDown');
  s3 = await curWhen((c) => c.meeting.actions[0].text === 'Submit shop drawings');
  ok((await nums()) === '1.01,1.01.01,1.02' && await page.evaluate(() => document.activeElement.closest('.ai-row').textContent.includes('1.02')), 'Alt+↓ / Alt+↑ move one too');
  await page.keyboard.press('Control+z');
  s3 = await curWhen((c) => c.meeting.actions[0].text === 'Confirm crane date');
  ok(true, 'and Ctrl+Z puts it back');
  await page.keyboard.press('Control+y');
  s3 = await curWhen((c) => c.meeting.actions[0].text === 'Submit shop drawings');

  // a note, as the item's next action item now
  const n31 = '#note-actions .ai-row:has(.ai-num:text-is("3.01"))';
  await page.click(n31 + ' .ai-notes-btn');
  ok((await page.textContent(n31 + ' .ai-spin-row')).includes('Becomes action item 3.01.01') && !(await page.isVisible(n31 + ' .ai-spin')),
    'the notes have a Next action, that becomes action item 3.01.01');
  // the notes are bullets: Enter for the next, Tab for a sub-bullet, Shift+Tab (or Enter on an empty one) back out
  await page.click(n31 + ' .ai-note');
  ok((await page.inputValue(n31 + ' .ai-note')) === '•\u00a0', 'the notes start with a bullet');
  await page.keyboard.type('Owner reviewing');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Comments due Friday');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Crane path');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Revised gate');
  const B = '\u00a0', I = B.repeat(4);
  let nv = await page.inputValue(n31 + ' .ai-note');
  ok(nv === `•${B}Owner reviewing\n${I}–${B}Comments due Friday\n${I}–${B}Crane path\n•${B}Revised gate`, 'Enter: the next bullet · Tab: a sub-bullet · Shift+Tab / Enter on an empty one: back out — ' + JSON.stringify(nv));
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- Gate 2');
  nv = await page.inputValue(n31 + ' .ai-note');
  ok(nv.endsWith(`\n•${B}Gate 2`), '“- ” starts a bullet again — ' + JSON.stringify(nv.slice(-20)));
  s3 = await curWhen((c) => c.meeting.actions.find((a) => a.text === 'Send updated logistics plan').note.includes('Gate 2'));
  ok(true, 'and it’s kept');
  await page.fill(n31 + ' .ai-note', '');
  await page.click(n31 + ' .ai-note');
  await page.click(n31 + ' .ai-notes-btn');
  await page.click(n31 + ' .ai-notes-btn');
  ok((await page.inputValue(n31 + ' .ai-note')) === '', 'a lone bullet left empty goes');
  await page.fill(n31 + ' .ai-note', 'Owner reviewing the plan');
  // what was provided: files dropped on the item's notes are attached to it
  await page.locator(n31 + ' .ai-notes').evaluate((t) => {
    const r = t.getBoundingClientRect();
    const dt = new DataTransfer();
    dt.items.add(new File(['%PDF-1.4 transmittal'], 'Logistics plan transmittal.pdf', { type: 'application/pdf' }));
    const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 40, clientY: r.top + 20 };
    t.dispatchEvent(new DragEvent('dragenter', at));
    t.dispatchEvent(new DragEvent('dragover', at));
    t.dispatchEvent(new DragEvent('drop', at));
  });
  s3 = await curWhen((c) => c.meeting.actions.find((a) => a.text === 'Send updated logistics plan').files.length === 1);
  await page.waitForSelector(n31 + ' .ai-file');
  ok((await page.textContent(n31 + ' .ai-files')).includes('Logistics plan transmittal.pdf') && (await page.textContent(n31 + ' .ai-notes-btn')).includes('📎') &&
    await page.locator('.blk-file').count() === 0, 'files dropped on an item’s notes: attached to it (not put on the page)');
  const exAtt = await page.evaluate(async () => { const N = window.__notesmith; return N.current.meeting.actions.find((a) => a.text === 'Send updated logistics plan').files[0].name; });
  ok(exAtt === 'Logistics plan transmittal.pdf', '(kept with the item)');
  const dlAtt = page.waitForEvent('download');
  await page.click('#note-menu');
  await page.click('.menu [data-v="html"]');
  const exA = fs.readFileSync(await (await dlAtt).path(), 'utf8');
  ok(exA.includes('<span class="fn">Logistics plan transmittal.pdf</span>') && exA.includes('@page{size:letter landscape'), 'in the export (landscape), with the item’s notes');
  await page.click(n31 + ' .ai-fdel');
  await curWhen((c) => c.meeting.actions.find((a) => a.text === 'Send updated logistics plan').files.length === 0);
  await page.click('#toast button');
  await curWhen((c) => c.meeting.actions.find((a) => a.text === 'Send updated logistics plan').files.length === 1);
  ok(true, '× takes it off, with Undo');
  await page.fill(n31 + ' .ai-next', 'Get sign-off from the owner');
  await page.click(n31 + ' .ai-ntpick');
  await page.click('.menu [data-v="w:ASAP"]');
  ok((await page.inputValue(n31 + ' .ai-ndue')) === 'ASAP' && (await page.textContent(n31 + ' .ai-nmeta')).includes('Created'), 'the next action has its own created day and a target (▾ ASAP)');
  await page.click(n31 + ' .ai-npick');
  await page.waitForSelector('.rp-pop');
  const who = await page.getAttribute('.rp-pop [data-name] >> nth=0', 'data-name');
  await page.click('.rp-pop [data-name] >> nth=0');
  await page.click('.rp-pop .rp-done');
  await page.click(n31 + ' .ai-spin');
  s3 = await curWhen((c) => c.meeting.actions.some((a) => a.parent && a.text === 'Get sign-off from the owner'));
  const k31 = s3.meeting.actions.find((a) => a.text === 'Get sign-off from the owner'), p31 = s3.meeting.actions.find((a) => a.text === 'Send updated logistics plan');
  ok(k31.parent === p31.id && k31.pnum === '3.01' && k31.sub === 1 && !k31.carried && p31.nextAct === 'Get sign-off from the owner' && p31.note === '•\u00a0Owner reviewing the plan' && k31.due === 'ASAP' && k31.owner === who && p31.nextOwner === who,
    '“Add it now”: 3.01.01, under 3.01 (the notes and next action stay on 3.01, for the record), with the next action’s own responsible party (▾ picks from the attendees)');
  ok((await page.textContent(n31 + ' .ai-spun')).includes('Now action item 3.01.01') &&
    (await page.$$eval('#note-actions > .ai-row .ai-num, #note-actions .ai-row:not(.ai-review .ai-row) .ai-num', (x) => x.map((e) => e.textContent).join())).includes('3.01,3.01.01'), 'it shows under it');
  await page.click('#note-actions .ai-row:has(.ai-num:text-is("3.01.01")) .ai-text');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Send the owner the plan');
  s3 = await curWhen((c) => c.meeting.actions.some((a) => a.text === 'Send the owner the plan'));
  ok(s3.meeting.actions.find((a) => a.text === 'Send the owner the plan').sub === 2 && await page.locator('#note-actions .ai-num:text-is("3.01.02")').count() === 1, 'Enter in a follow-up: the next one, 3.01.02');
  const s5 = await page.evaluate(async (id) => {
    const N = window.__notesmith, n = N.notes.find((x) => x.id === id);
    return n.meeting.actions.map((a) => a.text);
  }, s3.id);
  ok(s5.filter((t) => t === 'Get sign-off from the owner').length === 1, '(once)');

  // the page stays where it is: dropping a note down, or Ctrl+Z, with long items that wrap
  const longT = 'Coordinate the revised curtain wall embed layout with the structural engineer and the steel erector, then confirm the revised sequence on site with everyone '.repeat(3);
  for (let i = 0; i < 4; i++) { await page.click('#note-actions .ai-add'); await page.keyboard.type(longT.slice(0, 200 + i)); }
  await page.mouse.click(5, 5);
  const lastBtn = page.locator('#note-actions .ai-row').last().locator('.ai-notes-btn');
  await lastBtn.evaluate((x) => x.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(150);
  const y0j = (await lastBtn.boundingBox()).y, bj = await lastBtn.boundingBox();
  await page.mouse.click(bj.x + 8, bj.y + bj.height / 2);
  await page.waitForTimeout(200);
  ok(Math.abs((await lastBtn.boundingBox()).y - y0j) < 2, 'dropping a note down, the page stays where it is');
  const lastT = page.locator('#note-actions .ai-row').last().locator('.ai-text');
  await page.locator('#note-actions .ai-row').last().locator('.ai-check').click();
  await page.waitForTimeout(300);
  const y1j = (await lastT.boundingBox()).y;
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  ok(Math.abs((await page.locator('#note-actions .ai-row').last().locator('.ai-text').boundingBox()).y - y1j) < 2, 'and with Ctrl+Z');

  // attendees, in the order you want
  await page.click('#note-meeting', { position: { x: 4, y: 4 } });
  await page.waitForSelector('.info-dlg');
  await page.fill('.info-dlg input[name="attname"]', 'Lee Park');
  await page.click('.att-add-btn');
  await page.fill('.info-dlg input[name="attname"]', 'Ana Ruiz');
  await page.click('.att-add-btn');
  const attOrder = () => page.$$eval('.att-list li b', (x) => x.map((e) => e.textContent).join());
  ok((await attOrder()) === 'Pat Kim,Lee Park,Ana Ruiz', '(three attendees)');
  await page.click('.att-list [data-attup="2"]');
  ok((await attOrder()) === 'Pat Kim,Ana Ruiz,Lee Park', '▲ moves an attendee up');
  await page.click('.att-list [data-attdown="0"]');
  ok((await attOrder()) === 'Ana Ruiz,Pat Kim,Lee Park', '▼ down');
  await dragTo('.att-list li >> nth=2 >> .att-grip', '.att-list li >> nth=0');
  ok((await attOrder()) === 'Lee Park,Ana Ruiz,Pat Kim', 'or drag one by its grip');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.info-dlg', { state: 'detached' });
  s3 = await curWhen((c) => c.meeting.attendees.length === 3);
  ok(s3.meeting.attendees.map((a) => a.name).join() === 'Lee Park,Ana Ruiz,Pat Kim' && (await page.textContent('#note-meeting')).indexOf('Lee Park') < (await page.textContent('#note-meeting')).indexOf('Pat Kim'),
    'the meeting keeps that order');

  console.log('Clue tracker');
  await page.click('#new-note');
  ok(await page.isVisible('.menu [data-v="t:clue"]'), 'a Clue tracker is in ＋ New, under Games');
  await page.click('.menu [data-v="t:clue"]');
  await page.waitForSelector('.info-dlg');
  ok((await page.inputValue('#info-title')).startsWith('Clue game'), 'it comes with a title');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.clue-dlg');
  await page.click('.cl-count [data-count="4"]');
  await page.fill('.clue-dlg input[name="pname1"]', 'Ann');
  await page.fill('.clue-dlg input[name="pname2"]', 'Bob');
  await page.fill('.clue-dlg input[name="pname3"]', 'Cat');
  for (const [i, h] of [[0, 5], [1, 5], [2, 4], [3, 4]]) await page.fill(`.clue-dlg input[name="phand${i}"]`, String(h));
  await page.click('.dlg button[value="ok"]');
  await page.waitForFunction(() => document.querySelectorAll('#note-clue thead th').length === 6);   // a label, 4 players, Notes
  const sheet = await page.evaluate(() => [document.querySelectorAll('#note-clue tbody tr:not(.cl-cat)').length, document.querySelectorAll('#note-clue thead th').length]);
  ok(sheet[0] === 21 && sheet[1] === 6, 'a sheet of 21 cards by 4 players: ' + sheet.join(' rows, ') + ' header cells');
  const tap = async (card, p, times = 1) => { for (let i = 0; i < times; i++) await page.click(`#note-clue .cl-cell[data-key="${card}"][data-p="${p}"]`); };
  const cellText = (card, p) => page.textContent(`#note-clue .cl-cell[data-key="${card}"][data-p="${p}"] .cl-sym`);   // the mark (a box can also show turns and notes)
  for (const card of ['who:Miss Scarlet', 'who:Mrs. White', 'what:Knife', 'where:Kitchen', 'where:Hall']) await tap(card, 0, 2);
  const myColumn = await page.$$eval('#note-clue .cl-cell[data-p="0"]', (bs) => bs.map((b) => b.textContent));
  ok(myColumn.filter((t) => t === '✓').length === 5 && myColumn.filter((t) => t === '✗').length === 16, 'mark your 5 cards: the other 16 are crossed off for you');
  ok((await cellText('who:Miss Scarlet', 1)) === '✗' && (await cellText('who:Miss Scarlet', 3)) === '✗', 'and nobody else has yours');
  await page.click('#note-clue .cl-log-btn');
  await page.waitForSelector('.clue-dlg');
  await page.click('.clue-dlg .type-chip:has(input[name="by"][value="1"])');
  await page.click('.clue-dlg .type-chip:has(input[name="who"][value="Professor Plum"])');
  await page.click('.clue-dlg .type-chip:has(input[name="what"][value="Rope"])');
  await page.click('.clue-dlg .type-chip:has(input[name="where"][value="Library"])');
  await page.click('.dlg button[value="ok"]');
  ok(await page.isVisible('.clue-dlg [data-err="shown"]'), 'it asks who showed a card (nobody is never assumed)');
  await page.click('.clue-dlg .cl-arow[data-p="3"] [data-ans="v"]');
  ok((await page.getAttribute('.clue-dlg .cl-arow[data-p="2"] [data-ans="x"]', 'aria-pressed')) === 'true' && await page.isVisible('.clue-dlg .cl-arow[data-p="0"].skip'),
    'asked in turn: Cat showed, so Bob, asked before, couldn’t, and you weren’t asked');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.clue-dlg', { state: 'detached' });
  ok((await cellText('who:Professor Plum', 2)) === '✗' && (await cellText('what:Rope', 2)) === '✗' && (await cellText('where:Library', 2)) === '✗',
    'a suggestion: whoever passed has none of the three');
  await tap('who:Professor Plum', 3);
  await tap('what:Rope', 3);
  ok((await cellText('where:Library', 3)) === '✓', 'Cat showed a card, but has neither Plum nor the Rope: so Cat has the Library');
  for (const [card, p] of [['what:Candlestick', 1], ['what:Lead Pipe', 2], ['what:Revolver', 1], ['what:Wrench', 2]]) await tap(card, p, 2);
  ok((await page.textContent('#note-clue .cl-ans >> nth=1')).includes('Rope') && (await page.textContent('#note-clue tr.cl-sol th')).includes('Rope'),
    'every other weapon is in someone’s hand: it was the Rope');
  await page.waitForFunction(() => { const m = document.querySelector('.note-item.current .ni-meta'); return m && m.textContent.includes('1 of 3 found'); });
  ok(true, 'the card says how far the case has got');
  await page.click('#undo');
  ok((await page.textContent('#note-clue .cl-ans >> nth=1')).includes('2 left'), 'undo takes back a mark');
  // the suggestions log
  const t1 = '#note-clue .cl-entry >> nth=0';
  ok((await page.textContent(t1 + ' >> .cl-turn')) === 'T1' && (await page.textContent(t1 + ' >> .cl-a')).includes('Bob ✗') && (await page.textContent(t1 + ' >> .cl-a')).includes('Cat ✓') &&
    (await page.textContent(t1 + ' >> .cl-res')).includes('Cat showed the Library (worked out)'), 'the log: T1, who passed and who showed, and what it tells you now');
  const checked = (sel) => page.$eval(sel, (i) => i.checked);
  await page.click('#note-clue .cl-log-btn2');
  await page.waitForSelector('.clue-dlg');
  ok(await checked('.clue-dlg input[name="by"][value="2"]'), 'the next one: who made it starts on the next player (Bob)');
  await page.click('.clue-dlg .type-chip:has(input[name="who"][value="Mrs. Peacock"])');
  await page.click('.clue-dlg .type-chip:has(input[name="what"][value="Wrench"])');
  await page.click('.clue-dlg .type-chip:has(input[name="where"][value="Ballroom"])');
  await page.click('.clue-dlg .cl-arow[data-p="1"] [data-ans="v"]');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.clue-dlg', { state: 'detached' });
  const t2 = '#note-clue .cl-entry >> nth=1';
  ok((await page.textContent(t2 + ' >> .cl-a')).includes('Cat ✗') && (await page.textContent(t2 + ' >> .cl-a')).includes('Me ✗') &&
    (await page.textContent(t2 + ' >> .cl-res')).includes('Ann has Mrs. Peacock, the Wrench or the Ballroom'), 'T2: Cat and you passed, Ann has one of the three');
  ok((await page.textContent('#toast')).includes('T2 logged: Ann has'), 'logging it says what it tells you');
  ok((await page.textContent('#note-clue [data-logview="open"]')).includes('1'), 'one unresolved');
  const tagsOf = (card, p) => page.textContent(`#note-clue .cl-cell[data-key="${card}"][data-p="${p}"] .cl-tags`).catch(() => '');
  ok((await tagsOf('where:Library', 3)) === 'T1' && await page.locator('#note-clue .cl-cell[data-key="where:Library"][data-p="3"] .cl-tags i.got').count() === 1 &&
    (await tagsOf('what:Wrench', 1)) === 'T2' && await page.locator('#note-clue .cl-tags i.open').count() === 3,
    'on the grid: T2 in each of Ann’s three boxes (she showed one of them), and T1, green, where Cat’s card was worked out');
  await page.click('#note-clue [data-logview="players"]');
  const byPlayer = (p) => page.textContent(`#note-clue .cl-pblock[data-p="${p}"]`);
  ok((await byPlayer(1)).includes('showed Bob Mrs. Peacock, the Wrench or the Ballroom') && (await byPlayer(3)).includes('showed Ann the Library (worked out)') &&
    (await byPlayer(2)).includes('Couldn’t show a card on T1'), 'By player: what each one showed, to whom, and when they couldn’t');
  await page.click('#note-clue [data-logview="all"]');
  await page.click('#note-clue [data-logview="open"]');
  ok(await page.locator('#note-clue .cl-entry').count() === 1 && (await page.textContent('#note-clue .cl-entry .cl-turn')) === 'T2', 'Unresolved lists only T2');
  await page.click('#note-clue .cl-entry [data-edit]');
  await page.waitForSelector('.clue-dlg');
  ok(await checked('.clue-dlg input[name="by"][value="2"]') && await checked('.clue-dlg input[name="what"][value="Wrench"]') &&
    (await page.getAttribute('.clue-dlg .cl-arow[data-p="1"] [data-ans="v"]', 'aria-pressed')) === 'true', '✎ opens it, filled in');
  await page.click('.clue-dlg .cl-nobody');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.clue-dlg', { state: 'detached' });
  ok((await page.textContent('#note-clue .cl-log')).includes('Nothing unresolved'), 'changed to nobody could show: nothing unresolved');
  await page.click('#note-clue [data-logview="all"]');
  n = await noteWhen((x) => x.clue.log.length === 2 && x.clue.log[1].shown === null);
  ok(n.clue.log[1].shown === null && n.clue.log[1].what === 'Wrench' && (await page.textContent(t2 + ' >> .cl-res')).includes('Nobody but Bob has any of them'), 'the edit is saved in place');
  ok((await cellText('what:Wrench', 1)) === '✗', 'and Ann is crossed off the Wrench');
  await page.click(t1 + ' >> .cl-ent-main');
  ok(await page.locator('#note-clue tr.cl-focus').count() === 3 && await page.locator('#note-clue td.cl-fshow').count() === 3 &&
    (await page.textContent('#note-clue .cl-focusbar')).includes('T1'), 'tap T1: its three cards light up on the grid, Cat (who showed) outlined');
  await page.click('#note-clue .cl-focusbar [data-fstep="1"]');
  ok((await page.textContent('#note-clue .cl-focusbar')).includes('T2') && await page.locator('#note-clue tr.cl-focus th:has-text("Ballroom")').count() === 1 &&
    await page.locator('#note-clue td.cl-fshow').count() === 0, '› steps to T2');
  await page.click('#note-clue .cl-focusbar [data-unfocus]');
  ok(!(await page.locator('#note-clue tr.cl-focus').count()) && !(await page.isVisible('#note-clue .cl-focusbar')), '× takes it off the grid');
  await page.click(t2 + ' >> [data-unlog]');
  ok((await noteWhen((x) => x.clue.log.length === 1)).clue.log.length === 1, '× deletes a suggestion');
  await page.click('#toast button');
  ok((await noteWhen((x) => x.clue.log.length === 2)).clue.log.length === 2, 'and Undo brings it back');
  await page.click('#note-clue .cl-setup');
  await page.waitForSelector('.clue-dlg');
  await page.click('.clue-dlg [data-set="modern"]');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.clue-dlg', { state: 'detached' });
  ok(await page.isVisible('#note-clue .cl-cell[data-key="who:Dr. Orchid"][data-p="0"]') && (await note()).clue.log.length === 2,
    'other editions (Dr. Orchid, the Dagger); suggestions that still fit are kept');
  await page.click('#note-clue [data-mode="notes"]');
  ok(await page.locator('#note-clue .cl-nbox').count() === 21 * 4 && await page.locator('#note-clue .cl-rownote').count() === 21,
    'Notes: every box has notes, and so does each card');
  await page.click('#note-clue .cl-nbox[data-key="who:Miss Scarlet"][data-p="0"]');
  await page.waitForSelector('#clue-side:not([hidden])');
  ok((await page.textContent('#clue-side .cs-name')) === 'Miss Scarlet' && (await page.textContent('#clue-side .cs-sub')).startsWith('Me: has it') &&
    await page.locator('#note-clue .cl-sel').count() === 1, 'tap a box: its notes open on the side, and the box is outlined');
  ok(await page.evaluate(() => { const s = document.querySelector('#clue-side'), i = s.querySelector('.cs-input');
    return s.classList.contains('write') && document.activeElement === i && i.getAttribute('inputmode') === 'none' && i.getBoundingClientRect().height >= 130; }),
    'writing by hand: a ruled pad at the bottom, ready to write in, no keyboard');
  const ref = await page.textContent('#clue-side .cs-ref');
  ok(ref.includes('T2') && ref.includes('Mrs. Peacock · Wrench · Ballroom') && ref.includes('Nobody but Bob has any of them'), 'the last suggestion is there for reference');
  await page.waitForTimeout(700);
  const scribbleSide = (t) => page.evaluate((t) => {
    const i = document.querySelector('#clue-side .cs-input');
    i.focus();
    i.setSelectionRange(i.value.length, i.value.length);
    document.execCommand('insertText', false, t);
    return i.value;
  }, t);
  await scribbleSide('Ann asked');
  ok((await scribbleSide('\ntwice')) === 'Ann asked twice', 'handwriting turns into text at the cursor, on the same line');
  await page.click('#keybar [data-key="space"]');
  ok((await page.inputValue('#clue-side .cs-input')) === 'Ann asked twice ', 'the space bar works in the pad too');
  await page.click('#clue-side .cs-clear');
  ok((await page.inputValue('#clue-side .cs-input')) === '' && !(await page.isVisible('#clue-side .cs-clear')), 'Clear empties the pad');
  await page.waitForFunction(() => document.querySelector('#clue-side').classList.contains('dock'));
  const sideBox = await page.locator('#clue-side').boundingBox(), pageBox = await page.locator('#note-scroll').boundingBox();
  ok(sideBox.width >= 280 && pageBox.x + pageBox.width <= sideBox.x + 1 && pageBox.width >= 640 && !(await page.isVisible('#list-pane')),
    'on iPad it sits beside the page; the notes list steps aside to leave the page its room');
  const longThought = 'Dealt to me. Ann asked about her twice, so Ann may think she is in the envelope.';
  await page.fill('#clue-side .cs-input', longThought);
  await page.click('#clue-side .cs-add-btn');
  await page.fill('#clue-side .cs-input', 'T4: Bob looked at Ann when she asked');
  await page.press('#clue-side .cs-input', 'Enter');
  ok(await page.locator('#clue-side .cs-item').count() === 2 && (await page.inputValue('#clue-side .cs-input')) === '', 'Add, and keep adding: two thoughts, and the field is ready for the next');
  n = await noteWhen((x) => (((x.clue.notes['who:Miss Scarlet'] || {})[0]) || []).length === 2);
  const sc0 = n.clue.notes['who:Miss Scarlet'][0];
  ok(sc0[0].text === longThought && sc0[1].text.startsWith('T4: Bob') && sc0[0].at && sc0[1].turn === 2 && (await page.textContent('#clue-side .cs-item >> nth=1')).includes('after T2'),
    'saved in order, long ones whole, with when (after T2)');
  const sbox = await page.textContent('#note-clue .cl-nbox[data-key="who:Miss Scarlet"][data-p="0"]');
  ok(sbox.includes('T4: Bob looked') && sbox.includes('2'), 'the box shows its latest thought, and how many');
  await page.click('#clue-side .cs-item >> nth=0 >> [data-tedit]');
  await page.fill('#clue-side .cs-edit', 'Dealt to me');
  await page.press('#clue-side .cs-edit', 'Enter');
  n = await noteWhen((x) => x.clue.notes['who:Miss Scarlet'][0][0].text === 'Dealt to me');
  ok(n.clue.notes['who:Miss Scarlet'][0][0].text === 'Dealt to me' && n.clue.notes['who:Miss Scarlet'][0].length === 2, '✎ changes a thought');
  await page.click('#clue-side .cs-item >> nth=1 >> [data-tdel]');
  ok(await page.locator('#clue-side .cs-item').count() === 1, '× deletes one');
  await page.click('#toast button');
  ok(await page.locator('#clue-side .cs-item').count() === 2, 'and Undo brings it back');
  await page.click('#note-clue .cl-nbox[data-key="who:Mr. Green"][data-p="2"]');
  ok((await page.textContent('#clue-side .cs-name')) === 'Mr. Green' && (await page.textContent('#clue-side .cs-sub')).startsWith('Bob') &&
    await page.locator('#clue-side .cs-item').count() === 0, 'tap another box: the side follows it');
  await page.click('#clue-side [data-mark="v"]');
  n = await noteWhen((x) => (x.clue.marks['who:Mr. Green'] || {})[2] === 'v');
  ok(n.clue.marks['who:Mr. Green'][2] === 'v' && (await page.getAttribute('#clue-side [data-mark="v"]', 'aria-pressed')) === 'true', 'and marks the box from there');
  ok((await page.textContent('#clue-side .cs-ref .hit')) === 'Bob', 'the last suggestion underlines this box’s player (Bob asked it)');
  await page.click('#clue-side .cs-ref');
  ok(await page.locator('#note-clue tr.cl-focus').count() === 3, 'tap it to see it on the grid');
  await page.click('#note-clue .cl-focusbar [data-unfocus]');
  await page.click('#kbd-key');
  ok(!(await page.evaluate(() => document.querySelector('#clue-side').classList.contains('write'))) && (await page.getAttribute('#clue-side .cs-input', 'inputmode')) === 'text',
    'with ⌨ on: a field to type in instead');
  await page.click('#kbd-key');
  ok(await page.evaluate(() => document.querySelector('#clue-side').classList.contains('write')), 'and back to the pad with ⌨ off');
  await page.click('#note-clue .cl-rownote[data-key="where:Ballroom"]');
  ok((await page.textContent('#clue-side .cs-name')) === 'Ballroom' && !(await page.isVisible('#clue-side .cs-marks')) && (await page.textContent('#clue-side .cs-ref .hit')) === 'Ballroom',
    'a card’s Notes open on the side too (the last suggestion asked about it)');
  await page.fill('#clue-side .cs-input', 'Ann keeps asking');
  await page.click('#clue-side .cs-close');
  ok(!(await page.isVisible('#clue-side')) && await page.isVisible('#list-pane'), 'Done puts it away, and the notes list comes back');
  n = await noteWhen((x) => (x.clue.rowNotes['where:Ballroom'] || []).length === 1);
  ok((n.clue.rowNotes['where:Ballroom'] || [])[0] && n.clue.rowNotes['where:Ballroom'][0].text === 'Ann keeps asking', 'keeping what was written but not yet added');
  await page.click('#note-clue [data-mode="marks"]');
  const scarlet = await page.textContent('#note-clue .cl-cell[data-key="who:Miss Scarlet"][data-p="0"]');
  ok(scarlet.includes('✓') && scarlet.includes('T4: Bob') && (await page.textContent('#note-clue .cl-rownote[data-key="where:Ballroom"]')).includes('Ann keeps asking'),
    'back in Marks, a box shows its mark and its latest thought');
  await page.fill('#search', 'keeps asking');
  ok(await page.locator('.note-item').count() === 1, 'search finds the notes');
  await page.fill('#search', '');
  await page.click('#undo');
  ok(!(await note()).clue.rowNotes['where:Ballroom'], 'undo takes back a note');
  // you were asked, and showed a card: which one, and who has seen it
  const logAsk = async () => {
    await page.click('#note-clue .cl-log-btn2');
    await page.waitForSelector('.clue-dlg');
    await page.click('.clue-dlg .type-chip:has(input[name="by"][value="3"])');
    await page.click('.clue-dlg .type-chip:has(input[name="who"][value="Miss Scarlet"])');
    await page.click('.clue-dlg .type-chip:has(input[name="what"][value="Candlestick"])');
    await page.click('.clue-dlg .type-chip:has(input[name="where"][value="Kitchen"])');
    await page.click('.clue-dlg .cl-arow[data-p="0"] [data-ans="v"]');
  };
  await logAsk();
  ok((await page.textContent('.clue-dlg .cl-seen-lbl')) === 'Which card did you show Cat?' && await page.isDisabled('.clue-dlg .cl-seen input[value="Candlestick"]'),
    'you showed a card: which one? (only yours can be picked)');
  await page.click('.clue-dlg .cl-seen .type-chip:has(input[value="Kitchen"])');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.clue-dlg', { state: 'detached' });
  ok((await page.textContent('#note-clue .cl-entry >> nth=2 >> .cl-res')).includes('You showed Cat the Kitchen') && (await tagsOf('where:Kitchen', 0)) === 'C',
    'logged: you showed Cat the Kitchen, and your Kitchen box says Cat has seen it');
  await logAsk();
  ok((await page.textContent('.clue-dlg .cl-seen')).includes('Kitchen · Cat has seen it'), 'next time Cat asks, it says which of yours Cat has seen');
  await page.click('.dlg button[value="cancel"]');
  await page.waitForSelector('.clue-dlg', { state: 'detached' });
  await page.click('#note-clue [data-logview="players"]');
  ok((await byPlayer(0)).includes('showed Cat the Kitchen') && (await page.textContent('#note-clue .cl-pblock[data-p="0"] .cl-yours')).includes('Kitchen Cat'),
    'By player: what you showed, and who has seen each of your cards');
  await page.click('#note-clue [data-logview="all"]');
  await page.click('#note-clue .cl-new');
  await page.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.clue && Object.keys(window.__notesmith.current.clue.marks).length === 0);
  n = await note();
  ok(n.type === 'clue' && n.clue.players[1].name === 'Ann' && n.clue.log.length === 0 && !Object.keys(n.clue.notes).length, 'New game: a fresh sheet, same players and cards');
  if (OUT) await page.screenshot({ path: OUT + '/clue.png' });

  console.log('Sections');
  await newDoc(page, 'site', 'Level 3 walk');
  const heads = () => page.$$eval('#blocks .tb-head-btn', (bs) => bs.map((b) => b.textContent));
  ok((await heads()).join() === 'Weather,On site,Work in place,Issues,Safety,Follow-up' &&
    (await page.getAttribute('#blocks .blk-text >> nth=1 >> .tb-ta', 'placeholder')) === 'Trades and head counts',
    'a site visit starts with its sections, each with a hint, to write under');
  const secTa = (i) => `#blocks .blk-text.has-head >> nth=${i} >> .tb-ta`;
  await page.click(secTa(0));
  await page.keyboard.type('Sunny, 72°');
  await page.click(secTa(3));
  await page.keyboard.type('Water at the stair 2 slab edge');
  n = await noteWhen((x) => x.blocks[3] && x.blocks[3].text === '•\u00a0Water at the stair 2 slab edge');
  ok(n.blocks[0].head === 'Weather' && n.blocks[0].text === '•\u00a0Sunny, 72°' && n.blocks[3].text === '•\u00a0Water at the stair 2 slab edge', 'what’s written goes in its section, as bullets');
  const onLines = () => page.evaluate(() => {
    const lt = parseFloat(getComputedStyle(document.querySelector('#blocks')).getPropertyValue('--lt'));
    return [...document.querySelectorAll('.blk')].every((b) => Math.abs(b.getBoundingClientRect().height / lt - Math.round(b.getBoundingClientRect().height / lt)) < 0.05);
  });
  ok(await onLines(), 'headings sit on the page’s lines');
  await page.click('#blocks .tb-head-btn:has-text("Issues")');
  await page.click('.menu [data-v="rename"]');
  await page.fill('.info-dlg input[name="name"]', 'Deficiencies');
  await page.press('.info-dlg input[name="name"]', 'Enter');
  await page.waitForSelector('.info-dlg', { state: 'detached' });
  await page.click('#blocks .tb-head-btn:has-text("Deficiencies")');
  await page.click('.menu [data-v="up"]');
  ok((await heads()).join() === 'Weather,On site,Deficiencies,Work in place,Safety,Follow-up' && (await note()).blocks[2].text === '•\u00a0Water at the stair 2 slab edge',
    'tap a heading: rename it, move it up (its writing goes with it)');
  await page.click('#blocks .tb-head-btn:has-text("Safety")');
  await page.click('.menu [data-v="add"]');
  await page.fill('.info-dlg input[name="name"]', 'Deliveries');
  await page.click('.info-dlg button[value="ok"]');
  await page.waitForSelector('#blocks .tb-head-btn:has-text("Deliveries")');
  ok((await heads()).join() === 'Weather,On site,Deficiencies,Work in place,Safety,Deliveries,Follow-up', 'add a section below');
  await page.click('#blocks .tb-head-btn:has-text("Deliveries")');
  await page.click('.menu [data-v="delete"]');
  ok(!(await heads()).includes('Deliveries'), 'delete a section');
  await page.click('#toast button');
  ok((await heads()).includes('Deliveries'), 'and Undo brings it back');
  // photos in a section, numbered
  await page.click(secTa(2));
  await page.evaluate(() => { const ta = document.querySelectorAll('#blocks .blk-text.has-head .tb-ta')[2]; ta.setSelectionRange(ta.value.length, ta.value.length); });
  const ch2 = page.waitForEvent('filechooser');
  await page.click('#add-photo');
  await (await ch2).setFiles(path.join(__dirname, '..', 'icons', 'icon-512.png'));
  await page.waitForSelector('.dlg textarea');
  await page.fill('.dlg textarea', 'Ponding at stair 2');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.blk-photo .ph-num');
  n = await noteWhen((x) => x.blocks.some((b) => b.type === 'photo'));
  const pi = n.blocks.findIndex((b) => b.type === 'photo');
  ok(n.blocks[pi - 1].head === 'Deficiencies' && (await page.textContent('.blk-photo .ph-num')) === 'Photo 1' && await onLines(),
    'a photo goes in the section being written in, numbered Photo 1, and the page stays on its lines');
  const dl4 = page.waitForEvent('download');
  await page.click('#note-menu');
  await page.click('.menu [data-v="html"]');
  const ex4 = fs.readFileSync(await (await dl4).path(), 'utf8');
  ok(ex4.includes('<h2 class="sec">Weather</h2>') && ex4.includes('<h2 class="sec">Deficiencies</h2>') && !ex4.includes('<h2 class="sec">Safety</h2>') &&
    ex4.includes('<b>Photo 1</b> — Ponding at stair 2') && ex4.includes('Photo log'), 'the export: headings (the empty ones left out), numbered photos and a photo log');
  // your sections, for every new document of the type
  await page.click('#note-menu');
  await page.click('.menu [data-v="sec-save"]');
  await newDoc(page, 'site', 'Level 5 walk');
  ok((await heads()).join() === 'Weather,On site,Deficiencies,Work in place,Safety,Deliveries,Follow-up', 'Start new site visits with these sections: the next one does');
  await page.click('#note-menu');
  await page.click('.menu [data-v="sec-reset"]');
  await newDoc(page, 'standup', 'Tuesday huddle');
  ok((await heads()).join() === 'Yesterday,Today,Blockers', 'a stand-up starts with Yesterday, Today and Blockers');
  await page.click('#note-menu');
  await page.click('.menu [data-v="sec-add"]');
  await page.fill('.info-dlg input[name="name"]', 'Safety topic');
  await page.click('.info-dlg button[value="ok"]');
  await page.waitForSelector('#blocks .tb-head-btn:has-text("Safety topic")');
  ok((await heads()).join() === 'Yesterday,Today,Blockers,Safety topic' && await page.evaluate(() => document.activeElement === [...document.querySelectorAll('#blocks .tb-ta')].pop()),
    '⋯ › Add a section, ready to write in');
  await newDoc(page, 'site', 'Level 6 walk');
  ok((await heads()).join() === 'Weather,On site,Work in place,Issues,Safety,Follow-up', 'and back to the usual sections');

  console.log('Backup reminder');
  await page.evaluate(() => { localStorage.setItem('lastBackup', new Date(Date.now() - 9 * 864e5).toISOString()); localStorage.removeItem('backupSnooze'); });
  await page.reload();
  await page.waitForSelector('#backup-nag:not([hidden])');
  ok((await page.textContent('#backup-nag')).includes('Last backup: 9 days ago'), 'a week after the last backup, with changes since, a reminder on the list');
  await page.click('#backup-nag .bn-later');
  ok(!(await page.isVisible('#backup-nag')), 'Later puts it off');
  await page.reload();
  await page.waitForSelector('#note-list .note-item');
  ok(!(await page.isVisible('#backup-nag')), 'until tomorrow');
  await page.evaluate(() => localStorage.removeItem('backupSnooze'));
  await page.reload();
  await page.waitForSelector('#backup-nag:not([hidden])');
  const dlb = page.waitForEvent('download');
  await page.click('#backup-nag .bn-go');
  const backupPath = await (await dlb).path(), backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  await page.waitForFunction(() => document.querySelector('#backup-nag').hidden);
  ok(backup.app === 'Notesmith' && backup.notes.length > 5 && (await page.evaluate(() => Date.now() - Date.parse(localStorage.getItem('lastBackup')))) < 60000,
    'Back up now saves a backup of every note, and the reminder goes');
  await page.click('#app-menu');
  ok((await page.textContent('.menu')).includes('Last backup: today'), 'the ⋯ menu says when the last backup was');
  await page.click('.menu-scrim', { position: { x: 5, y: 5 } });
  await page.evaluate(() => localStorage.removeItem('lastBackup'));
  await page.setInputFiles('#restore-input', backupPath);
  await page.waitForFunction(() => !!localStorage.getItem('lastBackup'));
  ok((await page.evaluate(() => localStorage.getItem('lastBackup'))) === new Date(Date.parse(backup.exported)).toISOString(),
    'restoring a backup counts as a backup, from when it was made (a fresh install doesn’t ask straight away)');

  console.log('iPad held upright');
  const tall = await browser.newContext({ ...devices['iPad Pro 11'], serviceWorkers: 'block' });
  const tp = await tall.newPage();
  tp.on('pageerror', (e) => errs.push(e.message));
  await tp.goto(URL_);
  await newDoc(tp);
  ok(await tp.isVisible('#list-pane') && await tp.isVisible('#side-btn'), 'list beside the page, with the hide button');
  await tp.click('#side-btn');
  ok(!(await tp.isVisible('#list-pane')), 'the hide button hides the list');
  if (OUT) await tp.screenshot({ path: OUT + '/portrait.png' });
  await tall.close();

  console.log('iPhone');
  const phone = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const pp = await phone.newPage();
  pp.on('pageerror', (e) => errs.push(e.message));
  await pp.goto(URL_);
  await newDoc(pp);
  await pp.click('.tb-ta');
  await pp.keyboard.type('Phone note');
  ok(await pp.isVisible('#back') && !(await pp.isVisible('#list-pane')), 'one pane at a time on iPhone');
  ok((await pp.getAttribute('.tb-ta', 'inputmode')) === 'text', 'keyboard on by default without a Pencil');
  // a phone is for typing and recording: nothing to write by hand with
  const shown = (p, ...q) => p.evaluate((list) => list.filter((s) => { const x = document.querySelector(s); return x && x.getClientRects().length > 0; }).join(' '), q);
  ok((await shown(pp, '#add-ink', '[data-key="enter"]', '[data-key="space"]', '[data-key="bksp"]', '#kbd-key')) === '' &&
    (await shown(pp, '#rec-top', '#add-photo', '[data-key="bullets"]', '[data-key="tab"]', '[data-key="bold"]')).split(' ').length === 5, 'no ✍ Write, and no keys its own keyboard has: lists, indent and bold instead, and 🎙');
  await pp.evaluate(() => { const n = window.__notesmith.current; n.blocks.push({ id: 'ink1', type: 'ink', size: 'm', strokes: [[[10, 10, 0, 1], [60, 40, 9, 1], [90, 12, 20, 1]]], w: 120, h: 64, lineHeight: 64 }, { id: 'end1', type: 'text', text: '' }); return window.__notesmith.flush(); });
  await pp.reload(); await pp.waitForSelector('.blk-ink'); await pp.click('.blk-ink .ink-view'); await pp.waitForTimeout(200);
  const inkPad = await pp.isVisible('#pad');
  await pp.click('.blk-ink .blk-more');
  ok(!inkPad && await pp.locator('.menu [data-v="edit"]').count() === 0 && await pp.locator('.menu [data-v="convert"]').count() === 1, 'handwriting from the iPad: shown, and it can be turned into text, but the pad doesn’t open');
  await pp.locator('.menu-scrim').dispatchEvent('pointerdown');
  const sw = await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok(sw, 'no sideways scrolling');
  if (OUT) await pp.screenshot({ path: OUT + '/phone.png' });
  await pp.click('#back');
  ok(await pp.isVisible('#list-pane'), 'back to the list');
  await pp.click('#app-menu'); await pp.waitForSelector('.menu');
  ok(!/handwriting pad/.test(await pp.textContent('.menu')), 'no handwriting settings in the ⋯ menu'); await pp.locator('.menu-scrim').dispatchEvent('pointerdown');
  {
    const today = () => pp.evaluate(() => window.__notesmith.current.items.map((x) => x.text).join('|'));
    await pp.click('#new-day'); await pp.waitForSelector('.jn-today-pill');
    ok((await shown(pp, '.jn-pad', '.jn-newline')) === '' && !/Pencil|Ctrl/.test(await pp.textContent('#note-journal')), 'Today: no Pencil area, just the lines');
    await pp.click('.jn-empty'); await pp.waitForSelector('.jn-ta'); await pp.keyboard.type('Call the steel erector'); await pp.keyboard.press('Enter'); await pp.keyboard.type('Order rebar');
    await pp.click('.jn-newline'); await pp.waitForTimeout(150);      // while a line is being written
    ok(await pp.evaluate(() => document.activeElement.classList.contains('jn-ta') && !document.activeElement.value), '＋ New line, while writing another: ready to type');
    await pp.keyboard.type('Book the crane'); await pp.click('.jn-day'); await pp.waitForTimeout(150);
    ok((await today()) === 'Call the steel erector|Order rebar|Book the crane', 'and every line is kept', await today());
    await pp.click('.jn-newline'); await pp.waitForTimeout(150); await pp.keyboard.type('Email Kim'); await pp.click('.jn-day'); await pp.waitForTimeout(150);
    ok((await today()).endsWith('|Book the crane|Email Kim'), '＋ New line, when nothing is being written', await today());
    if (OUT) await pp.screenshot({ path: OUT + '/phone-day.png' });
  }
  {
    // an iPad in a narrow window beside another app is still an iPad
    const nc = await browser.newContext({ ...devices['iPad (gen 7)'], viewport: { width: 375, height: 1000 }, serviceWorkers: 'block' }), np = await nc.newPage(); np.on('pageerror', (e) => errs.push(e.message));
    await np.goto(URL_); await newDoc(np);
    ok(/#add-ink/.test(await shown(np, '#add-ink')) && (await np.getAttribute('.tb-ta', 'inputmode')) === 'none', 'an iPad in a narrow window: still ✍ Write, and the keyboard stays down'); await nc.close();
  }

  console.log('A computer: agendas and files');
  {
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await desk.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(URL_).origin });
  // stand-ins for the computer: files in the browser's own private file system (real files, that can change),
  // what a drop gives (the file and a handle to it), and the pickers
  await desk.addInitScript(() => {
    window.__perm = 'granted';
    const q = FileSystemHandle.prototype.queryPermission;
    FileSystemHandle.prototype.queryPermission = function (o) { return window.__perm === 'granted' ? q.call(this, o) : Promise.resolve(window.__perm); };
    FileSystemHandle.prototype.requestPermission = function () { window.__asked = (window.__asked || 0) + 1; window.__perm = 'granted'; return Promise.resolve('granted'); };
    DataTransferItem.prototype.getAsFileSystemHandle = function () {
      const f = this.getAsFile();
      return Promise.resolve(window.__noLink ? null : (f && window.__handles && window.__handles[f.name]) || null);
    };
    window.showOpenFilePicker = async () => [window.__pick];
    window.showSaveFilePicker = async (o) => (await navigator.storage.getDirectory()).getFileHandle('saved-' + o.suggestedName, { create: true });
  });
  const dp = await desk.newPage();
  dp.on('pageerror', (e) => errs.push(e.message));
  const fixtures = ['log.xlsx', 'rfi.docx', 'items.csv', 'notes.txt', 'red.png', 'plan.pdf']
    .map((n) => [n, fs.readFileSync(path.join(__dirname, 'fixtures', n)).toString('base64')]);
  const files = (pg) => pg.evaluate(async (list) => {
    const root = await navigator.storage.getDirectory();
    window.__handles = {};
    for (const [name, b64] of list) {
      const h = await root.getFileHandle(name, { create: true }), w = await h.createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
      window.__handles[name] = h;
    }
    window.__write = async (name, text) => { const w = await window.__handles[name].createWritable(); await w.write(text); await w.close(); };
    // drag files from the computer and drop them at x, y
    window.__drop = async (names, x, y, drop = true) => {
      const dt = new DataTransfer();
      for (const n of names) dt.items.add(await window.__handles[n].getFile());
      const t = document.elementFromPoint(x, y) || document.body;
      const ev = (type) => t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      ev('dragenter');
      ev('dragover');
      const line = document.querySelector('.drop-line'), r = { line: !line.hidden, label: line.textContent, sec: !document.querySelector('.drop-sec').hidden };
      if (drop) r.prevented = !ev('drop');
      return r;
    };
  }, fixtures);
  const under = (pg, head) => pg.evaluate((h) => {      // a point in a section's writing room
    const n = [...document.querySelectorAll('.tb-head-btn')].find((x) => x.textContent.includes(h)).closest('.blk');
    n.scrollIntoView({ block: 'center' });
    const b = n.getBoundingClientRect();
    return { x: b.left + 200, y: b.top + b.height * 0.75 };
  }, head);
  const dnote = () => dp.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.current)));
  const meta = (kind) => dp.textContent(`.blk-file[data-kind="${kind}"] .fl-meta`);
  await dp.goto(URL_);
  await files(dp);
  ok(await dp.evaluate(() => document.documentElement.classList.contains('desktop')), 'a computer (a mouse, no touch screen): desktop mode');

  // the daily journal: Notesmith opens on today's page
  {
    await dp.waitForSelector('#note-journal:not([hidden]) .jn-ta');
    const today = await dp.evaluate(() => new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }));
    ok((await dp.textContent('.jn-day')).startsWith(today) && (await dp.textContent('.jn-day')).includes('Today'), 'opened on today’s journal, ready to type: ' + today);
    const jitems = () => dp.evaluate(() => window.__notesmith.current.items.map((i) => '  '.repeat(i.indent) + i.text));
    await dp.keyboard.type('# Plan');
    await dp.keyboard.press('Enter');
    await dp.keyboard.type('TODO Call the glazing sub');
    await dp.keyboard.press('Enter');
    await dp.keyboard.type('Send the RFI 104 sketch');
    await dp.keyboard.press('Enter');
    await dp.keyboard.press('Enter');
    await dp.keyboard.type('Site walk');
    await dp.keyboard.press('Enter');
    await dp.keyboard.press('Tab');
    await dp.keyboard.type('**L2** drywall ahead, see [[RFI 105]] #safety');
    await dp.keyboard.press('Escape');
    ok((await jitems()).join('|') === '# Plan|TODO Call the glazing sub|TODO Send the RFI 104 sketch|Site walk|  **L2** drywall ahead, see [[RFI 105]] #safety',
      'lines: Enter makes the next, a task’s next line is a task, Enter on an empty task makes it a plain line, Tab indents');
    ok(await dp.evaluate(() => { const j = document.querySelector('#note-journal'); return !!j.querySelector('.jn-h1') && j.querySelector('.jn-md b').textContent === 'L2' && !!j.querySelector('.jn-page[data-page="RFI 105"]') && !!j.querySelector('.jn-tag[data-tag="safety"]') && j.querySelectorAll('.jn-task').length === 2; }),
      'Markdown shown: a heading, bold, a [[page]], a #tag, task boxes');
    await dp.click('.jn-item.jn-task .jn-box');
    ok((await jitems())[1] === 'DONE Call the glazing sub' && await dp.evaluate(() => document.querySelector('.jn-item.jn-task').classList.contains('jn-isdone')), 'tick a task: DONE, struck through');
    await dp.click('#undo');
    ok((await jitems())[1] === 'TODO Call the glazing sub', 'Undo');
    await dp.click('.jn-items .jn-item:nth-child(4) .jn-md');
    await dp.keyboard.press('Control+Enter');
    ok((await jitems())[3] === 'TODO Site walk', 'Ctrl+Enter makes a line a task');
    await dp.keyboard.press('Escape');
    // yesterday: an open task shows on today's page
    await dp.click('.jn-prev');
    await dp.waitForFunction(() => !document.querySelector('.jn-today-pill'));
    await dp.click('.jn-items .jn-item');
    await dp.keyboard.type('TODO Order blocking for L3');
    await dp.keyboard.press('Escape');
    await dp.click('#new-day');
    await dp.waitForSelector('.jn-today-pill');
    ok((await dp.$$eval('.jn-ci .jn-md', (l) => l.map((x) => x.textContent))).join() === 'Order blocking for L3', 'today: the tasks still open from earlier days');
    await dp.click('.jn-ci .jn-box');
    ok(await dp.evaluate(() => window.__notesmith.notes.find((n) => n.type === 'journal' && n.items.some((i) => i.text === 'DONE Order blocking for L3'))), 'ticked there: done on its own day');
    ok(await dp.locator('.note-item').count() === 0, 'the days aren’t in the list of documents…');
    await dp.fill('#search', 'glazing');
    ok(await dp.locator('.note-item').count() === 1, '…but search finds them');
    await dp.fill('#search', '');
    await dp.click('.jn-page');
    await dp.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.title === 'RFI 105');
    ok(true, '[[RFI 105]] opens (makes) the note with that title');

    // a knowledge base, like Logseq: pages, links both ways, lines shown elsewhere, search
    ok((await dp.inputValue('.jn-title')) === 'RFI 105' && (await dp.textContent('.jn-refs')).includes('drywall ahead'), 'a page: its title, and the lines that link to it (Linked references)');
    await dp.click('.jn-items .jn-item');
    await dp.keyboard.type('Answer due Friday, for ((glazing');
    ok((await dp.$$eval('.jn-ac-i', (l) => l.map((x) => x.textContent))).some((t) => t.startsWith('☐ Call the glazing sub')), '(( suggests lines from other days as you type');
    await dp.keyboard.press('Enter');
    await dp.keyboard.press('Escape');
    const refId = await dp.evaluate(() => window.__notesmith.notes.find((n) => n.type === 'journal' && n.items.some((i) => i.text.includes('glazing sub'))).items.find((i) => i.text.includes('glazing sub')).id);
    ok((await jitems())[0] === `Answer due Friday, for ((${refId}))` && (await dp.textContent('.jn-bref')) === 'Call the glazing sub', '((a line)): the line itself shows here');
    await dp.click('.jn-bref');
    await dp.waitForSelector('.jn-today-pill');
    await dp.waitForSelector(`.jn-item[data-id="${refId}"].jn-flash`);
    ok((await dp.textContent(`.jn-item[data-id="${refId}"] .jn-refn`)) === '1', 'click it: its day, the line lit up, and how many places refer to it');
    await dp.click('.jn-items .jn-item:last-child .jn-md');
    await dp.keyboard.press('End');
    await dp.keyboard.type(' [[rfi');
    ok((await dp.$$eval('.jn-ac-i .jn-ac-t', (l) => l.map((x) => x.textContent)))[0] === 'RFI 105', '[[ suggests pages as you type');
    await dp.keyboard.press('Enter');
    await dp.keyboard.press('Escape');
    ok((await jitems())[4].endsWith('#safety [[RFI 105]]'), '…Enter puts in the link');
    await dp.keyboard.press('Control+k');
    await dp.keyboard.type('drywall');
    ok((await dp.$$eval('.qs-i', (l) => l.map((x) => x.textContent))).some((t) => t.includes('drywall ahead')), 'Ctrl+K: search every page and day, line by line');
    await dp.keyboard.press('Escape');
    await dp.click('.jn-items .jn-page >> nth=0');
    await dp.waitForSelector('.jn-pagehead');
    await dp.fill('.jn-title', 'RFI 105 - Drywall');
    await dp.press('.jn-title', 'Enter');
    await dp.keyboard.press('Escape');
    await dp.click('#new-day');
    await dp.waitForSelector('.jn-today-pill');
    ok((await jitems())[4] === '  **L2** drywall ahead, see [[RFI 105 - Drywall]] #safety [[RFI 105 - Drywall]]', 'rename a page: every link to it changes too');
    await dp.click('.jn-tag');
    await dp.waitForSelector('.jn-pagehead');
    ok((await dp.inputValue('.jn-title')) === 'safety' && (await dp.$$eval('.jn-rl', (l) => l.length)) === 1, 'a #tag is a page too, with the lines tagged');
    await dp.click('#new-day');
    await dp.waitForSelector('.jn-today-pill');
    await dp.click('.jn-items .jn-item:last-child .jn-md', { position: { x: 3, y: 5 } });
    await dp.keyboard.press('End');
    await dp.keyboard.press('Enter');
    await dp.evaluate(() => { const ta = document.querySelector('.jn-ta'), dt = new DataTransfer(); dt.setData('text/plain', '"C:\\Jobs\\NHSQ\\RFIs\\RFI 105.pdf"'); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    await dp.keyboard.press('Escape');
    ok((await jitems())[5] === '  [RFI 105.pdf](file:///C:/Jobs/NHSQ/RFIs/RFI%20105.pdf)' && (await dp.getAttribute('.jn-file', 'data-path')) === 'C:\\Jobs\\NHSQ\\RFIs\\RFI 105.pdf', 'paste a path (Explorer: Copy as path): a link to the file');
    await dp.click('.jn-file');
    await dp.waitForFunction(() => /opens in the Notesmith program/.test(document.querySelector('#toast').textContent));
    ok(true, 'in a browser: it says the link opens in the program on the computer');
    await dp.goto(URL_);
    await dp.waitForSelector('#note-journal:not([hidden])');
    ok((await dp.evaluate(() => window.__notesmith.notes.filter((n) => n.type === 'journal').length)) === 2 && (await jitems())[0] === '# Plan', 'opened again: today’s page, as it was');
    await files(dp);
  }

  // minutes that set the next meeting: the project's next agenda is for then
  await newDoc(dp, 'meeting', 'OAC meeting #13');
  await dp.click('#note-info');
  await dp.waitForSelector('.info-dlg');
  await dp.fill('#info-project', 'Building B');
  await dp.fill('#info-next', '2030-01-10T10:00');
  await dp.click('.dlg button[value="ok"]');
  await dp.waitForSelector('.info-dlg', { state: 'detached' });
  await dp.click('#new-note');
  ok((await dp.$$eval('.menu button[data-v^="t:"]', (b) => b.map((x) => x.textContent))).includes('Meeting agenda'), '＋ New › Meeting agenda');
  await dp.click('.menu [data-v="t:agenda"]');
  await dp.waitForSelector('.info-dlg');
  ok(await dp.isVisible('#info-when'), 'an agenda has the meeting’s date and time');
  await dp.fill('#info-title', 'OAC meeting #14');
  await dp.fill('#info-project', 'Building B');
  await dp.dispatchEvent('#info-project', 'input');
  ok((await dp.inputValue('#info-when')) === '2030-01-10T10:00', 'the project’s last minutes set the next meeting: the agenda is for then');
  await dp.click('.dlg button[value="ok"]');
  await dp.waitForSelector('.info-dlg', { state: 'detached' });
  const items = await dp.$$eval('.tb-head-btn', (b) => b.map((x) => [getComputedStyle(x, '::before').content, x.textContent.trim()]));
  ok(items.map((x) => x[1]).join() === 'Safety,Schedule,RFIs,Submittals,Change orders,Open items,New business' &&
    items.every((x) => x[0].startsWith('counter(')), 'numbered items: Safety, Schedule, RFIs, Submittals, Change orders, Open items, New business');
  ok((await dp.textContent('#note-meeting')).includes('Jan 10, 2030'), 'the meeting’s date and time on the page');
  ok(await dp.isVisible('#add-file') && !(await dp.isVisible('[data-key="enter"]')) && !(await dp.isVisible('[data-key="space"]')) &&
    !(await dp.isVisible('#kbd-key')) && !(await dp.isVisible('#add-ink')) && await dp.isVisible('[data-key="bullets"]'), 'the computer’s own keyboard: no Enter, space or ⌨ keys, no ✍ Write, and a 📎 File button');

  // drag a file onto the RFIs item
  const rfis = await under(dp, 'RFIs');
  const over = await dp.evaluate(({ x, y }) => window.__drop(['log.xlsx'], x, y, false), rfis);
  ok(over.line && over.label === 'Add to “RFIs”' && over.sec, 'dragging a file: a line shows where it goes, “Add to RFIs”, and the item lights up');
  if (OUT) await dp.screenshot({ path: OUT + '/desk-dragging.png' });
  const d1 = await dp.evaluate(({ x, y }) => window.__drop(['log.xlsx'], x, y), rfis);
  ok(d1.prevented, 'dropped: the window never opens the file in Notesmith’s place');
  await dp.waitForSelector('.blk-file .fl-meta:not(:empty)');
  ok(await dp.evaluate(() => { const n = document.querySelector('.blk-file'); return n.dataset.view === 'name' && !n.querySelector('.fl-view').offsetHeight && !n.querySelector('.fl-view').childElementCount; }),
    'a new file comes folded, like a drop-down: just its name');
  await dp.click('.blk-file .fl-toggle');
  await dp.waitForSelector('.blk-file .xl-grid');
  ok(await dp.evaluate(() => document.querySelector('.blk-file').dataset.view === 'm'), '▸ opens its preview');
  let dn = await dnote();
  const fi = dn.blocks.findIndex((b) => b.type === 'file');
  ok(fi > 0 && dn.blocks.slice(0, fi).filter((b) => b.head).pop().head === 'RFIs' && dn.blocks[fi].name === 'log.xlsx', 'it lands under the RFIs item');
  ok(/^Live · saved .+ · 6 KB$/.test(await meta('sheet')), 'linked to the file on the computer: ' + (await meta('sheet')));
  const sheet = await dp.evaluate(() => ({ tabs: [...document.querySelectorAll('.blk-file .xl-tab')].map((t) => t.textContent),
    cells: [...document.querySelectorAll('.blk-file .xl-grid td')].map((t) => t.textContent) }));
  ok(sheet.tabs.join() === 'RFI Log,Submittals' && sheet.cells.includes('RFI Log — Building B') && sheet.cells.includes('$1,250.50'),
    'Excel: its sheets (not the hidden one), cells and number formats');

  // five at once, on Schedule
  const d2 = await dp.evaluate(({ x, y }) => window.__drop(['rfi.docx', 'items.csv', 'notes.txt', 'red.png', 'plan.pdf'], x, y), await under(dp, 'Schedule'));
  ok(d2.label === 'Add to “Schedule”', 'five files at once, on Schedule');
  await dp.waitForFunction(() => document.querySelectorAll('.blk-file').length === 6);
  for (const k of ['doc', 'csv', 'text', 'image', 'pdf']) await dp.click(`.blk-file[data-kind="${k}"] .fl-toggle`);
  await dp.waitForFunction(() => document.querySelector('.blk-file[data-kind="pdf"] iframe'));
  dn = await dnote();
  ok(dn.blocks.filter((b) => b.type === 'file').map((b) => b.name).join() === 'rfi.docx,items.csv,notes.txt,red.png,plan.pdf,log.xlsx', 'in the order dropped, each where it was dropped');
  await dp.waitForTimeout(300);
  const pv = await dp.evaluate(() => {
    const q = (k, s) => document.querySelector(`.blk-file[data-kind="${k}"] ${s}`);
    return {
      doc: !!q('doc', '.dx .dx-title') && q('doc', '.dx').textContent.includes('Merged down') && !!q('doc', '.dx-li .dx-num'),
      csv: !!q('csv', 'table.csv') && q('csv', 'table.csv').textContent.includes('She said "yes"'),
      text: q('text', 'pre').textContent.includes('Line two'),
      img: q('image', 'img').complete && q('image', 'img').naturalWidth > 0,
      pdf: q('pdf', 'iframe').src.startsWith('blob:') && !!q('pdf', '.fl-shield'),
    };
  });
  ok(pv.doc && pv.csv && pv.text && pv.img && pv.pdf, 'on the page: Word, CSV, text, a picture and a PDF ' + JSON.stringify(pv));
  await dp.click('.blk-file[data-kind="pdf"] .fl-shield');
  ok(await dp.evaluate(() => document.querySelector('.blk-file[data-kind="pdf"]').classList.contains('fl-on')), 'a PDF: click into it to scroll and zoom it (until then the wheel scrolls the page)');

  // the file is changed and saved on the computer
  const t0 = Date.now();
  await dp.evaluate(() => window.__write('notes.txt', 'Line one\nLine two\nLine three, just saved'));
  await dp.waitForFunction(() => document.querySelector('.blk-file[data-kind="text"] pre').textContent.includes('just saved'), null, { timeout: 4000 }).catch(() => {});
  ok(await dp.evaluate(() => document.querySelector('.blk-file[data-kind="text"] pre').textContent.includes('just saved')), `saved on the computer: the page shows the new version (${Date.now() - t0} ms)`);
  ok((await meta('text')).startsWith('Updated'), 'and says so: ' + (await meta('text')));
  await dp.click('.blk-file[data-kind="sheet"] .xl-tab:nth-child(2)');
  await dp.evaluate(async () => { const f = await window.__handles['log.xlsx'].getFile(); const w = await window.__handles['log.xlsx'].createWritable(); await w.write(await f.arrayBuffer()); await w.close(); });
  await dp.waitForFunction(() => /^Updated/.test(document.querySelector('.blk-file[data-kind="sheet"] .fl-meta').textContent), null, { timeout: 4000 }).catch(() => {});
  ok((await meta('sheet')).startsWith('Updated') && (await dp.textContent('.blk-file[data-kind="sheet"] .xl-tab[aria-pressed="true"]')) === 'Submittals',
    'a new version of the workbook: still on the sheet you were looking at');
  if (OUT) { await dp.evaluate(() => document.querySelector('.blk-file[data-kind="sheet"]').scrollIntoView({ block: 'center' })); await dp.screenshot({ path: OUT + '/desk-files.png' }); }

  // big, sizes, off the page
  await dp.click('.blk-file[data-kind="doc"] .fl-big');
  ok(await dp.waitForSelector('.file-viewer .dx').then(() => true, () => false), '⤢ opens it big');
  if (OUT) await dp.screenshot({ path: OUT + '/desk-big.png' });
  await dp.keyboard.press('Escape');
  ok(!(await dp.isVisible('.file-viewer')), 'Esc closes it');
  await dp.click('.blk-file[data-kind="csv"] .blk-more');
  await dp.click('.menu [data-v="fv:name"]');
  ok(await dp.evaluate(() => { const n = document.querySelector('.blk-file[data-kind="csv"]'); return n.dataset.view === 'name' && !n.querySelector('.fl-view').offsetHeight; }), '⋯ › Folded: just its name');
  await dp.click('.blk-file[data-kind="csv"] .blk-more');
  await dp.click('.menu [data-v="fv:s"]');
  await dp.click('.blk-file[data-kind="csv"] .fl-toggle');
  await dp.click('.blk-file[data-kind="csv"] .fl-toggle');
  ok(await dp.evaluate(() => document.querySelector('.blk-file[data-kind="csv"]').dataset.view === 's'), '▾ folds it, ▸ opens it again at the size it was');
  await dp.click('.blk-file[data-kind="csv"] .fl-toggle');
  await dp.click('.blk-file[data-kind="image"] .blk-more');
  await dp.click('.menu [data-v="delete"]');
  ok((await dnote()).blocks.filter((b) => b.type === 'file').length === 5 && (await dp.textContent('#toast')).includes('the file itself isn’t touched'), 'take one off the page (the file itself isn’t touched)');
  await dp.click('#toast button');
  ok((await dnote()).blocks.filter((b) => b.type === 'file').length === 6, 'Undo puts it back');
  // a picture on the page, dragged about and let go: still one picture, not a new file
  await dp.waitForSelector('.blk-file[data-kind="image"] img');
  await dp.evaluate(async () => {
    const img = document.querySelector('.blk-file[data-kind="image"] img');
    img.scrollIntoView({ block: 'center' });
    const r = img.getBoundingClientRect(), x = r.left + 5, y = r.top + 5, dt = new DataTransfer();
    dt.items.add(new File([await (await fetch(img.src)).blob()], 'c2b1e0aa-picture.png', { type: 'image/png' }));
    img.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt, clientX: x, clientY: y }));
    const t = document.elementFromPoint(x, y + 150) || document.body;
    for (const type of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y + 150 }));
    img.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
  });
  await dp.waitForTimeout(300);
  ok((await dnote()).blocks.filter((b) => b.type === 'file').length === 6, 'a picture on the page dragged about: no new file');

  // the copy and the export
  await dp.click('#note-menu');
  await dp.click('.menu [data-v="copy"]');
  await dp.waitForFunction(() => document.querySelector('#toast').textContent.startsWith('Copied'));
  const copied = await dp.evaluate(() => navigator.clipboard.readText());
  ok(copied.includes('1. Safety') && copied.includes('3. RFIs') && copied.includes('[File: log.xlsx]') && copied.includes('When: Jan 10, 2030'),
    'Copy the whole note, as text: the items numbered, every one, and the files by name');
  await dp.click('#note-menu');
  await dp.click('.menu [data-v="html"]');
  await dp.waitForTimeout(500);
  const html = await dp.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle('saved-2030.01.10 - Building B - OAC meeting #14.html')).getFile()).text()).catch(() => '');
  ok(html.includes('7.</span> New business') && html.includes('<span class="fn">rfi.docx</span>'), 'Export: saved where you pick (not shared), with the items numbered and the files listed');

  // after the browser is opened again: allowed to read the file?
  await dp.evaluate(() => window.__notesmith.flush());
  await dp.evaluate(() => { localStorage.setItem('testPerm', 'prompt'); });
  await desk.addInitScript(() => { if (localStorage.getItem('testPerm')) window.__perm = localStorage.getItem('testPerm'); });
  await dp.reload();
  await files(dp);
  await dp.waitForSelector('.blk-file .fl-ask:not([hidden])');
  ok((await dp.textContent('.blk-file[data-kind="text"] .fl-ask')).includes('let Notesmith open it') && (await meta('text')).startsWith('The copy from'),
    'opened again: it shows the copy it kept, and asks to be allowed to open the file');
  ok(await dp.evaluate(() => document.querySelector('.blk-file[data-kind="text"] pre').textContent.includes('just saved')), 'the copy is the last version seen');
  await dp.evaluate(() => localStorage.removeItem('testPerm'));
  await dp.click('.blk-file[data-kind="text"] .fl-allow');
  await dp.waitForFunction(() => document.querySelectorAll('.blk-file .fl-ask:not([hidden])').length === 0, null, { timeout: 4000 }).catch(() => {});
  ok((await dp.evaluate(() => window.__asked)) === 1 && /^(Live|Updated)/.test(await meta('text')) && /^(Live|Updated)/.test(await meta('sheet')),
    'Allow: live again, every file (one Allow): ' + (await meta('text')));

  // moved or deleted on the computer
  await dp.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('items.csv'));
  await dp.waitForTimeout(1600);
  ok(await dp.evaluate(() => document.querySelector('.blk-file[data-kind="csv"] .fl-ask').hidden) && /^(Live|Updated)/.test(await meta('csv')),
    'gone for a moment (Excel and Word write a file anew to save it): what’s shown stays');
  await dp.waitForSelector('.blk-file[data-kind="csv"] .fl-find', { timeout: 8000 }).catch(() => {});
  ok((await dp.textContent('.blk-file[data-kind="csv"] .fl-ask')).includes('moved, renamed or deleted'), 'still gone: the page says it was moved, renamed or deleted');
  await dp.evaluate(async () => {
    const h = await (await navigator.storage.getDirectory()).getFileHandle('items v2.csv', { create: true }), w = await h.createWritable();
    await w.write('Item,Owner\n3,Cat\n');
    await w.close();
    window.__pick = h;
  });
  await dp.click('.blk-file[data-kind="csv"] .fl-find');
  await dp.waitForFunction(() => document.querySelector('.blk-file[data-kind="csv"] .fl-name').textContent === 'items v2.csv', null, { timeout: 4000 }).catch(() => {});
  dn = await dnote();
  ok(dn.blocks.filter((b) => b.type === 'file').map((b) => b.name).join() === 'rfi.docx,items v2.csv,notes.txt,red.png,plan.pdf,log.xlsx' && /^Live/.test(await meta('csv')),
    'Find it…: linked again, in the same place');

  // a file hangs under the line it's dropped after, in line with that line's text
  {
    const sub = '.blk-text:has(.tb-head-btn:text-is("Submittals")) .tb-ta';
    await dp.evaluate(() => { const t = [...document.querySelectorAll('.tb-head-btn')].find((x) => x.textContent === 'Submittals').closest('.blk').querySelector('.tb-ta');
      t.focus(); t.value = '•\u00a0Shop drawings\n•\u00a0Door hardware\n•\u00a0'; t.dispatchEvent(new Event('input', { bubbles: true })); t.blur(); });
    await dp.locator(sub).scrollIntoViewIfNeeded();
    const at = (k) => dp.evaluate(({ k }) => { const t = [...document.querySelectorAll('.tb-head-btn')].find((x) => x.textContent === 'Submittals').closest('.blk').querySelector('.tb-ta'), r = t.getBoundingClientRect(), lt = parseFloat(getComputedStyle(t).lineHeight); return { x: r.left + 300, y: r.top + lt * k + 2 }; }, { k });
    const hov = await dp.evaluate(({ x, y }) => window.__drop(['notes.txt'], x, y, false), await at(2));
    ok(hov.label === 'Under “Door hardware”', 'dragging a file between lines: “Under Door hardware” ' + hov.label);
    await dp.evaluate(({ x, y }) => window.__drop(['notes.txt'], x, y), await at(2));
    await dp.waitForFunction(() => document.querySelectorAll('.blk-file').length === 7);
    let hn = await dnote();
    const hi = hn.blocks.findIndex((b) => b.type === 'file' && b.pre), hf = hn.blocks[hi];
    ok(hf && hf.pre === '• ' && hn.blocks[hi - 1].text === '• Shop drawings\n• Door hardware' && !/^• $/m.test(hn.blocks[hi + 1].text),
      'dropped: it hangs under that line (the empty bullet it was dropped on goes)');
    const hang = await dp.evaluate((id) => {
      const n = document.querySelector(`.blk-file[data-id="${id}"]`), ta = document.querySelector('.blk-text:has(.tb-head-btn) .tb-ta');
      return { card: n.querySelector('.fl-card').getBoundingClientRect().left, page: parseFloat(getComputedStyle(ta).paddingLeft) + ta.getBoundingClientRect().left, ml: parseFloat(n.style.marginLeft) };
    }, hf.id);
    ok(hang.ml > 8 && Math.abs(hang.card - hang.page - hang.ml) < 2, 'indented, in line with the item’s text: ' + JSON.stringify(hang));
    // drag it by its badge, up under Shop drawings
    const badge = await dp.locator(`.blk-file[data-id="${hf.id}"] .fl-badge`).boundingBox(), to = await at(1);
    await dp.mouse.move(badge.x + 5, badge.y + 5);
    await dp.mouse.down();
    for (let i = 1; i <= 8; i++) await dp.mouse.move(badge.x + 5 + (to.x - badge.x) * i / 8, badge.y + 5 + (to.y - badge.y) * i / 8);
    const lbl = await dp.evaluate(() => !document.querySelector('.drop-line').hidden && document.querySelector('.drop-line').textContent);
    await dp.mouse.up();
    hn = await dnote();
    const hj = hn.blocks.findIndex((b) => b.id === hf.id);
    ok(lbl === 'Under “Shop drawings”' && hn.blocks[hj - 1].text === '• Shop drawings' && hn.blocks[hj + 1].text.startsWith('• Door hardware') && hn.blocks[hj].pre === '• ',
      'drag a file on the page by its badge: it moves under another line ' + lbl);
    ok((await dp.evaluate((id) => window.__notesmith.text(id), hn.id)).includes('Shop drawings\n  [File: notes.txt]'), 'the copy as text keeps it under its line');
    await dp.click(`.blk-file[data-id="${hf.id}"] .blk-more`);
    await dp.click('.menu [data-v="f-unhang"]');
    hn = await dnote();
    ok(!hn.blocks.find((b) => b.id === hf.id).pre && !(await dp.evaluate((id) => document.querySelector(`.blk-file[data-id="${id}"]`).style.marginLeft, hf.id)), '⋯ › Line up with the margin');
    await dp.click('#undo');
    hn = await dnote();
    ok(hn.blocks.find((b) => b.id === hf.id).pre === '• ', '(Undo)');
    await dp.click(`.blk-file[data-id="${hf.id}"] .blk-more`);
    await dp.click('.menu [data-v="delete"]');
    await dp.waitForFunction(() => document.querySelectorAll('.blk-file').length === 6);
  }

  // a browser that can't link: a copy
  await dp.evaluate(() => { window.__noLink = true; });
  await dp.evaluate(({ x, y }) => window.__drop(['notes.txt'], x, y), await under(dp, 'New business'));
  await dp.waitForFunction(() => document.querySelectorAll('.blk-file').length === 7);
  ok((await dp.evaluate(() => [...document.querySelectorAll('.blk-file .fl-meta')].pop().textContent)).startsWith('A copy · '), 'where files can’t be linked, a copy is kept');

  // after the meeting: the agenda becomes the minutes
  await dp.click('#note-menu');
  await dp.click('.menu [data-v="to-minutes"]');
  await dp.waitForFunction(() => window.__notesmith.current.type === 'meeting');
  dn = await dnote();
  ok(dn.type === 'meeting' && (await dp.textContent('#note-type')) === 'Meeting minutes' && dn.blocks.filter((b) => b.type === 'file').length === 7 &&
    (await dp.evaluate(() => getComputedStyle(document.querySelector('.tb-head-btn'), '::before').content)) === 'none',
    '⋯ › Turn into meeting minutes: the same items, notes and files');
  await dp.click('#toast button');
  dn = await dnote();
  ok(dn.type === 'agenda' && await dp.isVisible('#to-minutes'), 'Undo: an agenda again, with ✓ Convert to minutes by its date');
  await dp.click('#to-minutes');
  await dp.waitForFunction(() => window.__notesmith.current.type === 'meeting');
  dn = await dnote();
  ok(dn.type === 'meeting' && !(await dp.isVisible('#to-minutes')), '✓ Convert to minutes: the minutes, and the button goes');
  await dp.click('#toast button');
  ok((await dnote()).type === 'agenda', 'Undo: an agenda again');
  ok(!(await dp.evaluate(() => window.__notesmith.notes.some((n) => n.agendaOf))), '(and Undo takes the kept agenda away too)');

  // the agenda is kept as it was, read-only, beside the minutes
  await dp.click('#to-minutes');
  await dp.waitForFunction(() => window.__notesmith.current.type === 'meeting');
  dn = await dnote();
  const kept = await dp.evaluate((id) => JSON.parse(JSON.stringify(window.__notesmith.notes.find((n) => n.agendaOf === id) || null)), dn.id);
  ok(dn.type === 'meeting' && kept && kept.type === 'agenda' && kept.title === dn.title && kept.blocks.length === dn.blocks.length && kept.id !== dn.id,
    'Convert to minutes keeps a copy of the agenda as it was');
  ok(await dp.isVisible('#kept-bar button') && (await dp.textContent('#kept-bar')).includes('The agenda, as it was'), 'the minutes link to it');
  ok(await dp.locator(`.note-item[data-id="${kept.id}"] .ni-kept`).count() === 1, 'it’s in the list, marked “as it was”');
  await dp.click('#kept-bar button');
  await dp.waitForFunction((id) => window.__notesmith.current && window.__notesmith.current.id === id, kept.id);
  ok((await dp.textContent('#kept-bar')).includes('can’t be changed') && await dp.evaluate(() => document.body.classList.contains('frozen') &&
    document.querySelector('#note-title').readOnly && [...document.querySelectorAll('#blocks .tb-ta')].every((t) => t.readOnly) && !document.querySelector('#bottombar').offsetHeight) &&
    !(await dp.isVisible('#to-minutes')), 'opened: it says what it is, and it only reads');
  await dp.click('#kept-bar button');
  await dp.waitForFunction((id) => window.__notesmith.current && window.__notesmith.current.id === id, dn.id);
  ok(!(await dp.evaluate(() => document.body.classList.contains('frozen'))) && !(await dp.evaluate(() => document.querySelector('#note-title').readOnly)), 'Open the minutes →: back to the minutes, to write in');

  // backed up, and restored on another computer
  await dp.click('#app-menu');
  await dp.click('.menu [data-v="backup"]');
  await dp.waitForTimeout(800);
  const bk = await dp.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for await (const [name, h] of root.entries()) if (name.startsWith('saved-') && name.endsWith('.json')) return (await h.getFile()).text();
    return '';
  });
  const bj = bk ? JSON.parse(bk) : { media: [] };
  ok(bj.media.filter((m) => m.kind === 'file').length >= 7 && bj.media.find((m) => m.name === 'log.xlsx').linked && bj.media.find((m) => m.name === 'log.xlsx').data,
    'a backup carries the files’ last versions');
  const other = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const op = await other.newPage();
  op.on('pageerror', (e) => errs.push(e.message));
  await op.goto(URL_);
  const bkPath = path.join(require('os').tmpdir(), 'notesmith-desk-backup.json');
  fs.writeFileSync(bkPath, bk);
  await op.setInputFiles('#restore-input', bkPath);
  await op.waitForSelector('#note-list .note-item:has-text("OAC meeting #14")');
  await op.click('#note-list .note-item:has-text("OAC meeting #14")');
  await op.waitForSelector('.blk-file[data-kind="sheet"] .xl-grid');
  ok((await op.textContent('.blk-file[data-kind="sheet"] .fl-meta')).startsWith('A copy, from another computer'), 'restored on another computer: each file’s last version, shown as a copy');
  await other.close();

  // no note open: a dropped file goes nowhere (and the window doesn't open it)
  await dp.click('#note-list .note-item:has-text("OAC meeting #13")');
  await dp.evaluate(() => { location.hash = '#/'; });
  await dp.waitForFunction(() => !window.__notesmith.current);
  const d3 = await dp.evaluate(() => window.__drop(['notes.txt'], 900, 400));
  ok(d3.prevented && (await dp.textContent('#toast')).includes('Open a note'), 'no note open: a dropped file goes nowhere, and says why');

  // folders: file documents away
  {
    const folderOf = (t) => dp.evaluate((t) => window.__notesmith.notes.find((n) => n.title === t).folder || '', t);
    const names = () => dp.$$eval('#note-list .folder-item', (l) => l.map((x) => x.dataset.folder));
    const cards = () => dp.$$eval('#note-list .note-item b', (l) => l.map((x) => x.textContent));
    const typeName = async (v) => { await dp.fill('.dlg input[name="folder"]', v); await dp.click('.dlg button[value="ok"]'); await dp.waitForSelector('.dlg', { state: 'detached' }); };
    ok(await dp.isHidden('#folder-bar') && !(await names()).length, 'no folders yet: the list as it was');
    await dp.click('#new-folder');
    await typeName('Jobs / NHSQ');
    await dp.click('#new-folder');
    await typeName('Personal');
    ok((await names()).join() === 'Jobs,Personal' && await dp.isVisible('#folder-bar'), '＋ Folder: “Jobs / NHSQ” makes NHSQ inside Jobs; folders at the top of the list');
    const before = (await cards()).length;
    await dp.locator('#note-list .note-item:has-text("OAC meeting #13")').dragTo(dp.locator('.folder-item[data-folder="Jobs"]'));
    ok(await folderOf('OAC meeting #13') === 'Jobs' && (await cards()).length === before - 1 && (await dp.textContent('#toast')).includes('Moved to “Jobs”'),
      'drag a document onto a folder: filed there, off the top of the list');
    await dp.click('.folder-item[data-folder="Jobs"] .fo-open');
    ok((await cards()).join() === 'OAC meeting #13' && (await names()).join() === 'Jobs/NHSQ' && (await dp.textContent('#folder-bar')).includes('All›Jobs'),
      'open a folder: its folders and documents, and where you are (📁 All › Jobs)');
    await dp.click('#note-list .note-item');
    await dp.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.title === 'OAC meeting #13');
    ok((await dp.textContent('#note-folder')) === '📁 Jobs', 'the document shows its folder');
    await dp.click('#note-folder');
    await dp.click('.menu [data-v="f:Jobs/NHSQ"]');
    ok(await folderOf('OAC meeting #13') === 'Jobs/NHSQ' && (await dp.textContent('#note-folder')) === '📁 Jobs › NHSQ', 'tap it: move to another folder');
    await dp.click('.folder-item[data-folder="Jobs/NHSQ"] .fo-open');
    await newDoc(dp, 'note', 'Punch L3');
    ok(await folderOf('Punch L3') === 'Jobs/NHSQ', 'a new document starts in the folder you’re in');
    await dp.click('#note-menu');
    await dp.click('.menu [data-v="move"]');
    await dp.click('.menu [data-v="f:"]');
    ok(await folderOf('Punch L3') === '' && (await cards()).join() === 'OAC meeting #13', '⋯ › Move to folder › No folder');
    await dp.click('#toast button');
    ok(await folderOf('Punch L3') === 'Jobs/NHSQ', 'Undo');
    await dp.locator('#note-list .note-item:has-text("Punch L3")').dragTo(dp.locator('.fb-crumb[data-folder=""]'));
    ok(await folderOf('Punch L3') === '', 'drag onto 📁 All: out of its folder');
    await dp.fill('#search', 'oac meeting #13');
    ok((await dp.textContent('#note-list .note-item .ni-folder')) === '📁 Jobs › NHSQ' && await dp.isHidden('#folder-bar'), 'search looks in every folder, and says where each one is');
    await dp.fill('#search', 'nhsq');
    ok((await cards()).includes('OAC meeting #13'), 'search finds a folder’s documents by its name');
    await dp.fill('#search', '');
    await dp.goto(URL_ + '#/');
    await dp.waitForSelector('#folder-bar:not([hidden])');
    ok((await dp.textContent('#folder-bar')).includes('All›Jobs›NHSQ'), 'opened again: the folder you were in');
    await files(dp);
    await dp.click('.fb-crumb[data-folder=""]');
    await dp.click('.folder-item[data-folder="Jobs"] .fo-more');
    await dp.click('.menu [data-v="rename"]');
    await typeName('Projects');
    ok(await folderOf('OAC meeting #13') === 'Projects/NHSQ' && (await names()).join() === 'Personal,Projects', 'rename a folder: what’s in it goes with it');
    await dp.click('#sort-btn');
    await dp.click('.menu [data-v="flat"]');
    ok(await dp.isHidden('#folder-bar') && (await cards()).includes('OAC meeting #13'), 'Sort › every folder’s documents together');
    await dp.click('#sort-btn');
    await dp.click('.menu [data-v="flat"]');
    await dp.click('.folder-item[data-folder="Projects"] .fo-more');
    await dp.click('.menu [data-v="delete"]');
    ok((await dp.textContent('.dlg')).includes('1 document moves to the top of the list'), 'delete a folder: it says where its documents go');
    await dp.click('.dlg button[value="ok"]');
    await dp.waitForFunction(() => !document.querySelector('.folder-item[data-folder="Projects"]'));
    ok(await folderOf('OAC meeting #13') === '' && (await names()).join() === 'Personal', '…they’re at the top, and the folder’s gone');
    await dp.click('#toast button');
    ok(await folderOf('OAC meeting #13') === 'Projects/NHSQ' && (await names()).join() === 'Personal,Projects', 'Undo: the folder and its documents are back');
    const bk = await dp.evaluate(() => JSON.parse(localStorage.getItem('folders')));
    ok(bk.includes('Personal') && bk.includes('Projects/NHSQ'), 'folders kept, empty ones too');
  }
  await desk.close();
  ok(!(await page.isVisible('#add-file')), 'iPad: no File button (files can still be dropped, or added from ⋯)');
  }

  console.log('Focus music: YouTube in the corner');
  {
    const fp = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    fp.on('pageerror', (e) => errs.push(e.message));
    // a stand-in for YouTube's player: it says it's playing, and what
    await fp.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<body>video<script>
      addEventListener('message', (e) => { const d = JSON.parse(e.data);
        if (d.event === 'listening') parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { playerState: 1, videoData: { title: 'Deep Focus Music' } } }), '*');
        if (d.event === 'command') parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { playerState: d.func === 'pauseVideo' ? 2 : 1 } }), '*'); });</script></body>` }));
    await fp.goto(URL_);
    await fp.waitForSelector('#new-note');
    await fp.click('#app-menu');
    await fp.click('.menu [data-v="focus"]');
    await fp.waitForFunction(() => document.querySelector('.fx-title') && document.querySelector('.fx-title').textContent === 'Deep Focus Music', null, { timeout: 5000 }).catch(() => {});
    const src = await fp.getAttribute('#focus iframe', 'src');
    ok(src.startsWith('https://www.youtube-nocookie.com/embed/rFZHOHl-L8A?') && src.includes('loop=1'), '⋯ › 🎧 Focus music: the focus video plays in the corner, on a loop');
    ok((await fp.textContent('.fx-title')) === 'Deep Focus Music' && await fp.evaluate(() => document.querySelector('#focus').classList.contains('playing')), 'with its title, playing');
    await fp.click('.fx-play');
    await fp.waitForFunction(() => !document.querySelector('#focus').classList.contains('playing'));
    ok((await fp.textContent('.fx-play')) === '▶', '⏸ pauses it');
    await fp.click('.fx-play');
    await fp.click('.fx-size');
    await fp.waitForFunction(() => document.querySelector('.fx-frame').offsetHeight === 0, null, { timeout: 3000 }).catch(() => {});
    ok(await fp.evaluate(() => document.querySelector('.fx-frame').offsetHeight === 0 && document.querySelector('#focus iframe').src.includes('rFZHOHl-L8A')), '▾ folds it down to its bar: the sound goes on');
    await fp.click('#new-note');
    await fp.click('.menu [data-v="t:note"]').catch(() => {});
    if (await fp.isVisible('.info-dlg')) { await fp.fill('#info-title', 'Site walk'); await fp.click('.dlg button[value="ok"]'); await fp.waitForSelector('.info-dlg', { state: 'detached' }); }
    ok(await fp.isVisible('#focus') && (await fp.getAttribute('#focus iframe', 'src')) === src, 'it keeps playing from note to note');
    await fp.click('#focus-btn');
    await fp.click('.menu [data-v="add"]');
    await fp.fill('.dlg input[name="yt"]', 'https://youtu.be/jfKfPfyJRdk?si=x');
    await fp.click('.dlg button[value="ok"]');
    await fp.waitForFunction(() => document.querySelector('#focus iframe').src.includes('/embed/jfKfPfyJRdk'));
    await fp.click('#focus-btn');
    const kept = await fp.$$eval('.menu button', (x) => x.map((e) => e.textContent));
    ok(kept.some((t) => t.includes('Deep Focus Music')) && kept.length >= 3, '🎧 › another YouTube link: played, and the first one kept to go back to');
    await fp.click('.menu-scrim');
    await fp.click('.fx-close');
    ok(await fp.isHidden('#focus') && (await fp.getAttribute('#focus iframe', 'src')) === 'about:blank', '✕ stops it');
    const P = await fp.evaluate(async () => { const m = await import('./js/focus.js'); return [m.parseYouTube('https://www.youtube.com/watch?v=rFZHOHl-L8A&t=30'), m.parseYouTube('youtube.com/playlist?list=PL123abc'), m.parseYouTube('https://example.com/watch?v=rFZHOHl-L8A'), m.parseYouTube('https://www.youtube.com/live/jfKfPfyJRdk?feature=share')]; });
    ok(P[0].id === 'rFZHOHl-L8A' && P[1].list === 'PL123abc' && P[2] === null && P[3].id === 'jfKfPfyJRdk', 'links: watch, playlists, live; other sites aren’t taken');
    await fp.close();
  }

  console.log('The journal on the iPad: a big area to write in');
  {
    const jp = await ctx.newPage();
    jp.on('pageerror', (e) => errs.push(e.message));
    await jp.goto(URL_);
    await jp.waitForSelector('#new-note');
    await jp.click('#new-day');
    await jp.waitForSelector('.jn-today-pill');
    ok(await jp.isVisible('.jn-pad') && (await jp.evaluate(() => document.querySelector('.jn-pad').getBoundingClientRect().height)) >= 250, 'under the day’s lines, a big area to write in with the Pencil');
    const lines = () => jp.evaluate(() => window.__notesmith.current.items.map((x) => x.text).filter(Boolean));
    const before = (await lines()).length, its = (await jp.textContent('.jn-forb')).replace(/^🏗|▾/g, '').trim(), tag = ` [[${its}]]`;          // (the day is a project's: what's written is filed under it)
    await jp.fill('.jn-pad', 'Call the steel erector about the crane');
    await jp.press('.jn-pad', 'Enter');
    let l = await lines();
    ok(l.length === before + 1 && its && l[l.length - 1] === 'Call the steel erector about the crane' + tag && (await jp.inputValue('.jn-pad')) === '' &&
      await jp.evaluate(() => document.activeElement.classList.contains('jn-pad')), 'Return: it’s a line of the day, and the area is ready for the next');
    await jp.fill('.jn-pad', 'Review the logistics plan\nSend it to Arelis');
    await jp.click('.jn-padadd');
    l = await lines();
    ok(l.slice(-2).join('|') === `Review the logistics plan${tag}|Send it to Arelis${tag}`, '↵ Add: each line written is a line of the day');
    await jp.fill('.jn-pad', 'Order rebar');
    await jp.click('.jn-day');
    l = await lines();
    ok(l[l.length - 1] === 'Order rebar' + tag && (await jp.inputValue('.jn-pad')) === '', 'tapping anywhere else adds it too');
    ok(await jp.locator('.jn-item .jn-md', { hasText: 'Send it to Arelis' }).count() === 1, '(shown on the day)');
    await jp.close();
  }

  console.log('Recording sound');
  {
    const rb = await launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
    const rctx = await rb.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['microphone'] });
    const rp = await rctx.newPage();
    rp.on('pageerror', (e) => errs.push(e.message));
    await rp.goto(URL_);
    await rp.waitForSelector('#new-note');
    await rp.click('#new-note');
    await rp.click('.menu [data-v="t:note"]').catch(() => {});
    if (await rp.isVisible('.info-dlg')) { await rp.fill('#info-title', 'Site walk'); await rp.click('.dlg button[value="ok"]'); await rp.waitForSelector('.info-dlg', { state: 'detached' }); }
    await rp.click('#add-rec');
    await rp.waitForSelector('#rec-bar');
    await rp.waitForTimeout(2300);
    ok((await rp.textContent('#rec-bar .rec-time')) >= '0:02' && (await rp.textContent('#add-rec')).includes('0:0'), '🎙 Record: a bar with the time, and the button shows it too');
    await rp.click('#rec-bar .rec-pause');
    ok((await rp.textContent('#rec-bar .rec-what')) === 'Paused' && (await rp.textContent('#rec-bar .rec-pause')).includes('Resume'), '⏸ pauses it');
    await rp.click('#rec-bar .rec-pause');
    await rp.waitForTimeout(800);
    await rp.click('#rec-bar .rec-stop');
    await rp.waitForSelector('.blk-file[data-kind="audio"]', { timeout: 8000 }).catch(() => {});
    const nm = await rp.evaluate(() => (window.__notesmith.current.blocks.find((b) => b.type === 'file') || {}).name || '');
    ok(/^Site walk – recording \d{4}-\d\d-\d\d \d\d\.\d\d\.(m4a|weba)$/.test(nm) && await rp.locator('.blk-file[data-kind="audio"]').count() === 1 && await rp.isHidden('#rec-bar'),
      '■ Stop: the recording is on the page, as a sound file named for the note — ' + nm);
    await rp.waitForSelector('.blk-file[data-kind="audio"] audio', { timeout: 8000 }).catch(() => {});
    ok(await rp.locator('.blk-file[data-kind="audio"] audio').count() === 1, 'it plays there');
    // cut short: what was recorded is kept, and offered the next time
    await rp.click('#add-rec');
    await rp.waitForSelector('#rec-bar');
    await rp.waitForTimeout(2300);
    await rp.evaluate(() => dispatchEvent(new Event('pagehide')));
    await rp.waitForTimeout(500);
    await rp.reload();
    await rp.waitForSelector('#new-note');
    await rp.waitForFunction(() => /cut short/.test(document.querySelector('#toast').textContent), null, { timeout: 6000 }).catch(() => {});
    ok((await rp.textContent('#toast')).includes('A recording was cut short'), 'a recording cut short (the app closed): offered the next time');
    await rp.click('#toast button');
    await rp.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.blocks.filter((b) => b.type === 'file').length === 2, null, { timeout: 8000 }).catch(() => {});
    ok(await rp.evaluate(() => window.__notesmith.current && window.__notesmith.current.title === 'Site walk' && window.__notesmith.current.blocks.filter((b) => b.type === 'file').length === 2), 'Keep it: it goes on the page it was made for');
    // thrown away
    await rp.click('#add-rec');
    await rp.waitForSelector('#rec-bar');
    await rp.waitForTimeout(1200);
    await rp.click('#rec-bar .rec-x');
    await rp.click('.dlg button[value="ok"]');
    await rp.waitForSelector('#rec-bar', { state: 'detached' });
    await rp.waitForTimeout(500);
    ok(await rp.evaluate(() => window.__notesmith.current.blocks.filter((b) => b.type === 'file').length === 2), '✕ throws it away (asked first)');
    // on today's page, on an iPhone
    const ictx = await rb.newContext({ ...devices['iPhone 13'], permissions: ['microphone'] }), ip = await ictx.newPage(), lines = () => ip.evaluate(() => window.__notesmith.current.items.map((x) => x.text));
    ip.on('pageerror', (e) => errs.push(e.message));
    const record = async (ms = 1300) => { await ip.click('#rec-top'); await ip.waitForSelector('#rec-bar'); await ip.waitForTimeout(ms); await ip.click('#rec-bar .rec-stop'); await ip.waitForSelector('#rec-bar', { state: 'detached' }); };
    await ip.goto(URL_); await ip.waitForSelector('#new-day'); await ip.click('#new-day'); await ip.waitForSelector('.jn-today-pill');
    await record(2300); await ip.waitForSelector('.jn-sound audio[src]', { timeout: 8000 }).catch(() => {});
    let ls = await lines();
    ok(ls.length === 1 && /^\[Recording \d{1,2}:\d\d( [AP]M)? · 0:0[23]\]\(sound:f[\w-]+\)$/.test(ls[0]) && /^🎙 Recording/.test(await ip.textContent('.jn-sname')), '🎙 on today’s page: the recording is a line of the day, with the time and how long — ' + ls.join(' | '));
    ok(await ip.evaluate(async () => { const a = document.querySelector('.jn-sound audio'); a.muted = true; await a.play(); await new Promise((r) => setTimeout(r, 400)); return a.currentTime > 0; }), 'it plays there');
    ok(await ip.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'and it fits the phone');
    if (process.env.OUT) await ip.screenshot({ path: process.env.OUT + '/rec-day.png' });
    // notes written while it plays: it goes on playing
    await ip.evaluate(() => { const a = document.querySelector('.jn-sound audio'); a.loop = true; window.__a = a; return a.play(); });
    await ip.click('.jn-newline'); await ip.waitForSelector('.jn-ta'); await ip.keyboard.type('Pour moved to Friday'); await ip.click('.jn-day'); await ip.waitForTimeout(300);
    ok((await lines()).length === 2 && await ip.evaluate(() => window.__a.isConnected && !window.__a.paused), 'notes written while it plays: it goes on playing');
    await ip.click('.jn-sound audio', { position: { x: 5, y: 5 } }); ok(!(await ip.$('.jn-ta')), 'tapping the player doesn’t open its line for writing');
    await ip.evaluate(() => window.__a.pause());
    await record(); await ip.waitForFunction(() => document.querySelectorAll('.jn-sound audio[src]').length === 2, null, { timeout: 8000 }).catch(() => {});
    ls = await lines(); ok(ls.length === 3 && ls[1] === 'Pour moved to Friday' && /sound:/.test(ls[2]), 'another: on a line of its own, after the notes', ls);
    await ip.click('.jn-sound >> nth=1 >> .jn-smore'); await ip.click('.menu [data-v="name"]'); await ip.fill('#sound-name', 'Call with [Kim]'); await ip.click('.dlg button[value="ok"]'); await ip.waitForFunction(() => !document.querySelector('.dlg'));
    ok(/^\[Call with {1,2}Kim\]\(sound:/.test((await lines())[2]) && (await ip.locator('.jn-sname').nth(1).textContent()).startsWith('🎙 Call with'), '⋯ › Rename', await lines());
    await ip.click('.jn-sound >> nth=1 >> .jn-smore'); await ip.click('.menu [data-v="del"]'); await ip.waitForFunction(() => document.querySelectorAll('.jn-sound').length === 1);
    ok((await lines()).length === 2, '⋯ › Delete'); await ip.click('#toast button'); await ip.waitForFunction(() => document.querySelectorAll('.jn-sound').length === 2); ok((await lines()).length === 3, 'and Undo brings it back');
    await ip.evaluate(() => window.__notesmith.flush()); await ip.reload(); await ip.waitForFunction(() => document.querySelectorAll('.jn-sound audio[src]').length === 2, null, { timeout: 8000 }).catch(() => {});
    ok(await ip.locator('.jn-sound audio[src]').count() === 2, 'still there, and playing, after Notesmith is opened again');
    await ip.click('#rec-top'); await ip.waitForSelector('#rec-bar'); await ip.waitForTimeout(2300); await ip.evaluate(() => dispatchEvent(new Event('pagehide'))); await ip.waitForTimeout(400); await ip.reload();
    await ip.waitForFunction(() => /cut short/.test(document.querySelector('#toast').textContent), null, { timeout: 6000 }).catch(() => {}); await ip.click('#toast button'); await ip.waitForFunction(() => document.querySelectorAll('.jn-sound').length === 3, null, { timeout: 8000 }).catch(() => {});
    ok((await lines()).length === 4, 'one cut short: offered, and it goes on its day');
    await rb.close();
  }

  console.log('Action items: filtered by a column');
  {
    const fp = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    fp.on('pageerror', (e) => errs.push(e.message));
    await fp.goto(URL_);
    await fp.waitForSelector('#new-note');
    await fp.click('#new-note');
    await fp.click('.menu [data-v="t:meeting"]');
    await fp.waitForSelector('.info-dlg');
    await fp.fill('#info-project', 'Filter Job');
    await fp.fill('#info-title', 'Filter test');
    await fp.click('.dlg button[value="ok"]');
    await fp.waitForSelector('.info-dlg', { state: 'detached' });
    await fp.evaluate(() => {
      const n = window.__notesmith.current, A = (id, text, owner, due, status, seq) => ({ id, text, owner, created: '2026-12-01', due, status, done: status === 'closed', seq, note: id === 'f3' ? 'waiting on the crane' : '', nextAct: '', nextDue: '', nextOwner: '', files: [] });
      n.meeting.actions = [A('f1', 'Order rebar', 'Paul', '2020-01-02', 'open', 1), A('f2', 'Issue the logistics plan', 'Ana Ruiz', 'TBD', 'hold', 2),
        A('f3', 'Confirm the crane date', 'Paul, Ana Ruiz', '', 'open', 3), A('f4', 'Send the hardware schedule', 'Pat', '2099-01-01', 'closed', 4)];
    });
    await fp.evaluate(() => window.__notesmith.flush());
    const fid = await fp.evaluate(() => window.__notesmith.current.id);
    await fp.evaluate(() => { location.hash = ''; });
    await fp.waitForFunction(() => !window.__notesmith.current);
    await fp.evaluate((id) => { location.hash = '#/n/' + id; }, fid);
    await fp.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.meeting.actions.length === 4);
    if (!(await fp.isVisible('#note-actions'))) await fp.click('#ai-fold .aif-toggle');
    await fp.evaluate(() => { const b = [...document.querySelectorAll('#note-actions .ai-fh')]; if (!b.length) throw new Error('no filter buttons'); });
    const nums = () => fp.$$eval('#note-actions .ai-row .ai-text', (x) => x.map((e) => e.value));
    await fp.click('#note-actions .ai-fh[data-f="owner"]');
    const people = await fp.$$eval('.menu button', (x) => x.map((e) => e.textContent.trim()));
    ok(people.join() === '✓All,Ana Ruiz,Pat,Paul', 'Responsible party ▾: everyone on the items — ' + people.join(', '));
    await fp.click('.menu [data-v="owner:Paul"]');
    ok((await nums()).join() === 'Order rebar,Confirm the crane date' && (await fp.textContent('.ai-fbar')).includes('Showing 2 of 4'), 'filtered: only Paul’s (shared ones too), “Showing 2 of 4”');
    await fp.click('#note-actions .ai-fh[data-f="target"]');
    await fp.click('.menu [data-v="target:overdue"]');
    ok((await nums()).join() === 'Order rebar' && await fp.locator('.ai-fchip').count() === 2, 'Target ▾ Overdue, on top of it');
    await fp.click('.ai-fchip[data-clear="owner"]');
    ok((await nums()).join() === 'Order rebar', '✕ on a filter takes it off');
    await fp.click('.ai-fclear');
    ok((await nums()).length === 4 && await fp.locator('.ai-fbar').count() === 0, 'Clear filters: all of them again');
    await fp.click('#note-actions .ai-fh[data-f="item"]');
    await fp.click('.menu [data-v="status:hold"]');
    ok((await nums()).join() === 'Issue the logistics plan', 'Action item ▾: by status');
    await fp.click('#note-actions .ai-fh[data-f="item"]');
    await fp.click('.menu [data-v="status:"]');
    await fp.click('#note-actions .ai-fh[data-f="item"]');
    await fp.click('.menu [data-v="find"]');
    await fp.fill('.dlg input[name="q"]', 'crane');
    await fp.click('.dlg button[value="ok"]');
    await fp.waitForSelector('.ai-fchip[data-clear="q"]');
    ok((await nums()).join() === 'Confirm the crane date', '…or by words (in the item or its notes)');
    const saved = await fp.evaluate(() => window.__notesmith.current.meeting.actions.length);
    ok(saved === 4, 'nothing is changed: it’s only what’s shown');
    await fp.close();
  }

  console.log('Agenda topics: open or closed, and what was written under them before');
  {
    const tp = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    tp.on('pageerror', (e) => errs.push(e.message));
    await tp.goto(URL_);
    await tp.waitForSelector('#new-note');
    await tp.click('#new-note');
    await tp.click('.menu [data-v="t:agenda"]');
    await tp.waitForSelector('.info-dlg');
    await tp.fill('#info-project', 'Pier 9');
    await tp.fill('#info-series', 'Coordination');
    await tp.fill('#info-title', 'Coordination #1');
    await tp.click('.dlg button[value="ok"]');
    await tp.waitForSelector('.info-dlg', { state: 'detached' });
    const sec = (name) => tp.locator('.blk-text', { has: tp.locator('.tb-head-btn', { hasText: name }) });
    ok(await sec('Schedule').locator('.tb-state').textContent() === 'Open' && await tp.locator('.tb-pastbtn').count() === 0, 'each topic says it’s open (nothing before the first meeting)');
    await sec('Schedule').locator('.tb-ta').click();
    await tp.keyboard.type('Steel starts 1/5');
    await sec('Safety').locator('.tb-ta').click();
    await tp.keyboard.type('Fall protection at the roof edge');
    await sec('Safety').locator('.tb-state').click();
    ok(await sec('Safety').locator('.tb-state').textContent() === '✓ Closed' && await sec('Safety').evaluate((n) => n.classList.contains('closed')), 'tap Open: the topic is closed');
    const c1 = await tp.evaluate(() => window.__notesmith.current.blocks.find((b) => b.head === 'Safety').closed);
    ok(c1 === true, '(kept)');
    await tp.evaluate(() => window.__notesmith.flush());
    await tp.click('#note-menu');
    await tp.click('.menu [data-v="next-meeting"]');
    await tp.waitForFunction(() => /#2/.test(window.__notesmith.current.title || ''));
    const heads = await tp.$$eval('.tb-head-btn', (x) => x.map((e) => e.textContent));
    ok(!heads.includes('Safety') && heads.includes('Schedule'), 'the next meeting: the closed topic is left off — ' + heads.join(', '));
    ok((await sec('Schedule').locator('.tb-pastbtn').textContent()).includes('Earlier notes (1)'), 'a topic written under before: “Earlier notes (1)”');
    await sec('Schedule').locator('.tb-pastbtn').click();
    const past = await sec('Schedule').locator('.tb-past').textContent();
    ok(past.includes('#1') && past.includes('Steel starts 1/5'), 'dropped down: what was written under it, meeting by meeting');
    await sec('Schedule').locator('.tb-ta').click();
    await tp.keyboard.type('Steel moved to 1/12');
    await sec('Schedule').locator('.tb-pastbtn').click();
    ok(await sec('Schedule').locator('.tb-past').count() === 0, 'and folded up again');
    await tp.evaluate(() => window.__notesmith.flush());
    await tp.click('#note-menu');
    await tp.click('.menu [data-v="next-meeting"]');
    await tp.waitForFunction(() => /#3/.test(window.__notesmith.current.title || ''));
    // the page stays where it is when the earlier notes drop down (and fold up)
    await tp.setViewportSize({ width: 1280, height: 420 });
    await sec('Schedule').locator('.tb-ta').click();
    await tp.keyboard.press('End');
    const headTop = () => sec('Schedule').locator('.tb-head-btn').evaluate((x) => Math.round(x.getBoundingClientRect().top));
    await tp.evaluate(() => { const sc = document.querySelector('#note-scroll'), h = [...document.querySelectorAll('.tb-head-btn')].find((x) => x.textContent === 'Schedule'); sc.scrollTop += h.getBoundingClientRect().top - 250; });
    await tp.waitForTimeout(200);
    const t0 = await headTop(), s0 = await tp.evaluate(() => document.querySelector('#note-scroll').scrollTop);
    await sec('Schedule').locator('.tb-pastbtn').click();
    await tp.waitForTimeout(200);
    const t1 = await headTop();
    await sec('Schedule').locator('.tb-pastbtn').click();
    await tp.waitForTimeout(200);
    const t2 = await headTop();
    ok(s0 > 0 && Math.abs(t1 - t0) <= 1 && Math.abs(t2 - t0) <= 1, `the page doesn’t move when they drop down or fold up (heading at ${t0}, ${t1}, ${t2})`);
    await tp.setViewportSize({ width: 1280, height: 900 });
    await sec('Schedule').locator('.tb-pastbtn').click();
    const p3 = await sec('Schedule').locator('.tb-past .tp-e').allTextContents();
    ok(p3.length === 2 && p3[0].includes('#2') && p3[0].includes('1/12') && p3[1].includes('#1'), 'the latest first');
    const pastY = await sec('Schedule').evaluate((n) => n.querySelector('.tb-past').getBoundingClientRect().top > n.querySelector('.tb-ta').getBoundingClientRect().top);
    ok(pastY, 'under this meeting’s notes');
    await sec('Schedule').locator('.tb-ta').click();
    ok((await sec('Schedule').locator('.tb-ta').inputValue()) === '•\u00a0', 'a topic’s notes start with a bullet');
    await tp.keyboard.type('Steel on site 1/19');
    await tp.evaluate(() => window.__notesmith.flush());
    await sec('Schedule').locator('.tp-open').first().click();
    await tp.waitForFunction(() => /#2/.test(window.__notesmith.current.title || ''));
    ok(true, '“Open #2 →” goes to that meeting');
    await tp.click('#note-menu');
    await tp.click('.menu [data-v="next-meeting"]');
    await tp.waitForFunction(() => /#4/.test(window.__notesmith.current.title || ''));
    await sec('Schedule').locator('.tb-pastbtn').click();
    ok(await sec('Schedule').locator('.tp-e').count() === 2 && (await sec('Schedule').locator('.tp-foot').textContent()).includes('The last 2 of 3 meetings'), 'only the last two meetings under the heading');
    await sec('Schedule').locator('.tp-all').click();
    await tp.waitForSelector('.topic-dlg');
    const rec = await tp.$$eval('.topic-dlg .tl-e', (x) => x.map((e) => e.textContent));
    ok(rec.length === 4 && rec[0].includes('#4') && rec[1].includes('Steel on site 1/19') && rec[3].includes('Steel starts 1/5'), '☰ Every meeting on this topic: its whole record, the latest first');
    await tp.click('.topic-dlg button[value="cancel"]');
    await tp.click('#note-menu');
    await tp.click('.menu [data-v="series-log"]');
    await tp.waitForSelector('.series-dlg');
    const tl = await tp.$$eval('.sl-topics button', (x) => x.map((e) => e.textContent));
    ok(tl.some((t) => t.includes('Schedule') && t.includes('notes at 3 meetings')) && tl.some((t) => t.includes('Safety') && t.includes('closed at #1')), 'the series log lists every topic — ' + tl.join(' | '));
    await tp.click('.sl-topics button:has-text("Schedule")');
    await tp.waitForSelector('.topic-dlg');
    ok(await tp.locator('.topic-dlg .tl-e').count() === 4, 'each opens its record');
    await tp.click('.topic-dlg button[value="cancel"]');
    await tp.close();
  }

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
