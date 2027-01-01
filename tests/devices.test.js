// The whole notebook on a computer, a tablet and a phone, through a stand-in for Google (tests/gmock.js) or Microsoft (tests/msmock.js):
// meetings, photos, files and settings; both changing the same meeting; and what must never delete anything.
// Run: node tests/devices.test.js [google|ms] [everywhere|together|days|safe]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2), G = !args.includes('ms'), mock = require(G ? './gmock' : './msmock');
const URL_ = process.env.URL || 'http://localhost:8765/', J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };
const ID = '00000000-1111-2222-3333-444444444444', AT = '2026-12-09T15:00:00.000Z', LATER = '2026-12-10T15:00:00.000Z';
const act = (id, seq, text, o = {}) => ({ id, seq, text, owner: 'Kim Park', due: '', status: 'open', done: false, note: '', created: '2026-12-09', nextAct: '', nextDue: '', nextOwner: '', files: [], ...o });
const meeting = (o = {}) => ({ id: 'm1', type: 'meeting', title: 'OAC #1', project: 'NHSQ', folder: 'Jobs', created: AT, updated: AT, style: {},
  blocks: [{ id: 'b1', type: 'text', head: 'Schedule', text: '• Pour Friday\n• Steel Monday', fmt: [[2, 6, 'b']], fmtOf: '• Pour Friday\n• Steel Monday' }, { id: 'b2', type: 'text', head: 'RFIs', text: '' }],
  meeting: { series: 'OAC', number: 1, when: AT, location: 'Trailer', purpose: '', next: '', actionsAt: '', dropped: [], attendees: [{ name: 'Kim Park', company: 'LWCC' }], actions: [act('a1', 1, 'Send RFI 104'), act('a2', 2, 'Book the crane')] }, ...o });

async function device(browser, ms, o, { signedIn = true, notes = [], media = [] } = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...o });
  await c.addInitScript(([m, id, g]) => { try { if (g) { localStorage.setItem('gEndpoints', JSON.stringify({ auth: m + '/auth', api: m + '/api' })); localStorage.setItem('gClient', JSON.stringify(g)); } else { localStorage.setItem('cloud', 'ms'); localStorage.setItem('msEndpoints', JSON.stringify({ auth: m + '/login/consumers/oauth2/v2.0', graph: m + '/graph/v1.0' })); } localStorage.setItem('msClientId', id); localStorage.setItem('backupRemind', 'off'); localStorage.setItem('startDay', 'off'); } catch { /* about:blank */ } }, [ms.url, ID, ms.client]);
  const p = await c.newPage(), errs = [];
  p.setDefaultTimeout(9000); p.on('pageerror', (e) => errs.push(e.stack));
  await p.goto(URL_); await p.waitForSelector('#sync-btn');
  if (notes.length || media.length) { await put(p, notes, media); await p.goto('about:blank'); await p.goto(URL_); await p.waitForSelector('.note-item, .folder-item'); }
  const d = { p, c, errs, sync: async () => { await p.evaluate(() => window.__notesmith.flush()); await p.evaluate(() => window.__notesmith.sync()); await p.evaluate(() => window.__notesmith.filesDone()); },
    note: (id = 'm1') => p.evaluate((id) => JSON.parse(JSON.stringify(window.__notesmith.notes.find((n) => n.id === id) || null)), id),
    ids: () => p.evaluate(() => window.__notesmith.notes.map((n) => n.id).sort().join()),
    state: () => p.evaluate(() => window.__notesmith.syncState),
    /** Change a note as the app does: in memory, then saved. */
    edit: (id, fn, arg) => p.evaluate(async ([id, fn, arg]) => { location.hash = '#/n/' + id; await new Promise((r) => setTimeout(r, 60)); const n = window.__notesmith.current; (0, eval)('(' + fn + ')')(n, arg); n.updated = new Date().toISOString(); await window.__notesmith.flush(); location.hash = ''; await new Promise((r) => setTimeout(r, 60)); }, [id, String(fn), arg]) };
  if (signedIn) { await signIn(d); await d.sync(); }
  return d;
}
async function signIn(d) { await d.p.click('#sync-btn'); await d.p.click('.dlg button[value="ok"]'); await d.p.waitForFunction(() => window.__notesmith && ['idle'].includes(window.__notesmith.syncState.state) && !location.search && localStorage.getItem('msLast')); }
const put = (p, notes, media) => p.evaluate(async ([notes, media]) => {
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['notes', 'media'], 'readwrite');
  for (const n of notes) tx.objectStore('notes').put(n);
  for (const { text, png, ...m } of media) { const blob = png ? new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }) : new Blob([text], { type: m.type }); tx.objectStore('media').put({ ...m, blob, size: blob.size, t: Date.now() }); }
  await new Promise((r) => { tx.oncomplete = r; }); db.close();
}, [notes, media]);
const doc = (ms, id = 'm1') => JSON.parse(ms.drive.get(`documents/doc-${id}.json`).text).note;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const desktop = { viewport: { width: 1300, height: 850 } }, tablet = devices['iPad (gen 7) landscape'], phone = devices['iPhone 13'];

async function everywhere(browser) {
  const ms = await mock.start();
  const withAll = meeting(); withAll.meeting.actions[0].files = [{ id: 'f1', media: 'fpdf', name: 'RFI 104.pdf' }];
  withAll.blocks.push({ id: 'b3', type: 'photo', media: 'p1', w: 1, h: 1, desc: 'Slab edge' }, { id: 'b4', type: 'text', text: '' }, { id: 'b5', type: 'file', media: 'fcsv', name: 'Lookahead.csv' }, { id: 'b6', type: 'text', text: '' });
  const more = Array.from({ length: 12 }, (_, i) => ({ id: 'x' + i, type: 'note', title: 'Note ' + i, project: '', created: AT, updated: AT, style: {}, blocks: [{ id: 'xb' + i, type: 'text', text: 'Words ' + i }] }));
  const pc = await device(browser, ms, desktop, { signedIn: false, notes: [{ ...meeting(), id: 'old', type: 'site', title: 'Old walk', meeting: undefined, updated: '2025-01-05T00:00:00.000Z', blocks: [{ id: 'ob', type: 'text', text: '' }, { id: 'op', type: 'photo', media: 'pold', w: 1, h: 1 }, { id: 'oc', type: 'text', text: '' }] }, withAll, { ...meeting(), id: 'm1a', type: 'agenda', agendaOf: 'm1' }, { id: 'e1', type: 'scratch', title: '', project: '', created: AT, updated: AT, style: {}, blocks: [{ id: 'eb', type: 'text', text: '' }] }, ...more],
    media: [{ id: 'pold', png: PNG, name: 'Old.jpg', type: 'image/png', w: 1, h: 1, added: AT }, { id: 'p1', png: PNG, name: 'Slab.jpg', type: 'image/png', w: 1, h: 1, added: AT }, { id: 'fpdf', kind: 'file', text: '%PDF-1.4 the answer', name: 'RFI 104.pdf', type: 'application/pdf', modified: 5, added: AT }, { id: 'fcsv', kind: 'file', text: 'Day,Work\nMon,Steel', name: 'Lookahead.csv', type: 'text/csv', modified: 7, added: AT }] });
  await pc.p.evaluate(() => { localStorage.setItem('ownerName', 'Ismael'); localStorage.setItem('projects', '["NHSQ"]'); localStorage.setItem('folders', '["Jobs","Empty one"]'); });
  ok((await pc.p.textContent('#sync-btn')) === '☁ Sign in', 'on the list: ☁ Sign in');
  ms.slowDown(2);
  await signIn(pc); await pc.sync();
  ok(ms.drive.has('documents/doc-m1.json') && ms.drive.has('documents/doc-x11.json') && !ms.drive.has('documents/doc-e1.json') && ms.stats.slowed === 2, 'signed in: every document is there (not an empty one), though it asked to slow down', [...ms.drive.keys()]);
  ok(ms.drive.get('files/p1.jpg').data.equals(Buffer.from(PNG, 'base64')) && String(ms.drive.get('files/fpdf.pdf').data) === '%PDF-1.4 the answer' && ms.drive.has('files/fcsv.csv'), 'its photos and files too, as they are', [...ms.drive.keys()]);
  ok((await pc.p.textContent('#sync-btn')) === '☁ ✓' && (await pc.state()).state === 'idle', 'and it says so');
  const puts = ms.stats.puts; await pc.sync(); await pc.sync(); ok(ms.stats.puts === puts, 'nothing changed: nothing sent', ms.stats.puts - puts);

  const ph = await device(browser, ms, phone);
  ok((await ph.ids()) === (await pc.ids()).replace('e1,', ''), 'the phone, signed in: the same documents', [await ph.ids(), await pc.ids()]);
  ok(J(await ph.note()) === J(await pc.note()) || J(Object.entries(await ph.note()).sort()) === J(Object.entries(await pc.note()).sort()), 'the meeting, word for word');
  ok(await ph.p.evaluate(() => localStorage.getItem('ownerName') === 'Ismael' && localStorage.getItem('folders').includes('Empty one') && localStorage.getItem('projects') === '["NHSQ"]'), 'whose notebook it is, folders and projects too');
  await ph.p.evaluate(() => { location.hash = '#/n/m1'; });
  await ph.p.waitForFunction(() => { const i = document.querySelector('.blk-photo img'); return i && i.complete && i.naturalWidth === 1; });
  await ph.p.waitForFunction(() => /A copy/.test(document.querySelector('.blk-file .fl-meta').textContent)); ok(true, 'the photo shows, and the file is there');
  ok(await ph.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'and it fits the phone');
  if (process.env.OUT) { await ph.p.evaluate(() => { location.hash = ''; }); await ph.p.screenshot({ path: process.env.OUT + '/phone-list.png' }); await pc.p.screenshot({ path: process.env.OUT + '/pc-list.png' }); }

  // people's addresses, and when items were followed up
  const kept = (d, v) => d.p.evaluate((v) => { if (v) for (const [k, o] of Object.entries(v)) localStorage.setItem(k, JSON.stringify(o)); return ['contacts', 'chased'].map((k) => JSON.parse(localStorage.getItem(k) || '{}')); }, v);
  const MP = { 'maria lopez': { name: 'Maria Lopez', email: 'maria@example.com', also: 'M. Lopez' } }, DC = { 'dana cole': { name: 'Dana Cole', email: 'dana@example.com', also: '' } }, near = (() => { const t = new Date(); t.setDate(t.getDate() - 2); return t.toISOString().slice(0, 10); })();
  await kept(pc, { contacts: MP, chased: { a1: near } }); await pc.sync(); await kept(ph, { contacts: DC }); await ph.sync(); await ph.sync(); await pc.sync();
  const [k1, k2] = [await kept(pc), await kept(ph)]; ok(J(k1) === J(k2) || (Object.keys(k1[0]).sort().join() === Object.keys(k2[0]).sort().join() && k1[1].a1 === k2[1].a1), 'people’s addresses and follow-ups: the same on both', [k1, k2]); ok(k2[0]['maria lopez'].email === 'maria@example.com' && k1[0]['dana cole'].email === 'dana@example.com' && k2[1].a1 === near, 'those of each, put together', [k1, k2]);
  // an older Notesmith sends settings without them: they stay, and go back up
  const SK = 'documents/settings.json', so = JSON.parse(ms.drive.get(SK).text); delete so.settings.contacts; delete so.settings.chased; ms.drive.set(SK, { text: JSON.stringify(so), etag: '"{older},9"' });
  await pc.sync(); await pc.sync(); const sb = JSON.parse(ms.drive.get(SK).text).settings; ok((await kept(pc))[0]['maria lopez'].email === 'maria@example.com' && Object.keys(sb.contacts || {}).length === 2 && sb.chased.a1 === near, 'an older Notesmith doesn’t take them away', [await kept(pc), sb.contacts]);
  await ph.sync(); ok(Object.keys((await kept(ph))[0]).length === 2, 'on the phone too', await kept(ph));
  // the Meetings page: minutes marked as sent, and a meeting made external, on the computer
  const go = async (d, h) => { await d.p.evaluate((h) => { location.hash = h; }, h); await d.p.waitForTimeout(150); }, hadMeet = await pc.p.evaluate(() => location.hash);
  const side = (d) => d.p.evaluate(() => { const r = [...document.querySelectorAll('.mt-r')].find((x) => x.querySelector('.mt-sent')); return r && [r.querySelector('.mt-n small').textContent, r.querySelector('.mt-sent').textContent]; });
  await go(pc, '#/meetings'); await pc.p.waitForSelector('.mt-sent'); const s0 = await side(pc);
  await pc.p.click('.mt-sent'); await pc.p.click('.menu [data-v="sent"]'); await pc.p.waitForFunction(() => /^Minutes sent/.test(document.querySelector('.mt-sent').textContent));
  await pc.p.click('.mt-sent'); await pc.p.click('.menu [data-v="side"]'); await pc.p.waitForTimeout(100); const s1 = await side(pc);
  const hadPh = await ph.p.evaluate(() => location.hash); await go(ph, '#/meetings'); await ph.p.waitForSelector('.mt-sent'); const p0 = await side(ph);      // (the page is open there, and draws itself again)
  await pc.sync(); await ph.sync(); await ph.p.waitForFunction((t) => (document.querySelector('.mt-sent') || {}).textContent === t, s1[1], { timeout: 3000 }).catch(() => {});
  ok(J(p0) === J(s0) && s0[0] !== s1[0] && s1[1] === 'Minutes sent' && J(await side(ph)) === J(s1), 'minutes marked as sent, and internal or external: the same on the phone', [s0, p0, s1, await side(ph)]);
  await go(pc, hadMeet); await go(ph, hadPh);

  // a document from before a while (60 days): its photo comes when it's opened
  const has = (d, id) => d.p.evaluate(async (id) => { const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }); const g = await new Promise((res) => { const r = db.transaction('media').objectStore('media').get(id); r.onsuccess = () => res(r.result); }); db.close(); return !!g; }, id);
  const old = await device(browser, ms, tablet);
  ok((await old.note()).title === 'OAC #1' && (await has(old, 'p1')) && !(await has(old, 'pold')), 'and the tablet: photos of the last two months are there to start with');
  await old.p.evaluate(() => { location.hash = '#/n/old'; }); await old.p.waitForFunction(() => { const i = document.querySelector('.blk-photo img'); return i && i.complete && i.naturalWidth === 1; }); ok(await has(old, 'pold'), 'an older one comes when its document is opened, and stays');

  // a file replaced by another of the same document (an older one, even)
  await pc.p.evaluate(async () => { const m = await import('./js/db.js'); const r = await m.media.load('fcsv'); await m.media.put({ ...r, blob: new Blob(['Day,Work\nTue,Glass and trim']), size: 27, modified: 3 }); });
  await pc.sync(); await pc.sync(); await old.sync(); await old.sync();
  ok(await old.p.evaluate(async () => { const m = await import('./js/db.js'); const r = await m.media.load('fcsv'); return (await r.blob.text()).includes('Glass and trim') && r.modified === 3; }), 'an attached file replaced on the computer: the tablet gets the new one');
  const quietPuts = ms.stats.puts; for (const d of [pc, ph, old, pc, ph, old]) await d.sync(); ok(ms.stats.puts === quietPuts, 'and then all is quiet: no device sends anything again', ms.stats.puts - quietPuts);

  // deleted on the phone
  await ph.p.evaluate(() => { location.hash = '#/n/x3'; }); await ph.p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'x3');
  await ph.p.click('#note-menu').catch(() => {}); await ph.p.click('.menu [data-v="delete"]'); await ph.p.click('.dlg button[value="ok"]'); await ph.p.waitForFunction(() => !window.__notesmith.notes.some((n) => n.id === 'x3'));
  await ph.sync(); await pc.sync(); ok(!(await pc.ids()).includes('x3,') && !ms.drive.has('documents/doc-x3.json') && (await pc.ids()).split(',').length === 15, 'deleted on the phone: gone on the computer, and nothing else is', await pc.ids());
  // deleted here, changed there: the change is kept
  await pc.edit('x4', (n) => { n.blocks[0].text = 'New words'; }); await ph.p.evaluate(() => { location.hash = '#/n/x4'; }); await ph.p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'x4');
  await pc.sync(); await ph.p.click('#note-menu').catch(() => {}); await ph.p.click('.menu [data-v="delete"]'); await ph.p.click('.dlg button[value="ok"]'); await ph.p.waitForTimeout(200); await ph.sync(); await pc.sync();
  ok((await pc.note('x4')).blocks[0].text === 'New words' && (await ph.note('x4')), 'deleted on one, changed on the other: the change is kept');

  // the open page changes in front of you, where you were
  await old.p.evaluate(() => { location.hash = '#/n/m1'; }); await old.p.waitForSelector('.blk-text .tb-ta');
  await pc.edit('m1', (n) => { n.blocks[1].text = 'RFI 104 answered'; }); await pc.sync(); await old.p.waitForTimeout(3100); await old.sync();
  ok(await old.p.evaluate(() => [...document.querySelectorAll('.tb-ta')].some((t) => t.value === 'RFI 104 answered')), 'open on the tablet: the computer’s change shows on the page');
  // being typed in: it waits
  await old.p.click('.blk-text .tb-ta >> nth=1'); await old.p.keyboard.press('End'); await old.p.keyboard.type(' (tablet)');
  await pc.edit('m1', (n) => { n.title = 'OAC #1 Kickoff'; }); await pc.sync(); await old.sync();
  ok(await old.p.evaluate(() => document.activeElement.value === 'RFI 104 answered (tablet)' && window.__notesmith.current.title === 'OAC #1'), 'while you’re typing, the page isn’t touched');
  await old.p.evaluate(() => { document.activeElement.blur(); }); await old.p.waitForTimeout(3100); await old.sync(); await pc.sync();
  ok((await pc.note()).title === 'OAC #1 Kickoff' && (await pc.note()).blocks[1].text === 'RFI 104 answered (tablet)' && (await old.note()).title === 'OAC #1 Kickoff', 'then both are there', [(await pc.note()).title, (await pc.note()).blocks[1].text]);
  for (const d of [pc, ph, old]) { ok(!d.errs.length, 'no errors', d.errs); await d.c.close(); }
  await ms.close();
}

async function together(browser) {
  const ms = await mock.start();
  const a = await device(browser, ms, desktop, { notes: [meeting()] }), b = await device(browser, ms, tablet);
  const both = async (f, g) => { await a.edit('m1', f); await b.edit('m1', g); await a.sync(); await b.sync(); await a.sync(); const [x, y] = [await a.note(), await b.note()]; delete x.updated; delete y.updated; return [x, J(Object.entries(x).sort()) === J(Object.entries(y).sort())]; };
  const line = (n) => n.meeting.actions.map((x) => `${x.seq} ${x.text} [${x.status}] ${x.owner}`);
  let [n, eq] = await both((n) => { n.meeting.actions[0].status = 'closed'; n.meeting.actions[0].done = true; n.meeting.actions[0].note = 'Sent'; n.blocks[0].text = '• Pour Friday 7am\n• Steel Monday'; n.meeting.actions.push({ ...n.meeting.actions[1], id: 'pc3', seq: 3, text: 'From the computer' }); },
    (n) => { n.meeting.actions[1].owner = 'Jane Doe'; n.blocks[0].text = '• Pour Friday\n• Steel Monday\n• Glass Tuesday'; n.meeting.attendees.push({ name: 'Jane Doe', company: '' }); n.meeting.actions.push({ ...n.meeting.actions[1], id: 'ip3', seq: 3, text: 'From the tablet' }); });
  ok(eq && J(line(n).sort()) === J(['1 Send RFI 104 [closed] Kim Park', '2 Book the crane [open] Jane Doe', '3 From the computer [open] Kim Park', '4 From the tablet [open] Jane Doe'].sort()), 'the same meeting changed on both: every item’s change is kept, and two new items don’t share a number', line(n));
  ok(n.blocks[0].text === '• Pour Friday 7am\n• Steel Monday\n• Glass Tuesday' && n.meeting.attendees.length === 2 && n.meeting.actions[0].note === 'Sent', 'the notes line by line, and who came', n.blocks[0]);
  [n, eq] = await both((n) => { n.meeting.actions = n.meeting.actions.filter((x) => x.id !== 'pc3'); n.blocks[0].text = n.blocks[0].text.replace('Glass Tuesday', 'Glass Wednesday'); }, (n) => { n.blocks[0].text = n.blocks[0].text.replace('Glass Tuesday', 'Glass Tuesday 9am'); n.blocks.push({ id: 'i1', type: 'ink', strokes: [[[0, 0, 0, 1], [9, 9, 9, 1]]], lineHeight: 64 }, { id: 'zz', type: 'text', text: '' }); });
  ok(eq && !n.meeting.actions.some((x) => x.id === 'pc3') && /Glass Wednesday/.test(n.blocks[0].text) && /Glass Tuesday 9am/.test(n.blocks[0].text) && n.blocks.some((x) => x.type === 'ink'), 'one line changed on both: both are kept; a removed item stays removed; handwriting comes along', n.blocks);
  [n, eq] = await both((n) => { n.title = 'Computer’s title'; }, (n) => { n.title = 'Tablet’s title'; });
  const older = [...ms.drive.keys()].filter((k) => k.startsWith('older copies/'));
  ok(eq && n.title === 'Tablet’s title' && older.length === 1 && /Computer’s title/.test(ms.drive.get(older[0]).text), 'the title changed on both: the newer, and the older version is put aside', [n.title, older]);
  const file = JSON.parse(ms.drive.get(older[0]).text); ok(file.app === 'Notesmith' && file.notes[0].id !== 'm1' && / \(older copy\)$/.test(file.notes[0].title), 'as a file “Restore from a backup” reads, beside the newer');
  ok(!a.errs.length && !b.errs.length, 'no errors', [a.errs, b.errs]); await a.c.close(); await b.c.close(); await ms.close();
}

/** Recordings on a day's page. */
async function days(browser) {
  const ms = await mock.start(), a = await device(browser, ms, phone), b = await device(browser, ms, desktop), day = (d) => d.p.evaluate(() => { const n = window.__notesmith.notes.find((x) => x.type === 'journal'); return n ? n.items.map((x) => x.text) : null; });
  const write = async (t) => { const e = a.p.locator('.jn-empty'); await (await e.count() ? e.first() : a.p.locator('.jn-newline')).click(); await a.p.waitForSelector('.jn-ta'); await a.p.keyboard.type(t); await a.p.click('.jn-day'); await a.p.waitForTimeout(200); };
  const file = () => [...ms.drive.keys()].filter((k) => k.startsWith('files/')), put1 = () => JSON.parse(ms.drive.get([...ms.drive.keys()].find((k) => /day-/.test(k))).text);
  await a.p.click('#new-day'); await a.p.waitForSelector('.jn-today-pill'); await write('Walk with the super'); await a.sync();
  ok(!('files' in put1()), 'a day without a recording: sent as before', put1());
  await b.sync(); await b.p.click('#new-day'); await b.p.waitForSelector('.jn-today-pill');
  await a.p.evaluate(async () => { const F = await import('./js/files.js'), J = await import('./js/journal.js'), r = await F.newRecord({ file: new File(['the sound'], 'Friday – recording.m4a', { type: 'audio/mp4' }) }), n = window.__notesmith.current; n.items.push(J.newItem(J.soundLink(r.id, 'Recording 10:22 AM · 2:13'))); n.updated = new Date().toISOString(); await window.__notesmith.flush(); location.hash = ''; await new Promise((x) => setTimeout(x, 60)); history.back(); });
  await a.p.waitForSelector('.jn-sound'); await write('And the GC'); await a.sync(); await a.sync();
  ok(file().length === 1 && String(ms.drive.get(file()[0]).data) === 'the sound' && /m4a$/.test(file()[0]) && Object.keys(put1().files).length === 1, 'a recording on the phone’s day: the sound goes up, and the day says so', [...ms.drive.keys()]);
  await b.sync(); await b.p.waitForSelector('.jn-sound audio[src]', { state: 'attached' });
  ok(J(await day(b)) === J(await day(a)) && (await day(b)).length === 3 && await b.p.evaluate(async () => (await (await fetch(document.querySelector('.jn-sound audio').src)).text()) === 'the sound'), 'on the computer: the same lines, and the sound', [await day(a), await day(b)]);
  const puts = ms.stats.puts; await a.sync(); await b.sync(); await a.sync(); ok(ms.stats.puts === puts, 'nothing changed: nothing sent', ms.stats.puts - puts);
  await b.p.evaluate(async () => { const J = await import('./js/journal.js'), n = window.__notesmith.current; n.items.push(J.newItem('From the computer')); n.updated = new Date().toISOString(); await window.__notesmith.flush(); });
  await b.sync(); await a.sync(); ok((await day(a)).length === 4 && Object.keys(put1().files).length === 1 && await a.p.locator('.jn-sound audio[src]').count() === 1, 'a line added there: the recording stays', [await day(a), put1().files]);
  // one from a Notesmith that doesn't know of recordings: put back
  const o = put1(); delete o.files; o.items.push({ id: 'jold1', text: 'From an older Notesmith', indent: 0 }); o.updated = new Date(Date.now() + 5000).toISOString(); ms.drive.set([...ms.drive.keys()].find((k) => /day-/.test(k)), { text: JSON.stringify(o), etag: '"{old},1"' });
  await a.sync(); await a.sync(); ok((await day(a)).length === 5 && Object.keys(put1().files || {}).length === 1, 'changed by an older Notesmith: the day says it has a recording again', put1());
  await b.sync(); ok((await day(b)).length === 5 && await b.p.locator('.jn-sound audio[src]').count() === 1, 'and it’s still there on the computer', await day(b));
  ok(!a.errs.length && !b.errs.length, 'no errors', [a.errs, b.errs]); await a.c.close(); await b.c.close(); await ms.close();
}

async function safe(browser) {
  const ms = await mock.start(), many = Array.from({ length: 14 }, (_, i) => ({ ...meeting(), id: 'k' + i, title: 'Meeting ' + i, meeting: { ...meeting().meeting, series: 'S' + i } }));
  const a = await device(browser, ms, desktop, { notes: [meeting(), ...many] });
  ms.wipe(); await a.sync(); ok((await a.ids()).split(',').length === 15 && ms.drive.has('documents/doc-k13.json'), 'the folder deleted there: nothing here is lost, and it goes back up', await a.ids());
  for (const k of [...ms.drive.keys()]) if (/doc-k/.test(k)) ms.drive.delete(k);
  await a.sync(); ok((await a.ids()).split(',').length === 15 && ms.drive.has('documents/doc-k13.json'), 'most of the documents gone at once: not taken for deleting');
  // the notes can't be read on this device: that isn't deleting them
  await a.p.addInitScript(() => { const g = IDBObjectStore.prototype.getAll; IDBObjectStore.prototype.getAll = function (...x) { if (this.name === 'notes') throw new Error('broken'); return g.apply(this, x); }; });
  const n0 = ms.drive.size; await a.p.reload(); await a.p.waitForFunction(() => window.__notesmith); await a.p.evaluate(() => window.__notesmith.sync()); await a.p.waitForTimeout(300);
  ok(ms.drive.size === n0 && ms.stats.deletes === 0, 'the notes couldn’t be read here: nothing is deleted there', [n0, ms.drive.size]); await a.c.close();

  // the same meeting on both from a backup, never synced: the newer, whole
  const c = await device(browser, ms, tablet, { notes: [{ ...meeting(), title: 'Tablet’s older copy', updated: '2026-12-01T00:00:00.000Z' }, { ...meeting(), id: 'only', title: 'Only on the tablet' }] });
  ok((await c.note()).title === 'OAC #1' && doc(ms).title === 'OAC #1' && ms.drive.has('documents/doc-only.json') && [...ms.drive.keys()].some((k) => k.startsWith('older copies/Tablet')), 'a tablet with its own notes: added to the rest; an older copy of a meeting is put aside', [...ms.drive.keys()].filter((k) => k.includes('older')));
  // offline, then back
  await c.c.setOffline(true); await c.edit('only', (n) => { n.title = 'Written offline'; }); await c.sync(); ok((await c.state()).state === 'error' && /no connection/.test(await c.p.getAttribute('#sync-btn', 'title')), 'no connection: it says so');
  await c.c.setOffline(false); await c.sync(); ok(doc(ms, 'only').title === 'Written offline' && (await c.p.textContent('#sync-btn')) === '☁ ✓', 'back: it goes up');
  // signing out
  await c.p.click('#sync-btn'); await c.p.click('.dlg button[value="out"]'); await c.p.click('.dlg button[value="ok"]'); await c.p.waitForFunction(() => document.querySelector('#sync-btn').textContent === '☁ Sign in');
  ok((await c.ids()).split(',').length === 16 && ms.stats.deletes === 0, 'signed out: the notes stay on the device, and there', await c.ids());
  // someone else's account: what's on the device goes up to it; nothing is deleted
  ms.another(); await signIn(c); await c.sync(); ok((await c.ids()).split(',').length === 16 && ms.drive.has('documents/doc-only.json'), 'another account: the notes here are added to it, none deleted', [...ms.drive.keys()].length);
  ok(!c.errs.length, 'no errors', c.errs); await c.c.close(); await ms.close();
}
(async () => {
  const browser = await chromium.launch(), only = args.find((a) => a !== 'google' && a !== 'ms');
  const run = (n, f) => (!only || only === n ? f(browser).catch((e) => ok(false, `${n} stopped`, e.stack)) : null);
  await Promise.all([run('everywhere', everywhere), run('together', together), run('days', days), run('safe', safe)]);
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
