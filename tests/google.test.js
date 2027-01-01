// Signing in with Google, and what only Google Drive does: a code entered on Google's page, two files of one name,
// lists that lag, two devices saving at the same moment. Through a stand-in (tests/gmock.js).
// Run: node tests/google.test.js [signin|builtin|drive|trash]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const mock = require('./gmock');
const URL_ = process.env.URL || 'http://localhost:8765/', J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };
const ID2 = mock.ID;

/** `own`: a Notesmith with no ID built in, which asks for it. */
async function open(browser, g, o, client = null, own = false) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...o });
  if (own) await c.route('**/js/cloud.js', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/(BUILT_IN_GOOGLE_ID = ')[^']*'/, "$1'") }); });
  await c.addInitScript(([m, cl]) => { try { localStorage.setItem('gEndpoints', J2({ auth: m + '/auth', api: m + '/api' })); if (cl && !localStorage.getItem('gClient')) localStorage.setItem('gClient', J2(cl)); localStorage.setItem('backupRemind', 'off'); localStorage.setItem('startDay', 'off'); } catch { /* about:blank */ } function J2(v) { return JSON.stringify(v); } }, [g.url, client]);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(9000); p.on('pageerror', (e) => errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith);
  return { c, p, errs, btn: () => p.textContent('#sync-btn'), toast: () => p.textContent('#toast'),
    sync: () => p.evaluate(async () => { await window.__notesmith.flush(); await window.__notesmith.sync(); await window.__notesmith.filesDone(); }),
    in: () => p.waitForFunction(() => window.__notesmith && window.__notesmith.syncState.state === 'idle' && localStorage.getItem('msLast')),
    add: (id, text) => p.evaluate(async ([id, text]) => { const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), at = '2026-12-09T15:00:00.000Z', tx = db.transaction('notes', 'readwrite'); tx.objectStore('notes').put({ id, type: 'note', title: 'Note ' + id, project: '', created: at, updated: at, style: {}, blocks: [{ id: id + 'b', type: 'text', text }] }); await new Promise((r) => { tx.oncomplete = r; }); db.close(); }, [id, text]).then(() => p.reload()).then(() => p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length)),
    text: (id) => p.evaluate((id) => { const n = window.__notesmith.notes.find((x) => x.id === id); return n ? n.blocks[0].text : null; }, id),
    edit: (id, text) => p.evaluate(async ([id, text]) => { location.hash = '#/n/' + id; await new Promise((r) => setTimeout(r, 60)); const n = window.__notesmith.current; n.blocks[0].text = text; n.updated = new Date().toISOString(); await window.__notesmith.flush(); location.hash = ''; await new Promise((r) => setTimeout(r, 60)); }, [id, text]) };
}

async function signin(browser) {
  const g = await mock.start({ auto: false }), a = await open(browser, g, devices['iPhone 13'], null, true), p = a.p;
  await a.add('n1', 'From the phone');
  await p.click('#sync-btn');
  ok(/Gmail/.test(await p.textContent('.dlg')) && await p.isVisible('#g-secret'), 'Sign in: with Google, and it asks for what Google gave');
  if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/g-1.png' });
  ok((await p.getAttribute('.dlg-hint a', 'href')) === 'https://console.cloud.google.com/auth/clients' && (await p.getAttribute('.dlg-hint a', 'target')) === '_blank', 'with a link to where they are');
  await p.fill('#g-secret', `${ID2} GOCSPX-both_at-once`); ok((await p.inputValue('#g-id')) === ID2 && (await p.inputValue('#g-secret')) === 'GOCSPX-both_at-once', 'both pasted into one box: each goes to its own'); await p.fill('#g-secret', '');
  const problem = async (re) => { await p.waitForFunction((r) => { const e = document.querySelector('.dlg-problem'); return e && new RegExp(r).test(e.textContent); }, re.source); return true; }, go = () => p.click('.dlg button[value="ok"]');
  await p.fill('#g-id', 'hello'); await go(); ok(await problem(/isn’t a client ID/), 'something else isn’t taken for an ID, and it says so on the screen');
  await p.fill('#g-id', '99-mistyped.apps.googleusercontent.com'); await p.fill('#g-secret', 'GOCSPX-a-wrong-one'); await go();
  ok(await problem(/can’t find that client ID/) && (await p.inputValue('#g-id')) === '99-mistyped.apps.googleusercontent.com' && (await p.inputValue('#g-secret')) === 'GOCSPX-a-wrong-one', 'an ID Google doesn’t know: it says so, with what was entered still there to correct');
  if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/g-3.png' });
  await p.click('.dlg button[value="cancel"]'); await p.reload(); await p.waitForFunction(() => window.__notesmith); await p.click('#sync-btn'); ok((await p.inputValue('#g-id')).startsWith('99-') && !(await p.$('.dlg-problem')), 'later too: the ID can still be corrected');
  await p.fill('#g-id', 'web-' + ID2); await go(); ok(await problem(/another type of client.*TVs and Limited Input/), 'a client of the wrong type: it says which to make');
  await p.fill('#g-id', ID2); await go(); await p.waitForSelector('.g-code'); ok(await problem(/doesn’t accept that client secret/) && (await p.inputValue('#g-id')) === ID2, 'a wrong secret: it says so');
  await p.fill('#g-secret', mock.SECRET); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.g-code');
  const code = await p.textContent('.g-code'); ok(/^WXYZ-\d+$/.test(code), 'Google’s code, to enter on its page: ' + code);
  ok(await p.evaluate(() => { const d = document.querySelector('.dlg').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), 'it fits the phone');
  if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/g-2.png' });
  const [tab] = await Promise.all([a.c.waitForEvent('page'), p.click('#g-open')]); ok(tab.url() === g.url + '/device', 'the button opens Google’s page'); await tab.close();
  await p.waitForTimeout(2300); ok(await p.isVisible('.g-code') && g.stats.polls >= 2 && g.stats.tokens === 0, 'not allowed yet: it waits', [g.stats, await p.isVisible('.g-code')]);
  // the iPhone closed Notesmith while Google's page was in front
  await p.reload(); await p.waitForSelector('.g-code'); ok((await p.textContent('.g-code')) === code && g.stats.asks === 2, 'Notesmith closed meanwhile: opened again, the same code');
  g.slowDown(1); g.answer(true); await a.in();
  ok((await a.btn()) === '☁ ✓' && !(await p.$('.dlg')) && g.drive.has('documents/doc-n1.json'), 'allowed on Google’s page: signed in by itself, and synced', [...g.drive.keys()]);
  ok(J(g.folders().map((f) => f.name).sort()) === J(['Notesmith', 'documents']) && g.folders().find((f) => f.name === 'Notesmith').parents[0] === 'MYDRIVE', 'in a folder “Notesmith” in My Drive', g.folders().map((f) => f.name));
  await p.click('#sync-btn'); ok(/Ismael Test.*ismael@gmail\.test[\s\S]*Google Drive › Notesmith/.test(await p.textContent('.dlg')), 'it knows who signed in, and says where it’s kept'); await p.click('.dlg button[value="close"]');
  // an hour later; a week later
  const t = g.stats.tokens; g.forgetAccess(); await a.sync(); ok(g.stats.tokens === t + 1 && (await a.btn()) === '☁ ✓', 'an hour later: it goes on by itself');
  g.expire(); await a.sync(); ok((await a.btn()) === '☁ !' && /Sign in again/.test(await p.getAttribute('#sync-btn', 'title')), 'the permission ran out: “Sign in again”');
  await p.click('#sync-btn'); ok(!(await p.$('#g-secret')), 'with nothing to enter again'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.g-code'); g.answer(false);
  ok(await problem(/wasn’t allowed/) && (await a.text('n1')) === 'From the phone' && !(await p.$('#g-secret')), 'not allowed: it says so, and the notes are still here');
  await go(); await p.waitForSelector('.g-code'); await p.click('.dlg button[value="cancel"]'); const polls = g.stats.polls; await p.waitForTimeout(1500); await p.reload(); await p.waitForFunction(() => window.__notesmith); await p.waitForTimeout(300);
  ok(g.stats.polls <= polls + 1 && !(await p.$('.g-code')), 'cancelled: it stops asking, and doesn’t come back');
  await p.click('#sync-btn'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.g-code'); g.answer(true); await p.waitForFunction(() => document.querySelector('#sync-btn').textContent === '☁ ✓'); ok(g.drive.count('documents/doc-n1.json') === 1, 'signed in again: the same files, not a second set');
  // Drive isn't turned on for the app; it's full
  g.turnOff(); await a.sync(); ok(/isn’t turned on.*Google Drive API/.test(await p.getAttribute('#sync-btn', 'title')), 'Google Drive not turned on for Notesmith: it says what to do', await p.getAttribute('#sync-btn', 'title')); g.turnOff(false);
  g.fill(); await a.edit('n1', 'More'); await a.sync(); ok(/your Google Drive is full/.test(await p.getAttribute('#sync-btn', 'title')), 'Drive is full: it says so'); g.fill(false); await a.sync(); ok(JSON.parse(g.drive.get('documents/doc-n1.json').text).note.blocks[0].text === 'More', 'and catches up when there’s room');
  await p.click('#sync-btn'); await p.click('.dlg button[value="out"]'); await p.click('.dlg button[value="ok"]'); await p.waitForFunction(() => document.querySelector('#sync-btn').textContent === '☁ Sign in');
  await p.click('#sync-btn'); await p.click('#other-cloud'); await p.waitForSelector('#ms-id'); ok(/Outlook\.com/.test(await p.textContent('.dlg')) && await p.isVisible('#ms-id'), 'or a Microsoft account instead');
  ok(!a.errs.length, 'no errors', a.errs); await a.c.close(); await g.close();
}

/** With the ID built in, as it's published. */
async function builtin(browser) {
  const g = await mock.start(), a = await open(browser, g, devices['iPhone 13'], { id: 'the-one-before.apps.googleusercontent.com', secret: 'GOCSPX-its-secret' }), p = a.p; await a.c.grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.click('#sync-btn'); ok(mock.ID.length > 40 && !(await p.$('#g-id')) && (await p.inputValue('#g-secret')) === '', 'the ID is built in: only the secret is asked for (an earlier ID’s isn’t offered)');
  if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/g-4.png' });
  await p.fill('#g-secret', 'GOCSPX-a-wrong-one'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.dlg-problem'); ok(/doesn’t accept that client secret/.test(await p.textContent('.dlg-problem')) && (await p.inputValue('#g-secret')) === '', 'a wrong secret: it says so, with the box empty for the right one');
  const go = () => p.click('.dlg button[value="ok"]'), says = (re) => p.waitForFunction((r) => { const e = document.querySelector('.dlg-problem'); return e && new RegExp(r).test(e.textContent); }, re.source);
  await p.fill('#g-secret', '****ab12'); await go(); await says(/isn’t the whole client secret.*Add secret/); await p.fill('#g-secret', g.client.id); await go(); await says(/That’s the client ID/); await p.fill('#g-secret', ''); await go(); await says(/secret is missing/); ok(true, 'the last four characters, the ID, or nothing: it says what’s wrong');
  const half = [g.client.secret.slice(0, 7), g.client.secret.slice(7)], got = []; for (const t of [`${g.client.id} ${g.client.secret}`, `Client secret\n${g.client.secret}`, `“${g.client.secret}”`, `Notesmith TV\nClient secret\n${g.client.secret}\nCreation date\nDecember 31`, `${g.client.secret}\n`, half[0] + '\n' + half[1], `Client secret\n${half[0]}\n${half[1]}\nCreation date\nDecember 31`, g.client.secret.slice(0, 20) + '\n' + g.client.secret.slice(20), half[0] + '\u200b' + half[1]]) { await p.evaluate((x) => navigator.clipboard.writeText(x), t); await p.fill('#g-secret', ''); await p.focus('#g-secret'); await p.keyboard.press('Control+V'); got.push(await p.inputValue('#g-secret')); await p.fill('#g-secret', t.replace(/\n/g, ' ')); got.push(await p.inputValue('#g-secret')); }
  ok(got.every((x) => x.trim() === g.client.secret), 'pasted with its label, in quotes, with the ID, or broken over two lines: just the secret goes in, in one piece', got);
  await p.fill('#g-secret', half[0]); await go(); await says(/isn’t the whole client secret/); await p.fill('#g-secret', half[1]); await go(); await a.in(); ok(true, 'only its first line: it says so; only its second: it’s completed'); await p.reload(); await p.waitForFunction(() => window.__notesmith && document.querySelector('#sync-btn').textContent === '☁ ✓'); ok(true, 'signed in, and still after opening it again');
  // signed in with an ID of one's own from before: it goes on with that
  const b = await open(browser, g, devices['iPad (gen 7) landscape'], { id: 'own-1.apps.googleusercontent.com', secret: 'GOCSPX-its-own-one', ok: true }); ok((await b.p.evaluate(async () => { const m = await import('./js/cloud.js'); const c = m.googleClient(); return c.id + c.secret + c.ok; })) === 'own-1.apps.googleusercontent.comGOCSPX-its-own-onetrue', 'an ID entered before that works is kept');
  ok(!a.errs.length && !b.errs.length, 'no errors', [a.errs, b.errs]); await a.c.close(); await b.c.close(); await g.close();
}

async function drive(browser) {
  const g = await mock.start(), signIn = async (d) => { await d.p.click('#sync-btn'); await d.p.click('.dlg button[value="ok"]'); await d.in(); await d.sync(); };
  const a = await open(browser, g, { viewport: { width: 1200, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }, g.client); await a.add('n1', 'one\ntwo\nthree'); await signIn(a);
  const b = await open(browser, g, devices['iPad (gen 7) landscape'], g.client); await signIn(b); ok((await b.text('n1')) === 'one\ntwo\nthree', 'the computer’s note is on the tablet');
  await a.p.bringToFront(); await a.p.click('#sync-btn'); await a.p.click('#g-copy'); await a.p.waitForFunction(() => document.querySelector('#g-copy').textContent === 'copied'); ok((await a.p.evaluate(() => navigator.clipboard.readText())) === g.client.secret, 'on the computer: the client secret, copied for the phone'); await a.p.click('.dlg button[value="close"]');
  const KEY = 'documents/doc-n1.json', body = () => JSON.parse(g.drive.get(KEY).text), there = () => body().note.blocks[0].text;
  // both save at the same moment: the computer's goes in just before the tablet's
  await b.edit('n1', 'one\ntwo\nthree\nfrom the tablet');
  g.race((f) => { const o = body(); o.note.blocks[0].text = 'from the computer\none\ntwo\nthree'; o.updated = new Date().toISOString(); g.write(f, Buffer.from(J(o))); });
  await b.sync(); ok((await b.text('n1')) === 'from the computer\none\ntwo\nthree\nfrom the tablet' && there() === await b.text('n1'), 'two devices save at the same moment: both changes are kept', [await b.text('n1'), there()]);
  await a.sync(); ok((await a.text('n1')) === await b.text('n1'), 'on both');
  // a file with the same name made twice
  const o = body(); o.note.blocks[0].text = 'a different start'; o.updated = '2026-12-01T00:00:00.000Z'; g.twin(KEY, J(o));
  await a.sync(); ok(g.drive.count(KEY) === 1 && (await a.text('n1')) === await b.text('n1') && [...g.drive.keys()].some((k) => k.startsWith('older copies/') && g.drive.get(k).text.includes('a different start')), 'made twice under one name: one is left, and the other is put aside', [...g.drive.keys()]);
  // a day of the journal made on both at once: every line
  await a.p.evaluate(() => { location.hash = ''; }); await a.p.click('#new-day'); await a.p.click('.jn-items .jn-item, .jn-ta'); await a.p.keyboard.type('Pour at 7'); await a.p.keyboard.press('Escape'); await a.p.evaluate(() => { location.hash = ''; }); await a.sync();
  const day = [...g.drive.keys()].find((k) => k.startsWith('day-')), d = JSON.parse(g.drive.get(day).text); d.items = [{ id: 'other', text: 'Crane at 9', indent: 0 }]; g.twin(day, J(d)); await a.sync(); await a.sync();
  const lines = JSON.parse(g.drive.get(day).text).items.map((x) => x.text).join(); ok(g.drive.count(day) === 1 && /Pour at 7/.test(lines) && /Crane at 9/.test(lines), 'a day’s page started on two devices at once: every line of both', lines);
  // Drive's list is behind
  await a.add('n2', 'Just made'); await a.sync(); g.behind('documents/doc-n2.json', 6); await a.sync(); await a.sync(); ok((await a.text('n2')) === 'Just made' && g.drive.count('documents/doc-n2.json') === 1, 'a list that doesn’t have a new file yet: the note isn’t taken for deleted, or sent twice'); await b.sync(); await b.sync(); g.behind('documents/doc-n2.json', 0);
  // the folder renamed and moved in Drive
  const root = g.folders().find((f) => f.appProperties.notesmith === 'root'); root.name = 'My notebook'; root.parents = ['SOMEWHERE']; await a.edit('n1', 'renamed'); await a.sync(); await b.sync(); ok(g.folders().filter((f) => f.appProperties.notesmith === 'root').length === 1 && (await b.text('n1')) === 'renamed', 'the folder renamed or moved in Drive: it’s still the one');
  // deleted here: in Drive's bin, not gone for good
  const id2 = g.drive.get('documents/doc-n2.json').file.id; await a.p.evaluate(() => { location.hash = '#/n/n2'; }); await a.p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'n2'); await a.p.click('#note-menu'); await a.p.click('.menu [data-v="delete"]'); await a.p.click('.dlg button[value="ok"]'); await a.p.waitForTimeout(200); await a.sync(); await b.sync();
  ok(g.files.get(id2).trashed && (await b.text('n2')) === null, 'a note deleted on the computer: gone on the tablet, and in Drive’s bin for 30 days');
  // a file bigger than 5 MB
  const size = 6 * 1024 * 1024; await a.p.evaluate(async (size) => { const m = await import('./js/db.js'), bytes = new Uint8Array(size); for (let i = 0; i < size; i += 1000) bytes[i] = i % 251; await m.media.put({ id: 'big', kind: 'file', name: 'Drawings.pdf', type: 'application/pdf', blob: new Blob([bytes], { type: 'application/pdf' }), size, modified: 9, added: new Date().toISOString(), t: Date.now() }); location.hash = '#/n/n1'; await new Promise((r) => setTimeout(r, 60)); const n = window.__notesmith.current; n.blocks.push({ id: 'fb', type: 'file', media: 'big', name: 'Drawings.pdf' }, { id: 'fe', type: 'text', text: '' }); n.updated = new Date().toISOString(); await window.__notesmith.flush(); location.hash = ''; }, size);
  await a.sync(); await a.sync(); await b.sync(); await b.sync(); const f = g.drive.get('files/big.pdf');
  ok(g.stats.big === 1 && f && f.data.length === size && f.data[251000] === 251000 % 251, 'a 6 MB file goes up in one piece'); ok(await b.p.evaluate(async (size) => { const m = await import('./js/db.js'), r = await m.media.load('big'); return !!r && r.blob.size === size && new Uint8Array(await r.blob.arrayBuffer())[251000] === 251000 % 251; }, size), 'and is the same on the tablet');
  const puts = g.stats.puts; for (const x of [a, b, a, b]) await x.sync(); ok(g.stats.puts === puts, 'then all is quiet', g.stats.puts - puts);
  ok(!a.errs.length && !b.errs.length, 'no errors', [a.errs, b.errs]); await a.c.close(); await b.c.close(); await g.close();
}
/** Notes deleted by mistake, brought back from Drive's bin: to a project, and by themselves. */
async function trash(browser) {
  const g = await mock.start(), signIn = async (d) => { await d.p.click('#sync-btn'); await d.p.click('.dlg button[value="ok"]'); await d.in(); await d.sync(); };
  const a = await open(browser, g, devices['iPhone 13'], g.client), p = a.p, projects = (d) => d.p.evaluate(() => window.__notesmith.notes.map((n) => `${n.id}:${n.project || ''}`).sort().join());
  await p.evaluate(async () => {
    const at = (k) => new Date(Date.now() - k * 864e5).toISOString(), left = at(1), x = document.createElement('canvas'); x.width = x.height = 30; const blob = await new Promise((r) => x.toBlob(r, 'image/jpeg')), m = await import('./js/db.js'); await m.media.put({ id: 'pic', blob, size: blob.size, type: 'image/jpeg', name: 'a.jpg', w: 30, h: 30, added: at(3) });
    const doc = (id, project, updated, more = []) => ({ id, type: 'note', title: 'Note ' + id, project, created: at(5), updated, style: {}, blocks: [{ id: id + 'b', type: 'text', text: 'Text of ' + id }, ...more] }), db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite');
    for (const n of [doc('k1', '45 Malta', left), doc('k2', '45 Malta', left, [{ id: 'ph', type: 'photo', media: 'pic', desc: 'Lobby', added: at(3) }, { id: 'k2c', type: 'text', text: '' }]), doc('k3', '', left), doc('k4', '', at(9)), { id: 'pg', type: 'page', title: 'Crane plan', project: '', created: at(5), updated: at(4), blocks: [], items: [{ id: 'l1', text: 'Two picks', indent: 0 }] }]) tx.objectStore('notes').put(n);
    await new Promise((r) => { tx.oncomplete = r; }); db.close();
  });
  await p.goto('about:blank'); await p.goto(URL_); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length === 5); await signIn(a); await a.sync();
  const b = await open(browser, g, { viewport: { width: 1200, height: 800 } }, g.client); await signIn(b); await b.sync(); await a.sync();
  for (const id of ['k2', 'k3', 'k4', 'pg']) { await p.evaluate((i) => { location.hash = '#/n/' + i; }, id); await p.waitForFunction((i) => window.__notesmith.current && window.__notesmith.current.id === i, id); await p.click('#note-menu'); await p.click('.menu [data-v="delete"]'); await p.click('.dlg button[value="ok"]'); await p.waitForFunction((i) => !window.__notesmith.notes.some((n) => n.id === i) && !/^#.n/.test(location.hash), id); }
  await a.sync(); await b.sync(); ok((await projects(a)) === 'k1:45 Malta' && (await projects(b)) === 'k1:45 Malta' && !g.drive.has('documents/doc-k2.json'), 'deleted on the phone: gone on both', [await projects(a), await projects(b)]);
  for (const f of g.files.values()) if (/^pic\./.test(f.name)) f.trashed = true;                     // the photo's file thrown out in Drive too
  await b.p.evaluate(async () => { const m = await import('./js/db.js'); await m.media.delete('pic'); });
  await b.p.click('.pl-i'); await b.p.click('[data-do="bring"]'); await b.p.waitForSelector('[data-part="bin"]');
  ok(J(await b.p.$$eval('[data-part="bin"] input', (e) => e.map((x) => x.value).sort())) === J(['bin:doc-k2', 'bin:doc-k3', 'bin:doc-k4', 'bin:page-pg']) && J(await b.p.$$eval('.br-l input:checked', (e) => e.map((x) => x.value).sort())) === J(['bin:doc-k2', 'bin:doc-k3']), 'the project’s page finds them in Drive’s trash, with its own and the one that left a folder with them ticked', await b.p.$$eval('.br-l input', (e) => e.map((x) => [x.value, x.checked])));
  if (process.env.OUT) await b.p.screenshot({ path: process.env.OUT + '/g-trash.png' });
  await b.p.click('.br-dlg button[value="ok"]'); await b.p.waitForFunction(() => /are in 45 Malta/.test(document.querySelector('#toast').textContent)); ok((await projects(b)) === 'k1:45 Malta,k2:45 Malta,k3:45 Malta' && (await b.text('k2')) === 'Text of k2', 'brought back, in the project', await projects(b));
  ok(await b.p.evaluate(async () => { const m = await import('./js/db.js'), r = await m.media.load('pic'); return !!(r && r.blob && r.blob.size); }), 'with its photo, which was in the trash too');
  await b.sync(); await b.sync(); await a.sync(); await a.sync(); ok((await projects(a)) === await projects(b) && g.drive.count('documents/doc-k2.json') === 1 && [...g.drive.keys()].some((k) => /^files\/pic\./.test(k)), 'and on the phone again, and in Drive', [await projects(a), [...g.drive.keys()]]);
  // from the menu, as they were
  await p.evaluate(() => { location.hash = ''; }); await p.click('#app-menu'); await p.click('.menu [data-v="deleted"]'); await p.waitForSelector('[data-part="bin"]'); ok(J(await p.$$eval('.br-l input', (e) => e.map((x) => x.value).sort())) === J(['bin:doc-k4', 'bin:page-pg']) && !(await p.$('.br-l input:checked')), '⋯ › Recently deleted: what’s still in the trash', await p.$$eval('.br-l input', (e) => e.map((x) => x.value)));
  await p.click('[data-all]'); await p.click('.br-dlg button[value="ok"]'); await p.waitForFunction(() => /2 notes restored/.test(document.querySelector('#toast').textContent)); await a.sync(); await b.sync(); ok((await projects(b)) === 'k1:45 Malta,k2:45 Malta,k3:45 Malta,k4:,pg:' && (await p.evaluate(() => window.__notesmith.notes.find((n) => n.id === 'pg').items[0].text)) === 'Two picks', 'restored as they were, a page too', await projects(b));
  await p.click('#app-menu'); await p.click('.menu [data-v="deleted"]'); await p.waitForFunction(() => /None in Google Drive/.test(document.querySelector('.br-bin').textContent)); ok(true, 'then there’s nothing left to restore'); await p.click('.br-dlg button[value="cancel"]');
  // a page's project goes to the other devices
  await p.evaluate(() => { location.hash = '#/p/45 Malta'; }); await p.waitForSelector('.pp-top'); await p.click('[data-do="bring"]'); await p.click('.br-l label:has-text("Crane plan")'); await p.click('.br-dlg button[value="ok"]'); await p.waitForFunction(() => /is in 45 Malta/.test(document.querySelector('#toast').textContent)); await a.sync(); await b.sync(); ok(/pg:45 Malta/.test(await projects(b)), 'a page put in a project: on the other device too', await projects(b));
  ok(!a.errs.length && !b.errs.length, 'no errors', [a.errs, b.errs]);
}

(async () => {
  const browser = await chromium.launch(), only = process.argv[2], run = (n, f) => (!only || only === n ? f(browser).catch((e) => ok(false, `${n} stopped`, e.stack)) : null);
  await Promise.all([run('signin', signin), run('builtin', builtin), run('drive', drive), run('trash', trash)]);
  await browser.close(); console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})();
