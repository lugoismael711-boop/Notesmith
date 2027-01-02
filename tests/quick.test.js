// A quick note from any program (the Windows program, desktop/quick.js): the box, and the line on Today. The shortcut itself
// can't be pressed here (it's the computer's), so the box is opened the way the shortcut does.
// Run: cd desktop && npm install; then xvfb-run node tests/quick.test.js
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), OUT = process.env.OUT;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 700))); if (!c) failed++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notesmith-quick-')), env = { ...process.env, NOTESMITH_DATA: path.join(tmp, 'data'), NOTESMITH_NO_OUTLOOK: '1' };
  const open = async () => { const app = await electron.launch({ executablePath: require(path.join(ROOT, 'desktop', 'node_modules', 'electron')), args: [path.join(ROOT, 'desktop'), '--no-sandbox'], env }), page = await app.firstWindow(); page.setDefaultTimeout(10000); await page.waitForFunction(() => window.__notesmith); return { app, page }; };
  let { app, page } = await open(); const errs = []; page.on('pageerror', (e) => errs.push(e.stack));
  await page.evaluate(async () => {
    const at = new Date().toISOString(), notes = ['Maple St', 'Pier 9'].map((project, i) => ({ id: 'n' + i, type: 'note', title: 'About ' + project, project, created: at, updated: at, blocks: [{ id: 'b' + i, type: 'text', text: 'x' }] }));
    const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); await new Promise((res) => { tx.oncomplete = res; }); db.close();
    localStorage.setItem('backupRemind', 'off'); location.hash = '#/p/Maple%20St'; location.reload();
  });
  await page.waitForSelector('.pp-top');
  const box = async () => { const was = app.windows().find((w) => /quick\.html/.test(w.url())); await app.evaluate(({ app: a }) => a.emit('quick-note')); const w = was || await app.waitForEvent('window'); await w.waitForFunction(() => window.quick && document.getElementById('proj').textContent); await wait(150); return w; };
  const shown = () => app.evaluate(({ BrowserWindow: B }) => B.getAllWindows().filter((w) => w.isVisible()).map((w) => w.getTitle())), today = () => page.evaluate(() => { const n = window.__notesmith.notes.find((x) => x.type === 'journal' && x.day === new Date().toLocaleDateString('en-CA')); return n ? n.items.map((x) => x.text) : []; });

  console.log('The box');
  ok(await app.evaluate(({ globalShortcut: g }) => g.isRegistered('Ctrl+Alt+N')), 'Ctrl+Alt+N is Notesmith’s, in any program');
  let b = await box(); b.setDefaultTimeout(5000); ok((await shown()).includes('Notesmith: quick note') && (await b.textContent('#proj')) === '🏗 Maple St ▾' && await b.evaluate(() => document.activeElement.id === 'line'), 'it opens on the project you were last in, ready to type', [await shown(), await b.textContent('#proj')]);
  if (OUT) await b.screenshot({ path: OUT + '/quick.png' });
  await b.fill('#line', 'Dana wants the door swing flipped'); await b.press('#line', 'Enter'); await b.waitForFunction(() => /✓/.test(document.getElementById('say').textContent));
  ok((await b.textContent('#say')) === '✓ It’s on Today, Maple St' && JSON.stringify(await today()).includes('"Dana wants the door swing flipped [[Maple St]]"'), 'Enter: it’s on Today, filed under it', [await b.textContent('#say'), await today()]);
  await wait(1000); ok(!(await shown()).includes('Notesmith: quick note'), 'and the box goes away by itself');
  b = await box(); ok((await b.inputValue('#line')) === '', 'empty the next time'); await b.click('#proj'); await wait(150); if (OUT) await b.screenshot({ path: OUT + '/quick-list.png' });
  ok((await b.$$eval('#list button', (l) => l.map((x) => x.textContent))).join() === 'Maple St,Pier 9,No project' && await b.evaluate(() => { const r = document.getElementById('list').getBoundingClientRect(); return r.bottom <= innerHeight; }), 'another project, from a list that fits', await b.evaluate(() => [document.getElementById('list').getBoundingClientRect().bottom, innerHeight]));
  await b.press('#list button:nth-child(1)', 'ArrowDown'); await b.keyboard.press('Enter'); await b.fill('#line', 'Order anchors'); await b.check('#task'); await b.press('#line', 'Enter'); await wait(1300);
  ok((await today()).includes('TODO Order anchors [[Pier 9]]'), 'a task, for the other one', await today());
  b = await box(); await b.fill('#line', 'Half a thought'); await app.evaluate(({ app: a }) => a.emit('quick-note')); await wait(200); ok(!(await shown()).includes('Notesmith: quick note'), 'the shortcut again puts it away'); b = await box(); ok((await b.inputValue('#line')) === 'Half a thought', 'with what was typed kept'); await b.press('#line', 'Escape'); await wait(150); b = await box(); ok((await b.inputValue('#line')) === '', 'Esc: it’s let go'); await b.press('#line', 'Escape');

  console.log('While Today is open, and being written on');
  await page.evaluate(() => { document.querySelector('#new-day').click(); }); await page.waitForSelector('.jn-item'); await page.click('.jn-item >> nth=0'); await page.keyboard.press('End'); await page.keyboard.type(', by Friday');
  b = await box(); await b.fill('#line', 'Came in meanwhile'); await b.press('#line', 'Enter'); await wait(1200);
  const t = await today(); ok(t.includes('Dana wants the door swing flipped, by Friday [[Maple St]]') && t.includes('Came in meanwhile [[Maple St]]') && /Came in meanwhile/.test(await page.textContent('.jn-items')), 'both are there', t);

  console.log('Its settings');
  ok(/Ctrl\+Alt\+N a quick note from any program/.test(await page.textContent('.jn-help')), 'the shortcut is said under Today', await page.textContent('.jn-help'));
  await page.keyboard.press('Escape'); await page.click('#app-menu'); await page.click('.menu [data-v="quick"]'); await page.waitForSelector('.qn-dlg'); if (OUT) await page.screenshot({ path: OUT + '/quick-set.png' });
  await page.click('.qn-keys [data-key="Ctrl+Alt+Q"]'); await wait(200); ok(await app.evaluate(({ globalShortcut: g }) => g.isRegistered('Ctrl+Alt+Q') && !g.isRegistered('Ctrl+Alt+N')), 'another shortcut');
  await page.check('.qn-stay input'); await wait(300); await page.click('.qn-dlg button[value="ok"]');
  await app.evaluate(({ BrowserWindow: B }) => B.getAllWindows().find((w) => w.getTitle() !== 'Notesmith: quick note').close()); await wait(400);
  ok((await shown()).length === 0, 'closed, with “Also when Notesmith is closed”: out of sight, still there');
  b = await box(); await b.fill('#line', 'With the window closed'); await b.press('#line', 'Enter'); await wait(1300); ok((await today()).includes('With the window closed [[Maple St]]'), 'and a quick note works', await today());
  await app.evaluate(({ app: a }) => { a.emit('second-instance'); }); await wait(300); ok((await shown()).join() === 'Notesmith' || (await shown()).length === 1, 'started again: its window comes up', await shown());
  ok(!errs.length, 'no errors', errs);
  await app.close(); ({ app, page } = await open());
  ok(await app.evaluate(({ globalShortcut: g }) => g.isRegistered('Ctrl+Alt+Q')) && (await today()).length >= 5, 'the next time: the same shortcut, and every line kept', await today());
  await app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
