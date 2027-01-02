// The Windows program (Electron): files kept by where they are, opened in their own program, kept up to date,
// and minutes emailed with the files attached. Run: cd desktop && npm install; then xvfb-run node tests/program.test.js
const { _electron: electron } = require('playwright');
const msmock = require('./msmock'), gmock = require('./gmock');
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

  const ms = await msmock.start(), g = await gmock.start();
  const app = await electron.launch({
    executablePath: require(path.join(ROOT, 'desktop', 'node_modules', 'electron')),
    args: [path.join(ROOT, 'desktop'), '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    env: { ...process.env, NOTESMITH_DATA: path.join(tmp, 'data'), NOTESMITH_NO_OUTLOOK: '1', NOTESMITH_MS_MOCK: ms.url, NOTESMITH_G_MOCK: g.url },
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
  await page.click('.menu [data-v="email"]', { trial: true });
  await page.evaluate(() => { const n = window.__notesmith.current; n.meeting = { ...n.meeting, attendees: [...(n.meeting.attendees || []), { name: 'Dana Cole', company: 'Architect' }, { name: 'No Address', company: '' }] }; localStorage.setItem('contacts', JSON.stringify({ 'dana cole': { name: 'Dana Cole', email: 'dana@studio.test', also: '' } })); });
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
  ok(/^To: dana@studio\.test\r?$/m.test(mail), 'addressed to those who came, where there’s an address', mail.slice(0, 200));
  ok((await main(() => global.__opened)).some((p) => p.endsWith('.eml')), 'opened in the email program (Outlook is used first, where it’s there)');
  ok(mail.includes(Buffer.from(fs.readFileSync(moved)).toString('base64').slice(0, 20)), 'the files as they are now');

  console.log('On the computer’s calendar');
  {
    const how = await page.evaluate(() => window.notesmithDesktop.calendar('OAC meeting #15, Maple St', 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n')), at = (await main(() => global.__opened)).find((p) => p.endsWith('.ics'));
    ok(how === 'open' && /OAC meeting #15, Maple St\.ics$/.test(at) && fs.readFileSync(at, 'utf8').startsWith('BEGIN:VCALENDAR'), 'the event, opened in the program Windows uses for calendars', [how, at]);
  }

  console.log('Waiting on others: a follow-up, drafted');
  {
    await app.evaluate(({ shell }) => { global.__links = []; shell.openExternal = async (u) => { global.__links.push(u); }; });
    const send = (o) => page.evaluate((o) => window.notesmithDesktop.draft(o), o), r1 = await send({ to: 'maria@example.com; tom@example.com', subject: 'Open items: Maple St', html: '<p>x</p>', text: 'Hi Maria,\n\n• 1.01 Cut sheets' });
    const link = (await main(() => global.__links))[0] || '';
    ok(r1.how === 'mail' && link === `mailto:maria@example.com,tom@example.com?subject=${encodeURIComponent('Open items: Maple St')}&body=${encodeURIComponent('Hi Maria,\r\n\r\n• 1.01 Cut sheets')}`, 'no Outlook there: a new email in the computer’s email program, filled in (Outlook is used first, where it’s there)');
    const r2 = await send({ to: 'maria@example.com; tom@example.com', subject: 'A long one', html: '<ul><li>1.01 Cut sheets</li></ul>', text: 'x'.repeat(3000) }), file = r2.eml && fs.readFileSync(r2.eml, 'latin1');
    ok(r2.how === 'eml' && /^X-Unsent: 1\r\nTo: maria@example\.com, tom@example\.com\r\n/.test(file) && file.includes(Buffer.from('<ul><li>1.01 Cut sheets</li></ul>').toString('base64')) && (await main(() => global.__links)).length === 1, 'too long for a link: a draft email file, addressed');
  }

  console.log('A file attached to an action item: what was provided');
  const proof = path.join(jobs, 'RFIs', 'Door hardware transmittal.pdf');
  fs.copyFileSync(path.join(FX, 'plan.pdf'), proof);
  if (!(await page.isVisible('#note-actions'))) await page.click('#ai-fold .aif-toggle');
  await page.click('#note-actions .ai-add');
  await page.keyboard.type('Issue the door hardware schedule');
  await page.click('#note-actions .ai-row >> nth=-1 >> .ai-notes-btn');
  await main((_e, p) => { global.__pick = p; }, [proof]);
  await page.click('#note-actions .ai-row >> nth=-1 >> .ai-attach');
  await page.waitForSelector('#note-actions .ai-file', { timeout: 5000 }).catch(() => {});
  ok((await page.textContent('#note-actions .ai-row >> nth=-1 >> .ai-files')).includes('Door hardware transmittal.pdf'), '📎 Attach… under the notes: kept by where it is');
  await page.click('#note-actions .ai-fopen');
  await wait(200);
  ok((await main(() => global.__opened)).includes(proof), 'its name opens it');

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
        const act = st === '/Link' && a.lookup(PDFName.of('A'), PDFDict), js = act && act.lookup(PDFName.of('JS'));
        if (js) { const m = /cName: "([^"]+)"/.exec(js.decodeText ? js.decodeText() : String(js)); if (m) clips.push(m[1]); }
        else if (st === '/Link') { const u = act.lookup(PDFName.of('URI')); uris.push(decodeURIComponent((u.decodeText ? u.decodeText() : String(u)).replace(/^file:\/\//, ''))); }
        if (st === '/FileAttachment') clips.push('(drawn by the viewer) ' + a.lookup(PDFName.of('FS'), PDFDict).lookup(PDFName.of('UF')).decodeText());
      }
    }
    const names = doc.catalog.lookup(PDFName.of('Names'), PDFDict).lookup(PDFName.of('EmbeddedFiles'), PDFDict).lookup(PDFName.of('Names'), PDFArray);
    console.log('    links:', uris.join(' | '));
    if (OUT) fs.copyFileSync(path.join(docs, 'saved.pdf'), path.join(OUT, 'program-minutes.pdf'));
    const sz = doc.getPages()[0].getSize();
    ok(sz.width === 792 && sz.height === 612, `the minutes are landscape Letter (${sz.width} × ${sz.height})`);
    ok(fs.readFileSync(path.join(docs, 'saved.pdf')).length > 0 && !uris.some((u) => u.startsWith('C:') || /RFIs/.test(u)), 'no links to files on this computer (they’d go nowhere for whoever gets it)');
    ok(clips.length === 4 && clips.includes('RFI log.xlsx') && clips.includes('Door hardware transmittal.pdf') && names.size() === 8, 'a copy of each file kept in the PDF, the action item’s too: its card opens it (Acrobat, Bluebeam), nothing drawn over it, and the attachments list has them — ' + clips.join(' | '));
    ok(!uris.some((u) => /notesmith\.attach/.test(u)), 'no placeholder links left');
  }
  console.log('Recording sound: saved in Documents › Notesmith › Recordings');
  {
    const before = await page.evaluate(() => window.__notesmith.current.blocks.filter((b) => b.type === 'file').length);
    await page.click('#add-rec');
    await page.waitForSelector('#rec-bar', { timeout: 8000 }).catch(() => {});
    ok(await page.isVisible('#rec-bar'), 'the microphone records (a bar with the time)');
    await wait(2200);
    await page.click('#rec-bar .rec-stop');
    await page.waitForFunction((k) => window.__notesmith.current.blocks.filter((b) => b.type === 'file').length === k + 1, before, { timeout: 10000 }).catch(() => {});
    const dir = path.join(docs, 'Notesmith', 'Recordings'), made = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const b = await page.evaluate(() => window.__notesmith.current.blocks.filter((x) => x.type === 'file').pop());
    ok(made.length === 1 && /recording .*\.(m4a|weba)$/.test(made[0]) && fs.statSync(path.join(dir, made[0])).size > 1000 && b && b.name === made[0],
      'stopped: a sound file in Documents › Notesmith › Recordings, linked on the page — ' + made.join(', '));
    await page.waitForSelector('.blk-file[data-kind="audio"] .fl-path', { timeout: 8000 }).catch(() => {});          // (read from the file's record, a moment later)
    ok(await page.locator('.blk-file[data-kind="audio"] .fl-path').count() > 0 && (await page.locator('.blk-file[data-kind="audio"] .fl-path').last().textContent()).includes('Recordings'), 'it shows where it is, like any file');
  }
  console.log('The journal: links to files and folders, and sync');
  {
    await page.click('#new-day');
    await page.waitForSelector('.jn-today-pill');
    const its = (await page.textContent('.jn-forb')).replace(/🏗|▾/g, '').trim(), tag = ` [[${its}]]`;          // (the day is for the project last opened: its lines are filed under it)
    await page.click('.jn-items .jn-item');
    await page.waitForSelector('.jn-ta');
    await page.keyboard.type('RFIs for the OAC: ');
    await page.setInputFiles('#fx', [xlsx, docx]);
    const at = await page.evaluate(() => { const b = document.querySelector('.jn-items .jn-item').getBoundingClientRect(); return { x: b.left + 100, y: b.top + b.height / 2 }; });
    await page.evaluate(({ x, y }) => {
      const dt = new DataTransfer();
      for (const f of document.querySelector('#fx').files) dt.items.add(f);
      const t = document.elementFromPoint(x, y);
      for (const type of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    }, at);
    await page.keyboard.press('Escape');
    const text = await page.evaluate(() => window.__notesmith.current.items[0].text);
    ok(/^RFIs for the OAC: \[RFI log\.xlsx\]\(file:\/\/\/.+RFI%20log\.xlsx\) \[RFI 104 - Roof drain\.docx\]\(file:/.test(text) && its && text.endsWith(tag), 'files dropped on the line being written: links to them, by name');
    ok(await page.evaluate(() => [...document.querySelectorAll('.jn-file')].map((a) => a.textContent).join('|')) === '📊RFI log.xlsx|📄RFI 104 - Roof drain.docx', 'shown as links, with what kind of file');
    await main(() => { global.__opened = []; global.__shown = []; });
    await page.click('.jn-file >> nth=0');
    await page.click('.jn-file >> nth=1', { modifiers: ['Shift'] });
    let o = await main(() => [global.__opened, global.__shown]);
    ok(o[0].join() === xlsx && o[1].join() === docx, 'click: opens in its own program (Excel); Shift+click: shows it in its folder');
    // a folder
    const folderURL = 'file://' + jobs.split('/').map(encodeURIComponent).join('/') + '/';
    await page.click('.jn-items .jn-item .jn-md', { position: { x: 5, y: 5 } }).catch(() => {});
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type(`Drawings: [Building B](${folderURL})`);
    await page.keyboard.press('Escape');
    await main(() => { global.__opened = []; });
    ok((await page.textContent('.jn-items .jn-item:nth-child(2) .jn-file')).startsWith('📁'), 'a link to a folder: 📁');
    await page.click('.jn-items .jn-item:nth-child(2) .jn-file');
    o = await main(() => global.__opened);
    ok(o.join() === jobs, 'click it: the folder opens (in File Explorer)');
    const gone = path.join(jobs, 'Old lookahead.csv');
    await page.click('.jn-items .jn-item:nth-child(2) .jn-md', { position: { x: 3, y: 3 } }).catch(() => {});
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type(`Old: [lookahead](file://${gone.split('/').map(encodeURIComponent).join('/')})`);
    await page.keyboard.press('Escape');
    await page.click('.jn-items .jn-item:nth-child(3) .jn-file');
    await page.waitForFunction(() => /isn’t there any more/.test(document.querySelector('#toast').textContent));
    ok(true, 'a file that was moved or deleted: says so');

    // sync: sign in (the computer's browser, back to the program)
    await page.evaluate(() => { localStorage.setItem('cloud', 'ms'); localStorage.setItem('msClientId', '00000000-1111-2222-3333-444444444444'); });
    await page.click('.jn-sync');
    await page.click('.dlg button[value="ok"]');
    await page.waitForSelector('.jn-sync-idle', { timeout: 20000 });
    const today = await page.evaluate(() => window.__notesmith.current.day);
    const f = ms.drive.get(`day-${today}.json`);
    ok(f && JSON.parse(f.text).items.length === 3 && ms.stats.tokens === 1, 'signed in through the computer’s browser: today’s page is in OneDrive, links and all');
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('msAuth')).name === 'Ismael Test'), 'it knows who signed in');
    // the iPad changed it
    const d = JSON.parse(f.text);
    d.items.push({ id: 'ipad1', text: 'From the iPad: crane at 7' + tag, indent: 0 });
    d.updated = new Date(Date.now() + 1000).toISOString();
    ms.drive.set(`day-${today}.json`, { text: JSON.stringify(d), etag: '"{iPad},1"' });
    await page.evaluate(() => window.__notesmith.sync());
    ok((await page.evaluate(() => window.__notesmith.current.items.map((i) => i.text))).includes('From the iPad: crane at 7' + tag) && await page.isVisible('.jn-item[data-id="ipad1"]'), 'the iPad’s change comes in, onto the page');
    // the documents and their linked files: a copy in OneDrive, for the tablet and the phone
    await page.evaluate(() => window.__notesmith.filesDone());
    const docs2 = [...ms.drive.keys()].filter((k) => k.startsWith('documents/doc-')).map((k) => JSON.parse(ms.drive.get(k).text)), linked = docs2.flatMap((x) => Object.entries(x.files)).filter(([, x]) => x.path);
    const up = ([id, x]) => ms.drive.get(`files/${id}.${x.name.split('.').pop().toLowerCase()}`), there = linked.filter(([, x]) => fs.existsSync(x.path));
    ok(there.length >= 2 && there.every((x) => up(x) && up(x).data.equals(fs.readFileSync(x[1].path))), 'a linked file: a copy of it goes to OneDrive with its document, byte for byte');
    const [lid, lx] = there[0], was = fs.readFileSync(lx.path);
    fs.writeFileSync(lx.path, Buffer.concat([was, Buffer.from('\n')]));
    await page.evaluate(() => { const D = Date.now; window.__was = D; Date.now = () => D() + 6 * 60 * 1000; });
    await page.evaluate(async () => { for (let k = 0; k < 2; k++) { await window.__notesmith.sync(); await window.__notesmith.filesDone(); } });
    ok(up([lid, lx]).data.length === was.length + 1 && docs2.length && [...ms.drive.keys()].filter((k) => k.startsWith('documents/doc-')).some((k) => { const x = JSON.parse(ms.drive.get(k).text).files[lid]; return x && x.size === was.length + 1; }), 'saved again on the computer: the new version goes up');
    await page.evaluate(() => { Date.now = window.__was; });
    fs.writeFileSync(lx.path, was);
    // over to Google: a code, entered in the computer's browser
    await page.click('#sync-btn'); await page.click('.dlg button[value="out"]'); await page.click('.dlg button[value="ok"]');
    await page.waitForFunction(() => document.querySelector('#sync-btn').textContent === '☁ Sign in');
    await page.click('#sync-btn'); await page.click('#other-cloud'); await page.waitForSelector('#g-secret');
    await page.fill('#g-secret', g.client.secret); await page.click('.dlg button[value="ok"]');
    await page.waitForSelector('#g-open');
    await page.waitForFunction(() => document.querySelector('#sync-btn').textContent === '☁ ✓', null, { timeout: 20000 });
    await page.evaluate(async () => { await window.__notesmith.sync(); await window.__notesmith.filesDone(); });
    ok(g.drive.has(`day-${today}.json`) && [...g.drive.keys()].filter((k) => k.startsWith('documents/doc-')).length === docs2.length, 'signed in with Google instead: the whole notebook goes to Google Drive', [...g.drive.keys()]);
    const upG = g.drive.get(`files/${lid}.${lx.name.split('.').pop().toLowerCase()}`); ok(upG && upG.data.equals(was) && ms.stats.deletes === 0, 'linked files too, byte for byte; what’s in OneDrive is left alone');
    ok(await page.evaluate(() => window.notesmithDesktop.msFetch({ url: 'https://example.com/' }).then(() => false, (e) => /Not an address/.test(e.message))), 'and the program talks to no other address');
    // recorded on today's page: saved in Documents, played on its line, and on the other devices
    const k0 = await page.evaluate(() => window.__notesmith.current.items.length);
    if (await page.isVisible('#add-rec')) await page.click('#add-rec'); else { await page.click('#note-menu'); await page.click('.menu [data-v="rec"]'); }
    await page.waitForSelector('#rec-bar', { timeout: 8000 }); await wait(1600); await page.click('#rec-bar .rec-stop');
    await page.waitForSelector('.jn-items .jn-sound audio[src]', { state: 'attached', timeout: 10000 }).catch(() => {});
    const line = await page.evaluate(() => window.__notesmith.current.items.slice(-1)[0].text), sid = (/\(sound:([\w-]+)\)(?: \[\[[^\]]+\]\])?$/.exec(line) || [])[1];
    await page.evaluate(async () => { await window.__notesmith.flush(); for (let k = 0; k < 2; k++) { await window.__notesmith.sync(); await window.__notesmith.filesDone(); } });
    const recs = fs.readdirSync(path.join(docs, 'Notesmith', 'Recordings')).filter((x) => /2027|20\d\d-/.test(x)), sent = [...g.drive.keys()].find((k) => sid && k.startsWith(`files/${sid}.`)), dayIs = JSON.parse(g.drive.get(`day-${today}.json`).text);
    ok(await page.evaluate(() => window.__notesmith.current.items.length) === k0 + 1 && recs.length === 2 && sent && recs.some((x) => fs.readFileSync(path.join(docs, 'Notesmith', 'Recordings', x)).equals(g.drive.get(sent).data)) && dayIs.files[sid], 'recorded on today’s page: saved in Documents › Notesmith › Recordings, on its line, and up for the phone and the tablet', [line, recs, sent]);
    if (OUT) await page.screenshot({ path: OUT + '/program-journal.png' });
  }
  await main((_e, p) => { global.__saveTo = p; }, path.join(docs, 'backup.json'));
  await page.click('#app-menu');
  await page.click('.menu [data-v="backup"]');
  await page.waitForFunction(() => /Backed up/.test(document.querySelector('#toast').textContent), null, { timeout: 10000 }).catch(() => {});
  const bk = fs.existsSync(path.join(docs, 'backup.json')) ? JSON.parse(fs.readFileSync(path.join(docs, 'backup.json'), 'utf8')) : { media: [] };
  const ids = new Set(bk.notes.flatMap((n) => [...n.blocks.map((b) => b.media), ...((n.meeting && n.meeting.actions) || []).flatMap((a) => (a.files || []).map((f) => f.media)), ...(n.items || []).flatMap((it) => [...it.text.matchAll(/\(sound:([\w-]+)\)/g)].map((m) => m[1]))]).filter(Boolean));
  ok(bk.media.length === ids.size && ids.size > 4 && bk.media.every((m) => m.path && m.data === null), 'a backup: where each file is (not the file), the ones on action items too');

  console.log(errs.length ? 'Page errors:\n' + errs.join('\n') : 'No page errors');
  ok(!errs.length, 'no errors');
  await app.close();
  await ms.close(); await g.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
