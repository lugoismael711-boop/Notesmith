// The Windows program (Electron): files kept by where they are, opened in their own program, kept up to date,
// and minutes emailed with the files attached. Run: cd desktop && npm install; then xvfb-run node tests/program.test.js
const { _electron: electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.OUT || null;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) failed++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notesmith-program-'));
  const jobs = path.join(tmp, 'Jobs', 'Building B'), docs = path.join(tmp, 'Documents');
  fs.mkdirSync(path.join(jobs, 'RFIs'), { recursive: true });
  fs.mkdirSync(path.join(jobs, 'Schedule'), { recursive: true });
  fs.mkdirSync(docs, { recursive: true });
  const FX = path.join(ROOT, 'tests', 'fixtures');
  const xlsx = path.join(jobs, 'RFIs', 'RFI log.xlsx'), docx = path.join(jobs, 'RFIs', 'RFI 104 - Roof drain.docx');
  const csv = path.join(jobs, 'Schedule', '3-week lookahead.csv'), moved = path.join(jobs, 'Schedule', 'Lookahead (rev 2).csv');
  fs.copyFileSync(path.join(FX, 'log.xlsx'), xlsx);
  fs.copyFileSync(path.join(FX, 'rfi.docx'), docx);
  fs.writeFileSync(csv, 'Activity,Start\nL4 embeds,12/10\n');

  const app = await electron.launch({
    executablePath: require(path.join(ROOT, 'desktop', 'node_modules', 'electron')),
    args: [path.join(ROOT, 'desktop'), '--no-sandbox'],
    env: { ...process.env, NOTESMITH_DATA: path.join(tmp, 'data'), NOTESMITH_NO_OUTLOOK: '1' },
  });
  // stand-ins for what needs a person or another program: the pickers, opening a file, showing it in its folder
  await app.evaluate(({ app: a, dialog, shell }, d) => {
    a.setPath('documents', d);
    global.__opened = []; global.__shown = []; global.__pick = []; global.__saveTo = '';
    shell.openPath = async (p) => { global.__opened.push(p); return ''; };
    shell.showItemInFolder = (p) => { global.__shown.push(p); };
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: global.__pick });
    dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: global.__saveTo || (o && o.defaultPath) });
  }, docs);
  const main = (fn, arg) => app.evaluate(fn, arg);
  const page = await app.firstWindow();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.waitForSelector('#new-note');
  await page.setViewportSize({ width: 1400, height: 1000 }).catch(() => {});

  console.log('The program');
  ok(page.url().startsWith('app://notesmith/'), 'the app, from inside the program: ' + page.url());
  ok(await page.evaluate(() => document.documentElement.classList.contains('program') && document.documentElement.classList.contains('desktop')), 'program and computer modes');
  ok(await page.evaluate(() => !navigator.serviceWorker.controller), 'no web cache: the program updates itself');

  console.log('An agenda, and files by where they are');
  await page.click('#new-note');
  await page.click('.menu [data-v="t:agenda"]');
  await page.waitForSelector('.info-dlg');
  await page.fill('#info-title', 'OAC Meeting #14');
  await page.fill('#info-project', 'Building B');
  await page.fill('#info-when', '2026-12-10T10:00');
  await page.click('.dlg button[value="ok"]');
  await page.waitForSelector('.info-dlg', { state: 'detached' });

  // a file dragged from a folder: the drop knows where it is (the file comes from a real file input here)
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'fx'; i.hidden = true; document.body.append(i); });
  await page.setInputFiles('#fx', [xlsx, docx]);
  ok(await page.evaluate(() => window.notesmithDesktop.pathOf(document.querySelector('#fx').files[0])) === xlsx, 'a dropped file: where it is on the computer');
  const at = await page.evaluate(() => {
    const n = [...document.querySelectorAll('.tb-head-btn')].find((x) => x.textContent.includes('RFIs')).closest('.blk');
    n.scrollIntoView({ block: 'center' });
    const b = n.getBoundingClientRect();
    return { x: b.left + 200, y: b.top + b.height * 0.75 };
  });
  await page.evaluate(({ x, y }) => {
    const dt = new DataTransfer();
    for (const f of document.querySelector('#fx').files) dt.items.add(f);
    const t = document.elementFromPoint(x, y);
    for (const type of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
  }, at);
  await page.waitForFunction(() => document.querySelectorAll('.blk-file').length === 2, null, { timeout: 5000 });
  ok(await page.evaluate(() => [...document.querySelectorAll('.blk-file')].every((n) => n.dataset.view === 'name')), 'folded: just the name and where it is');
  for (const k of ['sheet', 'doc']) await page.click(`.blk-file[data-kind="${k}"] .fl-toggle`);
  await page.waitForSelector('.blk-file[data-kind="sheet"] .xl-grid', { timeout: 5000 });
  const recs = await page.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); });
    const st = [...db.objectStoreNames].find((n) => /media/.test(n));
    return new Promise((res) => { const q = db.transaction(st).objectStore(st).getAll(); q.onsuccess = () => res(q.result.map((r) => ({ path: r.path, blob: !!r.blob, handle: !!r.handle }))); });
  });
  ok(recs.length === 2 && recs.every((r) => r.path && !r.blob && !r.handle), 'kept by where it is, not copied: ' + JSON.stringify(recs.map((r) => r.path)));
  const where = await page.$$eval('.blk-file .fl-path', (b) => b.map((x) => x.textContent));
  ok(where[0] === xlsx && where[1] === docx, 'each says where it is');
  ok((await page.textContent('.blk-file[data-kind="sheet"] .fl-meta')).startsWith('Live · saved'), 'live: ' + (await page.textContent('.blk-file[data-kind="sheet"] .fl-meta')));
  ok(await page.evaluate(() => document.querySelector('.blk-file[data-kind="doc"] .fl-name').title === 'Open in Word'), 'its name: Open in Word');

  console.log('Open it in its program, save it there');
  await page.click('.blk-file[data-kind="sheet"] .fl-name');
  await wait(300);
  ok((await main(() => global.__opened)).includes(xlsx), 'the name opens the file itself, in Excel');
  await page.click('.blk-file[data-kind="doc"] .fl-path');
  await wait(200);
  ok((await main(() => global.__shown)).includes(docx), 'where it is: shows it in its folder');
  // Word saves the file anew (a different version on disk): the page shows it in a moment
  const t0 = Date.now();
  fs.copyFileSync(path.join(ROOT, 'tests', 'fixtures', 'log.xlsx'), xlsx + '.tmp');
  const buf = fs.readFileSync(xlsx + '.tmp');
  fs.unlinkSync(xlsx);                          // gone for a moment, as when Excel saves
  await wait(500);
  fs.writeFileSync(xlsx, Buffer.concat([buf]));
  fs.utimesSync(xlsx, new Date(), new Date(Date.now() + 5000));
  fs.unlinkSync(xlsx + '.tmp');
  await page.waitForFunction(() => /^Updated/.test(document.querySelector('.blk-file[data-kind="sheet"] .fl-meta').textContent), null, { timeout: 6000 }).catch(() => {});
  ok(/^Updated/.test(await page.textContent('.blk-file[data-kind="sheet"] .fl-meta')), `saved in Excel: the page shows the new version (${Date.now() - t0} ms)`);
  ok(!(await page.isVisible('.blk-file[data-kind="sheet"] .fl-ask')), 'no “can’t find it” while it was being saved');

  console.log('Picked with 📎 File, then moved');
  await main((_e, p) => { global.__pick = p; }, [csv]);
  await page.click('#add-file');
  await page.waitForFunction(() => document.querySelectorAll('.blk-file').length === 3, null, { timeout: 5000 });
  await page.click('.blk-file[data-kind="csv"] .fl-toggle');
  await page.waitForSelector('.blk-file[data-kind="csv"] table', { timeout: 5000 });
  ok((await page.textContent('.blk-file[data-kind="csv"] .fl-path')) === csv, 'picked: kept by where it is');
  fs.writeFileSync(csv, 'Activity,Start\nL4 embeds,12/10\nCurtain wall east,12/14\n');
  await page.waitForFunction(() => document.querySelector('.blk-file[data-kind="csv"] table').textContent.includes('Curtain wall'), null, { timeout: 5000 }).catch(() => {});
  ok(await page.evaluate(() => document.querySelector('.blk-file[data-kind="csv"] table').textContent.includes('Curtain wall')), 'changed: shown');
  fs.renameSync(csv, moved);
  await page.waitForFunction(() => !document.querySelector('.blk-file[data-kind="csv"] .fl-ask').hidden, null, { timeout: 9000 }).catch(() => {});
  ok((await page.textContent('.blk-file[data-kind="csv"] .fl-ask')).includes('Can’t find this file where it was'), 'renamed: it says so, with Find it…');
  await main((_e, p) => { global.__pick = p; }, [moved]);
  await page.click('.blk-file[data-kind="csv"] .fl-find');
  await page.waitForFunction((m) => [...document.querySelectorAll('.blk-file .fl-path')].some((x) => x.textContent === m), moved, { timeout: 5000 }).catch(() => {});
  ok(await page.evaluate((m) => [...document.querySelectorAll('.blk-file .fl-path')].some((x) => x.textContent === m), moved), 'found again: linked to where it is now');
  await page.click('.blk-file[data-kind="csv"] .blk-more');
  const items = await page.$$eval('.menu button', (b) => b.map((x) => x.textContent.trim()));
  ok(items[0] === '↗ Open in Excel' && items.includes('📂 Show in its folder') && items.includes('⧉ Copy where it is'), 'its ⋯ menu: ' + items.slice(0, 4).join(' | '));
  await page.click('.menu-scrim');
  if (OUT) { await page.evaluate(() => { for (const e of document.querySelectorAll('*')) if (e.scrollTop) e.scrollTop = 0; }); await page.screenshot({ path: path.join(OUT, 'program-agenda.png') }); }

  console.log('After the meeting: minutes, emailed with the files');
  await page.click('#note-menu');
  await page.click('.menu [data-v="to-minutes"]');
  await page.click('#note-menu');
  const nm = await page.$$eval('.menu button', (b) => b.map((x) => x.textContent.trim()));
  ok(nm.includes('✉ Email the minutes, with their files…') && nm.includes('⇩ Save as a PDF…'), 'the note menu: Email the minutes, Save as a PDF');
  await page.click('.menu [data-v="email"]');
  await page.waitForFunction(() => /email/i.test(document.querySelector('#toast').textContent) && !/Making/.test(document.querySelector('#toast').textContent), null, { timeout: 20000 }).catch(() => {});
  console.log('    toast:', await page.textContent('#toast'));
  const outDir = path.join(docs, 'Notesmith', 'Minutes');
  const made = fs.existsSync(outDir) ? fs.readdirSync(outDir) : [];
  console.log('    made:', made.join(' | '));
  const pdf = made.find((f) => f.endsWith('.pdf')), eml = made.find((f) => f.endsWith('.eml'));
  ok(pdf && fs.readFileSync(path.join(outDir, pdf)).subarray(0, 5).toString() === '%PDF-', 'the minutes, as a PDF: ' + pdf);
  const mail = eml ? fs.readFileSync(path.join(outDir, eml), 'latin1') : '';
  const attached = (mail.match(/Content-Disposition: attachment/g) || []).length;
  ok(/^X-Unsent: 1/.test(mail) && attached === 4, `an email to send, with the PDF and the 3 files attached (${attached})`);
  ok((await main(() => global.__opened)).some((p) => p.endsWith('.eml')), 'opened in the email program (Outlook is used first, where it’s there)');
  ok(mail.includes(Buffer.from(fs.readFileSync(moved)).toString('base64').slice(0, 20)), 'the files as they are now');

  console.log('Save as a PDF, back up');
  await main((_e, p) => { global.__saveTo = p; }, path.join(docs, 'saved.pdf'));
  await page.click('#note-menu');
  await page.click('.menu [data-v="pdf"]');
  await page.waitForFunction(() => /PDF/.test(document.querySelector('#toast').textContent), null, { timeout: 15000 }).catch(() => {});
  ok(fs.existsSync(path.join(docs, 'saved.pdf')) && fs.readFileSync(path.join(docs, 'saved.pdf')).subarray(0, 4).toString() === '%PDF', 'Save as a PDF: where you pick');
  {
    const { PDFDocument, PDFName, PDFDict, PDFArray } = require(path.join(ROOT, 'desktop', 'node_modules', 'pdf-lib'));
    const doc = await PDFDocument.load(fs.readFileSync(path.join(docs, 'saved.pdf')));
    const uris = [], clips = [];
    for (const pg of doc.getPages()) {
      const an = pg.node.lookup(PDFName.of('Annots'), PDFArray);
      for (let k = 0; an && k < an.size(); k++) {
        const a = an.lookup(k, PDFDict), st = a.lookup(PDFName.of('Subtype')).toString();
        if (st === '/Link') { const u = a.lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('URI')); uris.push(decodeURIComponent((u.decodeText ? u.decodeText() : String(u)).replace(/^file:\/\//, ''))); }
        if (st === '/FileAttachment') clips.push(a.lookup(PDFName.of('FS'), PDFDict).lookup(PDFName.of('UF')).decodeText());
      }
    }
    const names = doc.catalog.lookup(PDFName.of('Names'), PDFDict).lookup(PDFName.of('EmbeddedFiles'), PDFDict).lookup(PDFName.of('Names'), PDFArray);
    console.log('    links:', uris.join(' | '));
    ok([xlsx, docx, moved].every((p) => uris.includes(p)) && uris.includes(path.dirname(xlsx)), 'in the PDF: each file’s name links to the file, and the line under it to its folder');
    ok(clips.length === 3 && clips.includes('RFI log.xlsx') && names.size() === 6, 'and a copy of each file kept in the PDF (📎 opens it; the attachments list has them)');
    ok(!uris.some((u) => /notesmith\.attach/.test(u)), 'no placeholder links left');
  }
  await main((_e, p) => { global.__saveTo = p; }, path.join(docs, 'backup.json'));
  await page.click('#app-menu');
  await page.click('.menu [data-v="backup"]');
  await page.waitForFunction(() => /Backed up/.test(document.querySelector('#toast').textContent), null, { timeout: 10000 }).catch(() => {});
  const bk = fs.existsSync(path.join(docs, 'backup.json')) ? JSON.parse(fs.readFileSync(path.join(docs, 'backup.json'), 'utf8')) : { media: [] };
  ok(bk.media.length === 3 && bk.media.every((m) => m.path && m.data === null), 'a backup: where each file is (not the file)');

  console.log(errs.length ? 'Page errors:\n' + errs.join('\n') : 'No page errors');
  ok(!errs.length, 'no errors');
  await app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
