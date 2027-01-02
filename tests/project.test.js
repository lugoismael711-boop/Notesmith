// A page for each project: what's on it, what's made from it, lines filed under it, and the projects in the list.
// Run: node tests/project.test.js [computer|making|phone|words|adding|apart]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };

/** Two projects with everything on them, saved as if written before. */
const seed = (p) => p.evaluate(async () => {
  const pad = (k) => String(k).padStart(2, '0'), day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }, iso = (k, t = '10:00') => new Date(day(k) + 'T' + t).toISOString();
  const A = (o) => ({ owner: '', status: 'open', done: o.status === 'closed', note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], due: '', created: day(-20), ...o }), T = (id, text = '') => ({ id, type: 'text', text });
  const P = [['Sam Hill', 'Builder', 'present'], ['Maria Lopez', 'Apex Electric', 'present'], ['Dana Cole', 'Architect', 'absent']];
  const mt = (o) => ({ series: '', number: 0, when: '', attendees: [], dropped: [], actions: [], location: '', purpose: '', next: '', actionsAt: '', ...o }), ppl = P.map(([name, company, at]) => ({ name, company, at }));
  const doc = (id, type, title, project, k, blocks = [T(id + 't')], o = {}) => ({ id, type, title, project, created: iso(k), updated: iso(k), blocks, ...o });
  // pictures and sounds
  const pic = async (c) => { const x = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }), g = x.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff8'; g.fillRect(80, 200, 480, 30); g.fillRect(200, 60, 30, 360); return new Promise((r) => x.toBlob(r, 'image/jpeg', 0.8)); };
  const wav = (s) => { const n = 8000 * s, b = new DataView(new ArrayBuffer(44 + n)), w = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); b.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); w(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128 + 20 * Math.sin(i / 4)); return new Blob([b], { type: 'audio/wav' }); };
  const med = [], ph = [];
  for (let i = 0; i < 7; i++) { const blob = await pic(['#7d98ad', '#a58f6c', '#7f9179', '#8a8380', '#6d86a3', '#b08a6a', '#6f7f6a'][i]); med.push({ id: 'pic' + i, kind: 'photo', blob, name: `p${i}.jpg`, type: 'image/jpeg' }); ph.push({ id: 'pb' + i, type: 'photo', media: 'pic' + i, name: `p${i}.jpg`, desc: ['Rebar, L2 deck', 'Stair B landing', 'Storefront opening', 'Panel room', 'Roof drain', '', 'Curb'][i], taken: iso(-3 - i), w: 640, h: 480 }); }
  for (const [id, name, s] of [['snd1', 'walk.wav', 3], ['snd2', 'r.wav', 2]]) med.push({ id, kind: 'file', blob: wav(s), name, type: 'audio/wav', size: 1, modified: 1 });
  med.push({ id: 'pdf1', kind: 'file', blob: new Blob(['RFI 041: the landing is 2 inches short.'], { type: 'text/plain' }), name: 'RFI 041 - Stair landing.txt', type: 'text/plain', size: 39, modified: 1 });
  const att = { id: 'af1', media: 'pdf1', name: 'RFI 041 - Stair landing.txt' }, c = { carried: true, from: 1 };
  const one = [A({ id: 'a1', seq: 1, text: 'Submit the panel schedule for approval', owner: 'Maria Lopez', due: day(-14) }), A({ id: 'a2', seq: 2, text: 'Done since', owner: 'Maria Lopez', due: day(-9) }), A({ id: 'a3', seq: 3, text: 'Answer RFI 041, stair landing', owner: 'Dana Cole', due: day(-5), files: [att] })];
  const two = [A({ ...one[0], ...c }), A({ ...one[1], ...c, status: 'closed', done: true }), A({ ...one[2], ...c }), A({ id: 'b1', seq: 1, text: 'Send the updated lookahead', owner: 'Sam Hill', due: day(-1), nextAct: 'Add the crane days', nextOwner: 'Sam Hill' }),
    A({ id: 'b2', seq: 2, text: 'Send the riser shop drawings', owner: 'Tom Reed', due: day(6) }), A({ id: 'b3', seq: 3, text: 'Door schedule', owner: '', due: 'TBD', status: 'hold' }), A({ id: 'b4', seq: 4, text: 'Price the lobby lighting <option B>', owner: 'Dana Cole', due: day(9) })];
  const notes = [
    doc('m1', 'meeting', 'OAC Meeting #1', 'Maple St', -14, undefined, { meeting: mt({ series: 'OAC Meeting', number: 1, when: iso(-14), attendees: ppl, actions: one }) }),
    doc('m2', 'meeting', 'OAC Meeting #2', 'Maple St', -7, undefined, { meeting: mt({ series: 'OAC Meeting', number: 2, when: iso(-7), attendees: ppl, actions: two, location: 'Site trailer', next: iso(5) }) }),
    doc('m2a', 'agenda', 'OAC Meeting #2', 'Maple St', -7, undefined, { agendaOf: 'm2', meeting: mt({ series: 'OAC Meeting', number: 2, when: iso(-7), attendees: ppl, actions: two }) }),
    doc('e1', 'meeting', 'Electrical coordination #4', 'Maple St', -9, undefined, { meeting: mt({ series: 'Electrical coordination', number: 4, when: iso(-9), attendees: ppl.slice(0, 2).map(({ at, ...x }) => x), actions: [] }) }),
    doc('s1', 'site', 'Site visit, L2 deck', 'Maple St', -2, [T('s1a', 'Walked the deck'), ...ph.slice(0, 6).flatMap((b, i) => [b, T('s1x' + i)])]),
    doc('n1', 'note', 'Lobby lighting options', 'Maple St', -12, [T('n1a', 'Three fixtures to price'), { id: 'fa', type: 'file', media: 'snd1', name: 'Walk with the super.wav' }, T('n1b'), ph[6], T('n1c')]),
    doc('p9', 'meeting', 'Check-In #3', 'Pier 9', -4, undefined, { meeting: mt({ series: 'Check-In', number: 3, when: iso(-4), attendees: [{ name: 'Sam Hill', company: '' }], actions: [A({ id: 'g1', seq: 1, text: 'Order the piles', owner: 'Tom Reed', due: day(3) })] }) }),
    doc('o1', 'note', 'Not of a project', '', -1),
    { id: 'j1', type: 'journal', title: '', day: day(-3), created: iso(-3), updated: iso(-3), blocks: [T('j1t')], items: [{ id: 'l1', text: 'Crane comes off the lot Friday [[Maple St]]', indent: 0 }, { id: 'l2', text: 'Something else', indent: 0 }, { id: 'l3', text: '[[maple st]]', indent: 0 }, { id: 'l4', text: 'TODO Call the **inspector**', indent: 1 }, { id: 'l5', text: 'Badge at gate B', indent: 1 }, { id: 'l6', text: '[Recording 2:15 PM · 0:02](sound:snd2) [[Maple St]]', indent: 0 }] },
  ];
  const db = await new Promise((res, rej) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction(['notes', 'media'], 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); for (const m of med) tx.objectStore('media').put(m);
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close();
});

const md = (p, k) => p.evaluate((k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' }); }, k);
/** A card: its heading, and each row's name, small print and date. */
const card = (p, id) => p.evaluate((id) => { const c = document.querySelector(`.pp-c[data-card="${id}"]`), t = (e, s) => { const x = e.querySelector(s); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };
  return c && { head: t(c, 'h2'), rows: [...c.querySelectorAll('li')].map((r) => [t(r, '.pp-t'), t(r, 'small'), t(r, '.pp-d')]) }; }, id);
const names = async (p, id) => { const c = await card(p, id); return c && c.rows.map((r) => r[0]); };
const hash = (p) => p.evaluate(() => decodeURIComponent(location.hash));
const noteNow = (p) => p.evaluate(() => { const id = location.hash.slice(4), n = window.__notesmith.notes.find((x) => x.id === id); return n && JSON.parse(JSON.stringify(n)); });
async function start(browser, o, prefs = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...o });
  await c.addInitScript((prefs) => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false', ...prefs })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, prefs);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack || e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length);
  return { c, p, errs };
}
const open = async (p, name) => { await p.click(`.pl-i:has-text("${name}")`); await p.waitForFunction((n) => { const h = document.querySelector('.pp-top h1'); return h && h.textContent === n; }, name); };
const PEOPLE = J({ 'maple st': { name: 'Maple St', people: [{ name: 'Sam Hill', company: 'Builder' }, { name: 'Maria Lopez', company: 'Apex Electric' }, { name: 'Ann Wu', company: 'City' }] } });
/** A microphone that isn't there: a tone. */
const fakeMic = (p) => p.evaluate(() => { const ac = new AudioContext(), o = ac.createOscillator(), d = ac.createMediaStreamDestination(); o.connect(d); o.start(); navigator.mediaDevices.getUserMedia = async () => d.stream.clone(); });
const jpg = (p) => p.evaluate(() => { const x = Object.assign(document.createElement('canvas'), { width: 200, height: 150 }); x.getContext('2d').fillRect(0, 0, 200, 150); return x.toDataURL('image/jpeg').split(',')[1]; }).then((b) => Buffer.from(b, 'base64'));

async function computer(browser) {
  console.log('on a computer');
  const { c, p, errs } = await start(browser, { viewport: { width: 1320, height: 900 } }, { projectPeople: PEOPLE });
  // ---- the list
  ok(J(await p.$$eval('.pl-i', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ').trim()))) === J(['Maple St 5 docs 3 late 6 open', 'Pier 9 1 doc 1 open']), 'the projects are above the documents, the one last worked on first, with what’s open and late', await p.$$eval('.pl-i', (e) => e.map((x) => x.innerText)));
  await p.click('.pl-h'); ok(!(await p.isVisible('.pl-i')), 'they fold away'); await p.reload(); await p.waitForSelector('.pl-h'); ok(!(await p.isVisible('.pl-i')), 'and stay folded'); await p.click('.pl-h');
  await p.fill('#search', 'pier'); ok(J(await p.$$eval('.pl-i b', (e) => e.map((x) => x.textContent))) === J(['Pier 9']), 'search finds a project by name'); await p.fill('#search', 'zzz'); ok(!(await p.isVisible('.pl')) && await p.isVisible('.no-match'), 'and shows none when none match'); await p.fill('#search', '');
  // ---- the page
  await open(p, 'Maple St');
  ok((await hash(p)) === '#/p/Maple St' && await p.isVisible('.pl-i.current:has-text("Maple St")'), 'a project opens its page, marked in the list');
  ok(!(await p.isVisible('#note-title')) && !(await p.isVisible('#blocks')) && !(await p.isVisible('#undo')) && !(await p.isVisible('#note-menu')), 'with nothing of a document on it');
  ok(/2 meeting series · 5 documents/.test(await p.textContent('.pp-sub')), 'it says what there is (an agenda kept as it was isn’t counted)', await p.textContent('.pp-sub'));
  const nx = (await p.textContent('.pp-next')).replace(/\s+/g, ' ');
  ok(/OAC Meeting #3/.test(nx) && /10:00 AM · Site trailer · 6 open items to review/.test(nx) && /Start agenda/.test(nx), 'the next meeting: the day the last one set, where, and what’s to review', nx);
  const it = await card(p, 'items');
  ok(/^Open items 6 3 overdueSee all$/.test(it.head) && it.rows.length === 5 && it.rows[0][0] === 'Submit the panel schedule for approval', 'the open items, the latest first, five at first', it);
  ok(J(it.rows[0].slice(1)) === J(['1.01 · Maria Lopez', await md(p, -14)]) && /^2\.01 · YouNext: Add the crane days/.test(it.rows[2][1]) && (await p.$$('.pp-d.late')).length === 3, 'with their number, whose they are (or You), the next step and the target', it.rows);
  ok(it.rows[4][0] === 'Price the lobby lighting <option B>', 'words are words, never code');
  await p.click('[data-card="items"] .pp-l'); const all_ = await card(p, 'items'); ok(all_.rows.length === 6 && /On hold/.test(all_.rows[5][1]) && /^2\.03 · Nobody yet/.test(all_.rows[5][1]) && /Show less/.test(all_.head), 'See all shows the rest, those on hold last', all_);
  await p.click('[data-card="items"] .pp-l'); ok((await card(p, 'items')).rows.length === 5, 'and back');
  const kinds = () => p.$$eval('.pp-k > .pp-r', (e) => e.map((x) => [...x.querySelectorAll('.mt-code, .pp-t, small, .pp-d')].map((y) => y.textContent.replace(/\s+/g, ' ').trim())));
  const k = await kinds(); ok(J(k.map((x) => x.slice(0, 2))) === J([['OAC', 'OAC Meeting'], ['CRD', 'Electrical coordination']]) && /^2 meetings · next is #3 · \w/.test(k[0][2]) && k[0][3] === '3 late6 open' && k[1][2] === '1 meeting · next date not set' && k[1][3] === '', 'its meetings by kind: how many, when the next is, what’s open', k);
  ok(!(await p.$('.pp-km')), 'folded, as there are two kinds'); const top = await p.evaluate(() => document.querySelector('.pp-k').getBoundingClientRect().top);
  await p.click('.pp-k:nth-child(1) > .pp-r'); ok(Math.abs(await p.evaluate(() => document.querySelector('.pp-k').getBoundingClientRect().top) - top) < 1, 'a kind opens in place, without moving the page');
  const m1 = (await card(p, 'meetings')).rows; ok(J(m1.slice(1, 4)) === J([['OAC Meeting #2', 'Minutes · 2 attended', await md(p, -7)], ['↳ Its agenda, as it was', '', ''], ['OAC Meeting #1', 'Minutes · 2 attended', await md(p, -14)]]), 'its meetings, the newest first, with who came and the agenda as it was', m1);
  const nt = await card(p, 'notes');
  ok(J(nt.rows.map((r) => r[0])) === J(['Site visit, L2 deck', '“Crane comes off the lot Friday”', '☐ “Call the inspector”', '“Badge at gate B”', 'Lobby lighting options']) && /From /.test(nt.rows[1][1]) && nt.rows[0][1] === 'Site visit notes · 6 photos', 'its notes, with the lines filed under it, and the lines under its name', nt);
  const rc = await card(p, 'recs'); ok(J(rc.rows.map((r) => r[0])) === J(['Recording 2:15 PM', 'Walk with the super']) && /0:02 long$/.test(rc.rows[0][1]) && rc.rows[1][1] === 'On Lobby lighting options', 'its recordings, from days and from notes', rc);
  const pe = await card(p, 'people'); ok(J(pe.rows.map((r) => r.slice(0, 2))) === J([['Dana Cole', '2 open · 1 overdue'], ['Sam Hill', 'Builder · You · 1 open · 1 overdue'], ['Maria Lopez', 'Apex Electric · 1 open · 1 overdue'], ['Tom Reed', '1 open'], ['Ann Wu', 'City']]) || J(pe.rows.map((r) => r[0]).sort()) === J(['Ann Wu', 'Dana Cole', 'Maria Lopez', 'Sam Hill', 'Tom Reed']), 'its people, and anyone else who owes something', pe);
  ok((await p.$$('.pp-mail')).length === 3, 'with ✉ by those who owe something (not you)');
  ok(J((await card(p, 'files')).rows) === J([['RFI 041 - Stair landing.txt', '1.03 · OAC Meeting #2', await md(p, -7)]]), 'a file on an action item is there once, where it is now', await card(p, 'files'));
  // ---- photos
  await p.waitForFunction(() => [...document.querySelectorAll('.pp-ph img')].every((i) => i.naturalWidth > 0));
  ok((await p.$$('.pp-ph button')).length === 4 && (await p.textContent('.pp-ph button')).trim() === 'Rebar, L2 deck', 'the newest four photos, with their descriptions');
  await p.click('[data-card="photos"] .pp-l'); ok((await p.$$('.pp-ph button')).length === 7, 'All 7 shows them all');
  await p.click('.pp-ph button:nth-child(7)'); await p.waitForSelector('.viewer');
  ok(/7 of 7/.test(await p.textContent('.pv-count')) && J(await p.$$eval('.pv-actions button', (e) => e.map((x) => x.dataset.a))) === J(['open', 'share']), 'a photo opens big, with its note and Save / Share', await p.$$eval('.pv-actions button', (e) => e.map((x) => x.dataset.a)));
  await p.click('.pv-actions [data-a="open"]'); await p.waitForSelector('#note-title:visible'); ok((await hash(p)) === '#/n/n1' && !(await p.$('.viewer')) && !(await p.isVisible('#note-proj')), '↗ opens the note it’s on');
  await p.goBack(); await p.waitForSelector('.pp-top'); ok(await p.isVisible('.pp-next'), 'and back is the project’s page');
  // ---- where things open
  const at = async (sel, want, m) => { await p.click(sel); await p.waitForFunction((w) => location.hash === w, want).catch(() => {}); ok((await hash(p)) === want, m, await hash(p)); };
  await at('[data-card="items"] li:nth-child(2) .pp-r', '#/n/m2', 'an open item opens in its meeting'); await p.waitForSelector('.ai-flash'); ok((await p.getAttribute('.ai-flash', 'data-ai')) === 'a3', 'at that item'); await p.goBack(); await p.waitForSelector('.pp-top');
  await p.evaluate(() => { document.querySelector('#note-scroll').scrollTop = 120; });
  await at('[data-card="notes"] li:nth-child(4) .pp-r', '#/n/j1', 'a line opens on its day'); await p.waitForSelector('.jn-flash'); ok((await p.getAttribute('.jn-flash', 'data-id')) === 'l5', 'at that line'); await p.goBack(); await p.waitForSelector('.pp-top');
  ok((await p.evaluate(() => document.querySelector('#note-scroll').scrollTop)) > 60, 'coming back is where you were on the page');
  await p.click('[data-card="files"] .pp-r'); await p.waitForSelector('.file-viewer'); await p.waitForFunction(() => /2 inches short/.test(document.querySelector('.file-viewer').innerText)); ok((await hash(p)) === '#/p/Maple St', 'a file opens big, here'); await p.keyboard.press('Escape');
  await p.click('.pp-km [data-do="series"]'); await p.waitForSelector('.series-dlg'); ok(/Meetings \(2\)/.test(await p.textContent('.series-dlg')), 'All its meetings, items and topics: the series log'); await p.click('.series-dlg button[value="cancel"]');
  // ---- recordings
  await p.click('.pp-rec:nth-child(1) .pp-play'); await p.waitForFunction(() => { const a = document.querySelector('.pp-rec audio'); return a && a.currentTime > 0.1; });
  ok((await p.textContent('.pp-rec:nth-child(1) .pp-play')) === '❚❚' && Math.abs((await p.$eval('.pp-rec audio', (a) => a.duration)) - 2) < 0.1, '▶ plays a recording there');
  await p.click('.pp-rec:nth-child(2) .pp-play'); await p.waitForFunction(() => { const [a, b] = document.querySelectorAll('.pp-rec audio'); return a && b && a.paused && !b.paused; }); ok(true, 'one at a time');
  await p.click('.pp-rec:nth-child(2) .pp-play'); await p.waitForFunction(() => document.querySelectorAll('.pp-rec audio')[1].paused && document.querySelector('.pp-rec:nth-child(2) .pp-play').textContent === '▶').catch(() => {}); ok((await p.textContent('.pp-rec:nth-child(2) .pp-play')) === '▶', 'and stops');
  if (OUT) await p.screenshot({ path: `${OUT}/project-computer.png` });
  // ---- people
  await p.click('.pp-mail[data-who="dana cole"]'); await p.waitForSelector('.fu-dlg'); const mail = await p.inputValue('#fu-text');
  ok(/RFI 041/.test(mail) && /lobby lighting/.test(mail) && !/piles/.test(mail), '✉ writes what someone owes on this project', mail); await p.click('.fu-dlg button[value="cancel"]');
  await p.click('.pp-mail[data-who="tom reed"]'); await p.waitForSelector('.fu-dlg'); ok(!/piles/.test(await p.inputValue('#fu-text')), 'and nothing of another one'); await p.click('.fu-dlg button[value="cancel"]');
  await p.click('[data-card="people"] h2 .pp-l'); await p.waitForSelector('.pd-dlg'); await p.click('.pd-p:has(b:text-is("Ann Wu")) .pd-r'); await p.click('.pd-off'); await p.click('.pd-add'); await p.fill('[data-k="name"]', 'Lee <Park>'); await p.fill('[data-k="co"]', 'Harbor Plumbing'); await p.keyboard.press('Enter'); await p.click('.pd-add'); await p.fill('[data-k="name"]', 'Typed Only'); await p.click('.pd-dlg button[value="ok"]');
  await p.waitForFunction(() => /Lee <Park>/.test(document.querySelector('#note-proj').textContent)); await p.evaluate(() => { const b = document.querySelector('[data-do="all:people"]'); if (b) b.click(); });
  const pn = await names(p, 'people'); ok(pn.includes('Lee <Park>') && pn.includes('Typed Only') && !pn.includes('Ann Wu') && pn.includes('Maria Lopez'), 'people are added and taken off', pn);
  // ---- search
  await p.click('[data-do="find"]'); await p.waitForSelector('.qs'); ok((await p.getAttribute('.qs-in', 'placeholder')) === 'Search Maple St' && !/Pier|Not of/.test(await p.textContent('.qs-list')), '🔍 looks in this project only', await p.textContent('.qs-list'));
  await p.fill('.qs-in', 'crane'); ok(/Crane comes off/.test(await p.textContent('.qs-list')), 'in its lines'); await p.fill('.qs-in', 'storefront'); ok(/Site visit, L2 deck/.test(await p.textContent('.qs-list')), 'and in its photos’ descriptions'); await p.fill('.qs-in', 'piles'); ok(/Nothing in Maple St has “piles”/.test(await p.textContent('.qs-list')), 'and nowhere else'); await p.keyboard.press('Escape');
  ok(!errs.length, 'no errors', errs); await c.close();
}

async function making(browser) {
  console.log('making things, and lines filed under a project');
  const { c, p, errs } = await start(browser, { viewport: { width: 1320, height: 900 } }, { projectPeople: PEOPLE }), at = async (sel, want, m) => { await p.click(sel); await p.waitForFunction((w) => location.hash === w, want).catch(() => {}); ok((await hash(p)) === want, m, await hash(p)); };
  await open(p, 'Maple St');
  await p.click('.pp-acts [data-do="note"]'); await p.waitForSelector('dialog.dlg'); ok((await p.inputValue('dialog [name="project"]')) === 'Maple St', '＋ New note has the project filled in'); await p.fill('#info-title', 'Hoist plan'); await p.click('dialog button[value="ok"]');
  await p.waitForFunction(() => /^#\/n\//.test(location.hash)); ok((await noteNow(p)).project === 'Maple St' && (await p.textContent('#note-project')) === 'Maple St', 'and it’s the project’s');
  await p.click('#note-project'); await p.waitForSelector('.pp-top'); ok((await names(p, 'notes'))[0] === 'Hoist plan', 'the project’s name on a document opens its page, with the note on it');
  await fakeMic(p); await p.click('[data-do="rec"]'); await p.waitForSelector('#rec-bar'); ok((await hash(p)) === '#/p/Maple St', '🎙 records from the page'); await p.waitForTimeout(1300); await p.click('.rec-stop'); await p.waitForFunction(() => /^#\/n\//.test(location.hash)); await p.waitForSelector('.blk-file');
  const rn = await noteNow(p), rb = rn.blocks.find((b) => b.type === 'file'); ok(rn.project === 'Maple St' && /^Recording, /.test(rn.title) && rb.ms > 900 && /^Maple St – recording/.test(rb.name), 'the recording is on a note of its own, of the project', rn);
  await p.goBack(); await p.waitForSelector('.pp-top'); ok(/^Recording, /.test((await names(p, 'recs'))[0]) && /0:01 long/.test((await card(p, 'recs')).rows[0][1]), 'and first in its recordings, with how long it is', await card(p, 'recs'));
  await fakeMic(p); const k0 = await p.evaluate(() => window.__notesmith.notes.length); await p.click('[data-do="rec"]'); await p.waitForSelector('#rec-bar'); await p.click('.rec-x'); await p.click('dialog button.primary, dialog button.danger'); await p.waitForSelector('#rec-bar', { state: 'detached' }); ok((await p.evaluate(() => window.__notesmith.notes.length)) === k0, 'one thrown away leaves no empty note');
  const buf = await jpg(p), shoot = async (n) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-do="photos-add"]')]); await fc.setFiles(Array.from({ length: n }, (_, i) => ({ name: `x${i}.jpg`, mimeType: 'image/jpeg', buffer: buf }))); await p.waitForFunction(() => /^#\/n\//.test(location.hash) && document.querySelectorAll('.blk-photo').length); };
  await shoot(2); const pn1 = await noteNow(p); ok(pn1.project === 'Maple St' && /^Photos, /.test(pn1.title) && pn1.blocks.filter((b) => b.type === 'photo').length === 2, '📷 puts photos on a note of the project'); await p.goBack(); await p.waitForSelector('.pp-top');
  await shoot(1); await p.waitForFunction(() => document.querySelectorAll('.blk-photo').length === 3); ok((await noteNow(p)).id === pn1.id, 'more the same day go on the same note'); await p.goBack(); await p.waitForSelector('.pp-top'); ok(/All 10/.test((await card(p, 'photos')).head), 'and they’re all on the page');
  await p.click('.pp-next .wt-mail'); await p.waitForFunction(() => /^#\/n\//.test(location.hash)); const ag = await noteNow(p); ok(ag.type === 'agenda' && ag.title === 'OAC Meeting #3' && ag.project === 'Maple St' && ['a1', 'a3', 'b1', 'b2', 'b3', 'b4'].every((id) => ag.meeting.actions.some((a) => a.id === id)) && !ag.meeting.actions.some((a) => a.id === 'a2'), '＋ Start agenda makes the next meeting’s, with the open items', ag.meeting.actions.map((a) => a.id));
  await p.goBack(); await p.waitForSelector('.pp-top'); ok((await p.textContent('.pp-next .wt-mail')) === 'Open agenda' && !(await names(p, 'meetings')).includes('OAC Meeting #3'), 'and then it’s Open agenda'); await at('.pp-next .wt-mail', '#/n/' + ag.id, 'which opens it');
  // ---- lines filed under a project
  await p.click('#new-day'); await p.waitForSelector('.jn-today-pill'); const ready = await p.waitForSelector('.jn-ta', { timeout: 3000 }).then(() => true, () => false); ok((await p.textContent('.jn-forb')).includes('Maple St') && ready, 'Today is the project’s that was open last, ready to write on', [await p.textContent('.jn-forb'), ready]); await p.click('.jn-forb'); await p.click('.menu [data-v="all"]'); await p.waitForSelector('.jn-forb:has-text("All projects")'); await p.waitForSelector('.jn-ta'); const y0 = await p.$eval('.jn-help', (e) => e.getBoundingClientRect().top); await p.keyboard.type('Hoist inspection Monday');
  ok((await p.textContent('.jn-projb')) === '＋ Project' && Math.abs((await p.$eval('.jn-help', (e) => e.getBoundingClientRect().top)) - y0) < 1, 'a line being written has ＋ Project by it, and nothing moves');
  await p.click('.jn-projb'); ok(J(await p.$$eval('.menu button', (e) => e.map((x) => x.textContent.trim())).then((l) => l.sort())) === J(['Maple St', 'Pier 9']), 'it offers the projects'); await p.click('.menu button:has-text("Pier 9")'); await p.waitForSelector('.jn-proj');
  ok((await p.textContent('.jn-proj')) === 'Pier 9' && (await p.evaluate(() => window.__notesmith.notes.find((n) => n.type === 'journal' && n.items.some((i) => i.text === 'Hoist inspection Monday [[Pier 9]]')) !== undefined)), 'the line has the project on it');
  await p.click('.jn-item .jn-md', { position: { x: 20, y: 8 } }); await p.waitForSelector('.jn-projb'); ok((await p.textContent('.jn-projb')) === 'Pier 9', 'and the button says which'); await p.click('.jn-projb'); await p.click('.menu button:has-text("Maple St")'); await p.waitForFunction(() => { const x = document.querySelector('.jn-proj'); return x && x.textContent === 'Maple St'; }); ok((await p.$$('.jn-proj')).length === 1, 'another one takes its place');
  await p.click('.jn-proj'); await p.waitForSelector('.pp-top'); ok((await hash(p)) === '#/p/Maple St' && (await names(p, 'notes')).includes('“Hoist inspection Monday”'), 'a project’s name on a line opens its page, with the line there');
  await p.click('#new-day'); await p.waitForSelector('.jn-forb:has-text("Maple St")'); ok(!(await p.$('.jn-proj')) && /^Hoist inspection Monday$/.test((await p.textContent('.jn-items .jn-md')).trim()), 'on the project’s Today its name isn’t on each line');
  await p.click('.jn-item .jn-md', { position: { x: 20, y: 8 } }); ok((await p.textContent('.jn-projb')) === 'Maple St', 'though the line’s button says it'); await p.click('.jn-projb'); await p.click('.menu button:has-text("Take it off")'); await p.waitForFunction(() => !/Hoist/.test(document.querySelector('.jn-items').textContent)); ok(/1 more line outside it/.test(await p.textContent('.jn-else')), 'taken off, it’s with the lines outside the project'); await p.click('.jn-else'); await p.waitForSelector('.jn-items .jn-md:has-text("Hoist")'); ok(/^Hoist inspection Monday$/.test((await p.textContent('.jn-items .jn-md')).trim()), 'and it’s taken off');
  await p.click('.jn-item .jn-md', { position: { x: 20, y: 8 } }); await p.waitForSelector('.jn-ta'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('See [[map'); await p.waitForSelector('.jn-ac-i'); ok(/Maple St\s*Project/.test(await p.textContent('.jn-ac-i')), '[[ offers projects first', await p.textContent('.jn-ac')); await p.keyboard.press('Escape');
  await p.waitForSelector('.jn-wait details'); await p.click('[data-wt="project"]'); await p.click('button.wt-who[data-proj="Pier 9"]'); await p.waitForSelector('.pp-top'); ok((await p.textContent('.pp-top h1')) === 'Pier 9' && /No next meeting set/.test(await p.textContent('.pp-next')), 'Waiting on others, by project: its name opens its page');
  ok(!(await card(p, 'photos')) && !(await card(p, 'files')) && !(await card(p, 'recs')) && /None yet/.test((await p.textContent('[data-card="notes"]'))), 'what a project has none of isn’t shown');
  // ---- put away, and opened again
  await p.reload(); await p.waitForSelector('.pp-top'); ok((await p.textContent('.pp-top h1')) === 'Pier 9', 'opened again, it’s where you were');
  await p.evaluate(() => { location.hash = '#/p/' + encodeURIComponent('No such job'); }); await p.waitForFunction(() => document.querySelector('.pp-top h1').textContent === 'No such job'); ok(/Nothing here yet/.test(await p.textContent('.pp-sub')) && !(await card(p, 'items')), 'a project with nothing says so');
  await p.evaluate(() => { location.hash = '#/p/%E0%A4%A'; }); await p.waitForTimeout(100); ok(!errs.length, 'an address that’s broken does no harm');
  ok(!errs.length, 'no errors', errs); await c.close();
}

async function phone(browser) {
  console.log('on a phone');
  const { c, p, errs } = await start(browser, { ...devices['iPhone 13'] }, { projectPeople: PEOPLE });
  if (!(await p.isVisible('.pl-i'))) await p.click('#back');
  ok((await p.$eval('.pl-i', (e) => e.getBoundingClientRect().height)) >= 44, 'the projects are easy to tap');
  await p.tap('.pl-i:has-text("Maple St")'); await p.waitForSelector('.pp-top'); const wide = () => p.evaluate(() => { const s = document.querySelector('#note-scroll'); return s.scrollWidth - s.clientWidth; });
  ok((await wide()) <= 0 && (await p.$$eval('.pp-acts button', (e) => new Set(e.map((x) => Math.round(x.getBoundingClientRect().top))).size)) === 1, 'the page fits, its buttons on one row', await p.$$eval('.pp-acts button', (e) => e.map((x) => x.getBoundingClientRect().right)));
  ok((await p.$$eval('.pp-ph button', (e) => e.filter((x) => x.offsetWidth).length)) === 3, 'three photos across'); await p.tap('[data-card="photos"] .pp-l'); ok((await p.$$eval('.pp-ph button', (e) => e.filter((x) => x.offsetWidth).length)) === 7 && (await wide()) <= 0, 'and all of them when asked');
  if (OUT) await p.screenshot({ path: `${OUT}/project-phone.png` });
  ok(await p.isVisible('#rec-top'), '🎙 is at the top too'); await fakeMic(p); await p.tap('#rec-top'); await p.waitForSelector('#rec-bar'); await p.waitForTimeout(1200); await p.tap('.rec-stop'); await p.waitForSelector('.blk-file'); ok((await noteNow(p)).project === 'Maple St', 'and records for the project');
  await p.tap('#back'); await p.waitForSelector('.pp-top'); ok(true, '‹ goes back to the project'); await p.tap('#back'); await p.waitForSelector('#note-list', { state: 'visible' }); ok(await p.isVisible('.pl-i'), 'and then to the list');
  await p.tap('#new-day'); await p.waitForSelector('.jn-today-pill'); await p.tap('.jn-forb'); await p.tap('.menu [data-v="all"]'); await p.waitForSelector('.jn-forb:has-text("All projects")'); await p.tap('.jn-items .jn-md'); await p.waitForSelector('.jn-ta'); await p.keyboard.type('Long line about the elevator pit that goes on past the edge of the phone'); const b = await p.$eval('#jn-bar [data-jn="proj"]', (e) => { const r = e.getBoundingClientRect(); return { h: r.height, right: r.right }; });
  ok(b.h >= 34 && b.right <= 390, 'filing under a project is there, in reach', b); await p.tap('#jn-bar [data-jn="proj"]'); await p.tap('.menu button:has-text("Maple St")'); await p.waitForSelector('.jn-proj'); ok((await wide()) <= 0, 'and files the line');
  ok(!errs.length, 'no errors', errs); await c.close();
}

async function words(browser) {
  console.log('the words on a line');
  const c = await browser.newContext(), p = await c.newPage(); await p.goto(URL_);
  const r = await p.evaluate(async () => {
    const PR = await import('./js/project.js'), un = (t) => PR.untag(t, 'Maple St'), line = (t, n = ['Maple', 'Maple St', 'Pier 9']) => PR.lineProject(t, n);
    const fl = (texts, name = 'Maple St') => PR.filedLines([{ type: 'page', id: 'x', title: 'X', items: texts.map((t, i) => { const m = /^( *)(.*)$/.exec(t); return { id: 'i' + i, text: m[2], indent: m[1].length }; }) }], name).lines.map((l) => [l.text, l.done]);
    return [
      un('Crane [[Maple St]]') === 'Crane', un('[[Maple St]]: crane comes') === 'crane comes', un('TODO [[maple st]] call') === 'TODO call', un('Meet at [[Maple St]].') === 'Meet at Maple St.', un('The [[Maple St]] crane') === 'The Maple St crane', un('Crane #[[Maple St]]') === 'Crane', un('No tag') === 'No tag',
      line('x [[Maple St]]') === 'Maple St', line('x [[maple]]') === 'Maple', line('x [[Maple Street]]') === '', line('#Maple is on') === 'Maple', line('#Maples') === '', line('a#Maple') === '', line('none') === '', line('[[Pier 9]] and [[Maple]]') === 'Pier 9',
      PR.tagged('Crane', 'Pier 9') === 'Crane [[Pier 9]]', PR.tagged('Crane [[Maple St]]', 'Pier 9', 'Maple St') === 'Crane [[Pier 9]]', PR.tagged('', 'Pier 9') === '[[Pier 9]]', !PR.canTag('A [b]') && PR.canTag('A (b) + c'), PR.untag('x [[A (b) + c]]', 'A (b) + c') === 'x',
      JSON.stringify(fl(['DONE Pour [[Maple St]]', '[[Maple St]]', ' TODO One', '  deeper', ' Two', 'Other', '[[Maple St]]'])) === JSON.stringify([['Pour', true], ['One', false], ['Two', null]]),
    ];
  });
  ok(r.every(Boolean), 'a project on a line is found, taken off and changed', r.map((x, i) => x || i).filter((x) => x !== true)); await c.close();
}

/** Projects added by hand, renamed and taken away; documents put in one; and a folder deleted, with its documents kept in the project. */
async function adding(browser) {
  console.log('adding projects');
  for (const [where, o] of [['computer', { viewport: { width: 1320, height: 900 } }], ['phone', devices['iPhone 13']]]) {
    const { c, p, errs } = await start(browser, o), rows = () => p.$$eval('.pl-i b', (e) => e.map((x) => x.textContent)), toast = () => p.textContent('#toast'), dlg = () => p.waitForSelector('dialog[open] [name="newproject"]');
    const list = () => p.evaluate(() => { location.hash = ''; }), of = (id) => p.evaluate((id) => { const n = window.__notesmith.notes.find((x) => x.id === id); return n && [n.project || '', n.folder || '']; }, id);
    if (where === 'phone') ok(await p.evaluate(() => { const r = document.querySelector('.pl-add').getBoundingClientRect(); return r.height >= 44 && r.width >= 44 && document.documentElement.scrollWidth <= innerWidth; }), 'on a phone: ＋ Add is big enough to tap, and fits');
    await p.click('.pl-add'); await dlg(); await p.click('dialog[open] button[value="ok"]'); await p.waitForTimeout(100); ok((await rows()).length === 2, `${where}: ＋ Add with no name: nothing is added`);
    await p.click('.pl-add'); await dlg(); await p.keyboard.type('  Findley   Ave '); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelectorAll('.pl-i').length === 3);
    ok(J(await rows()) === J(['Findley Ave', 'Maple St', 'Pier 9']) && /Findley Ave is added/.test(await toast()), 'a project added by hand is in the list, with nothing in it yet', await rows());
    if (OUT) await p.screenshot({ path: `${OUT}/add-${where}-1.png` });
    await p.click('.pl-add'); await dlg(); await p.keyboard.type('findley ave'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /already/.test(document.querySelector('#toast').textContent)); ok((await rows()).length === 3, 'the same name again, in any case: there’s one of it');
    await p.reload(); await p.waitForSelector('.pl-i'); ok((await rows())[0] === 'Findley Ave', 'it’s kept');
    await open(p, 'Findley Ave'); ok(J(await p.$$eval('.pp-c', (e) => e.map((x) => x.dataset.card))) === J(['notes', 'meetings', 'people']) && /Nothing here yet/.test(await p.textContent('.pp-sub')), 'its page: where to start');
    if (OUT) await p.screenshot({ path: `${OUT}/add-${where}-2.png` });
    await p.click('[data-do="first"]'); await p.waitForSelector('dialog[open] [name="project"]'); ok((await p.inputValue('[name="project"]')) === 'Findley Ave' && (await p.$eval('[name="doctype"]:checked', (x) => x.value)) === 'agenda', '＋ New agenda: for this project'); await p.click('dialog[open] button[value="cancel"]');
    await p.click('[data-do="rename"]'); await dlg(); ok((await p.inputValue('[name="newproject"]')) === 'Findley Ave', 'Rename: starts with its name'); await p.fill('[name="newproject"]', 'Pier 9'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /already a project/.test(document.querySelector('#toast').textContent)); ok((await p.textContent('.pp-top h1')) === 'Findley Ave', 'not to another project’s name');
    await p.click('[data-do="rename"]'); await dlg(); await p.fill('[name="newproject"]', '120 Findley'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelector('.pp-top h1').textContent === '120 Findley'); ok((await hash(p)) === '#/p/120 Findley' && J(await p.evaluate(() => JSON.parse(localStorage.getItem('projects')))).includes('120 Findley') && !J(await p.evaluate(() => JSON.parse(localStorage.getItem('projects')))).includes('Findley Ave'), 'renamed');
    await p.click('[data-do="remove"]'); await p.waitForFunction(() => /is removed/.test(document.querySelector('#toast').textContent)); ok(!(await rows()).includes('120 Findley') && (await hash(p)) === '', 'taken away while it’s empty'); await p.click('#toast button'); await p.waitForFunction(() => [...document.querySelectorAll('.pl-i b')].some((x) => x.textContent === '120 Findley')); ok(true, 'and Undo');
    await open(p, 'Maple St'); ok(!(await p.$('[data-do="rename"], [data-do="remove"]')), 'a project with documents can’t be taken away from here'); await list();
    // ＋ New has it too, and a folded list opens for it
    await p.click('.pl-h'); ok(!(await p.isVisible('.pl-i')) && await p.isVisible('.pl-add'), 'folded: ＋ Add is still there'); await p.click('#new-note'); await p.click('.menu [data-v="project"]'); await dlg(); await p.keyboard.type('Lot 7'); await p.keyboard.press('Enter'); await p.waitForSelector('.pl-i'); ok((await rows())[0] === 'Lot 7', '＋ New › New project: the list opens to show it', await rows());
    // documents put in it
    await open(p, 'Lot 7'); await p.click('[data-do="bring"]'); await p.waitForSelector('.br-dlg'); ok(await p.isDisabled('.br-dlg button[value="ok"]') && /Sign in to sync/.test(await p.textContent('.br-say')), 'Add documents: nothing is ticked, and it says deleted notes need syncing');
    await p.click('.br-l label:has-text("Not of a project")'); ok((await p.textContent('.br-dlg button[value="ok"]')) === 'Add 1', 'it counts them'); await p.click('.br-dlg button[value="ok"]'); await p.waitForFunction(() => /is in Lot 7/.test(document.querySelector('#toast').textContent)); ok((await of('o1'))[0] === 'Lot 7' && J(await names(p, 'notes')) === J(['Not of a project']), 'it’s in the project, and on its page', await names(p, 'notes'));
    await p.click('#toast button'); await p.waitForFunction(() => !window.__notesmith.notes.find((x) => x.id === 'o1').project); ok((await names(p, 'notes')).length === 0, 'Undo takes it out again');
    // a folder with the project's name, deleted: what was in it is the project's
    const file = (ids, f) => p.evaluate(async ([ids, f]) => { const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'), s = tx.objectStore('notes'); for (const n of window.__notesmith.notes) if (ids.includes(n.id)) s.put({ ...JSON.parse(JSON.stringify(n)), folder: f }); await new Promise((r) => { tx.oncomplete = r; }); db.close(); localStorage.setItem('folders', JSON.stringify([f])); }, [ids, f]);
    const again = async () => { await p.goto('about:blank'); await p.goto(URL_); await p.waitForSelector('.folder-item'); }, drop = async () => { await p.click('.folder-item .fo-more'); await p.click('.menu [data-v="delete"]'); await p.waitForSelector('dialog[open]'); const t = await p.textContent('dialog[open]'); await p.click('dialog[open] button[value="ok"]'); await p.waitForFunction(() => !document.querySelector('.folder-item')); return t; };
    await file(['o1', 'n1', 's1'], 'Maple St'); await again(); const said = await drop();
    ok(/Nothing in it is deleted/.test(said) && /project page of Maple St/.test(said) && J(await of('o1')) === J(['Maple St', '']) && J(await of('n1')) === J(['Maple St', '']), 'a folder with a project’s name is deleted: its documents are all the project’s', [said, await of('o1')]);
    await p.click('#toast button'); await p.waitForSelector('.folder-item'); ok(J(await of('o1')) === J(['', 'Maple St']) && J(await of('n1')) === J(['Maple St', 'Maple St']), 'Undo: as they were');
    // one with another name (or deleted before this): the project's page offers what left it
    await file(['o1', 'n1', 's1'], 'Old job'); await again(); ok(/move to the top of the list/.test(await drop()) && (await of('o1'))[0] === '', 'another folder: its documents move to the list'); await open(p, 'Maple St'); ok(/1 document may belong here/.test(await p.textContent('.pp-left')), 'the project’s page says one that was with its documents isn’t on it');
    if (OUT) await p.screenshot({ path: `${OUT}/add-${where}-3.png` });
    await p.click('.pp-left .p'); await p.waitForSelector('.br-dlg'); ok(J(await p.$$eval('.br-l input:checked', (e) => e.map((x) => x.value))) === J(['o1']), 'that one is ticked'); if (OUT) await p.screenshot({ path: `${OUT}/add-${where}-4.png` }); ok(await p.evaluate(() => { const d = document.querySelector('.br-dlg'); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth; }), 'the list fits the screen');
    await p.click('.br-dlg button[value="ok"]'); await p.waitForFunction(() => /is in Maple St/.test(document.querySelector('#toast').textContent)); ok((await of('o1'))[0] === 'Maple St' && !(await p.$('.pp-left')), 'put back');
    await p.click('#toast button'); await p.waitForSelector('.pp-left'); await p.click('[data-do="skip"]'); await p.reload(); await p.waitForSelector('.pp-top'); ok(!(await p.$('.pp-left')), '“Not now” is remembered');
    // a folder of projects' folders
    await list(); await file(['o1'], 'Jobs/Pier 9'); await again(); await drop(); ok(J(await of('o1')) === J(['Pier 9', '']), 'a folder with a project’s folder in it is deleted: its documents are that project’s', await of('o1')); await p.click('#toast button'); await p.waitForSelector('.folder-item'); ok(J(await of('o1')) === J(['', 'Jobs/Pier 9']), 'and Undo');
    ok(!errs.length, 'no errors', errs); await c.close();
  }
}

/** A project's documents are on its page, not in the list as well; and a note goes in and out of a project. */
async function apart(browser) {
  console.log('a project’s documents on its page only');
  for (const [where, o] of [['computer', { viewport: { width: 1320, height: 900 } }], ['phone', devices['iPhone 13']]]) {
    const { c, p, errs } = await start(browser, o), phone = where === 'phone', ids = () => p.$$eval('#note-list .note-item', (e) => e.map((x) => x.dataset.id).sort().join()), toast = (re) => p.waitForFunction((r) => new RegExp(r).test(document.querySelector('#toast').textContent), re);
    const list = async () => { await p.evaluate(() => { location.hash = ''; }); await p.waitForFunction(() => !document.querySelector('.pp-top') && !window.__notesmith.current); }, of = (id) => p.evaluate((id) => window.__notesmith.notes.find((x) => x.id === id).project || '', id), more = async (v) => { await p.click('#note-menu'); await p.click(`.menu [data-v="${v}"]`); };
    await list(); ok((await ids()) === 'o1' && (await p.textContent('#note-count')) === '1 document', `${where}: the list has only what’s in no project`, [await ids(), await p.textContent('#note-count')]);
    if (OUT) await p.screenshot({ path: `${OUT}/apart-${where}-1.png` });
    await p.fill('#search', 'lobby'); ok(/n1/.test(await ids()), 'a search finds the projects’ documents too', await ids()); await p.fill('#search', '');
    await open(p, 'Maple St'); await p.click('.pp-k:nth-child(1) > .pp-r'); ok(J((await names(p, 'meetings')).slice(1, 3)) === J(['OAC Meeting #2', '↳ Its agenda, as it was']), 'its page has the kept agenda too, under its minutes'); if (OUT) await p.screenshot({ path: `${OUT}/apart-${where}-2.png`, fullPage: false });
    await p.click('.pp-copy button'); await p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'm2a'); ok(true, 'which opens');
    if (!phone) ok((await p.textContent('.pl-i.current b')) === 'Maple St', 'with a document open, its project is marked in the list');
    if (phone) { await p.tap('#back'); await p.waitForSelector('.pp-top'); ok(true, '‹ goes back to the project'); }
    // one opened from the list (a search): back to its project, where it's kept
    if (phone) { await list(); await p.fill('#search', 'lobby'); await p.tap('.note-item[data-id="n1"]'); await p.waitForFunction(() => window.__notesmith.current); await p.tap('#back'); await p.waitForSelector('.pp-top'); ok((await hash(p)) === '#/p/Maple St', 'one found by a search: ‹ goes to its project'); await p.tap('#back'); await p.waitForFunction(() => !location.hash.slice(1)); ok(true, 'and then to the list'); await p.fill('#search', ''); }
    // a note put in a project, and taken out
    await list(); await p.click('.note-item[data-id="o1"]'); await p.waitForFunction(() => window.__notesmith.current); await more('project'); ok(J(await p.$$eval('.menu button', (e) => e.map((x) => x.textContent.replace(/^✓\s*/, '').trim()))) === J(['Maple St', 'Pier 9', '＋ New project…']), 'Move to a project: pick one', await p.$$eval('.menu button', (e) => e.map((x) => x.textContent))); await p.click('.menu [data-v="p:Pier 9"]'); await toast('in Pier 9 now');
    ok((await of('o1')) === 'Pier 9' && (await ids()) === '' && /in their projects, above/.test(await p.textContent('.no-match')), 'it’s in the project, and not in the list', [await ids(), await p.$$eval('.no-match', (e) => e.map((x) => x.textContent))]);
    await p.click('#toast button'); await p.waitForFunction(() => !window.__notesmith.notes.find((x) => x.id === 'o1').project); ok((await ids()) === 'o1', 'Undo: back in the list');
    await more('project'); await p.click('.menu [data-v="new"]'); await p.waitForSelector('dialog[open] [name="newproject"]'); await p.keyboard.type('Lot 7'); await p.keyboard.press('Enter'); await toast('in Lot 7 now'); ok((await of('o1')) === 'Lot 7', 'or a new project'); await p.click('#note-menu'); ok(!(await p.$('.menu [data-v="move"]')) && await p.isVisible('.menu [data-v="project"]'), 'a project’s document isn’t put in a folder'); await p.click('.menu [data-v="project"]'); await p.click('.menu [data-v="out"]'); await toast('Taken out of Lot 7'); ok((await of('o1')) === '' && (await ids()) === 'o1', 'taken out: in the list again');
    // deleted: back on its project's page
    await open(p, 'Maple St').catch(async () => { await list(); await open(p, 'Maple St'); }); await p.click('.pp-c[data-card="notes"] .pp-r:has-text("Lobby lighting")'); await p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'n1'); await more('delete'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.pp-top'); ok((await hash(p)) === '#/p/Maple St' && !(await names(p, 'notes')).includes('Lobby lighting options'), 'deleted: back on the project’s page');
    await p.click('#toast button'); await p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'n1'); ok(true, 'Undo brings it back'); await list();
    // a folder of them
    await p.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'), s = tx.objectStore('notes'); for (const n of window.__notesmith.notes) if (['n1', 's1'].includes(n.id)) s.put({ ...JSON.parse(JSON.stringify(n)), folder: 'Jobs' }); await new Promise((r) => { tx.oncomplete = r; }); db.close(); });
    await p.goto('about:blank'); await p.goto(URL_); await p.waitForSelector('.folder-item'); await p.click('.folder-item .fo-open'); await p.waitForSelector('.no-match'); ok(/in the project Maple St/.test(await p.textContent('.no-match')), 'a folder whose documents are a project’s says where they are', await p.textContent('.no-match')); await p.click('.fb-crumb[data-folder=""]');
    // the list with everything, for who wants it
    await p.click('#sort-btn'); ok(!(await p.$('.menu [data-v="sort:project"]')), 'Sort: not by project, as they’re apart'); await p.click('.menu [data-v="projdocs"]'); await p.waitForFunction(() => document.querySelectorAll('#note-list .note-item').length > 3); ok(/m1/.test(await ids()), 'Sort › Projects’ documents here too: everything in the list', await ids()); await p.click('#sort-btn'); await p.click('.menu [data-v="projdocs"]'); await p.waitForFunction(() => document.querySelectorAll('#note-list .note-item').length === 1); ok(true, 'and off again');
    // one with the project's name in its title, and no project
    await p.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'), at = '2026-11-30T10:00:00.000Z', n = (id, title) => tx.objectStore('notes').put({ id, type: 'site', title, project: '', created: at, updated: at, style: {}, blocks: [{ id: id + 'b', type: 'text', text: 'x' }] }); n('t1', 'Maple St'); n('t2', 'Maple Street trees'); await new Promise((r) => { tx.oncomplete = r; }); db.close(); });
    await p.goto('about:blank'); await p.goto(URL_); await p.waitForSelector('.pl-i'); await open(p, 'Maple St'); ok(/^1 document may belong here/.test(await p.textContent('.pp-left')), 'the project’s page offers a note with its name', await p.textContent('.pp-left')); await p.click('.pp-left .p'); await p.waitForSelector('.br-dlg'); ok(J(await p.$$eval('.br-l input:checked', (e) => e.map((x) => x.value))) === J(['t1']), 'that one, and not one with a longer name'); await p.click('.br-dlg button[value="ok"]'); await toast('is in Maple St'); ok((await of('t1')) === 'Maple St', 'added');
    if (!phone) { // dragged onto a project
      await p.evaluate(() => { const dt = new DataTransfer(), a = document.querySelector('.note-item[data-id="o1"]'), b = [...document.querySelectorAll('.pl-i')].find((x) => /Pier 9/.test(x.textContent)), f = (e, t) => e.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); f(a, 'dragstart'); f(b, 'dragover'); f(b, 'drop'); f(document.body, 'dragend'); }); await toast('in Pier 9 now'); ok((await of('o1')) === 'Pier 9', 'on a computer: a note dragged onto a project goes in it');
    }
    ok(!errs.length, 'no errors', errs); await c.close();
  }
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), only = process.argv[2], parts = { computer, making, phone, words, adding, apart };
  for (const [k, f] of Object.entries(parts)) if (!only || only === k) { try { await f(browser); } catch (e) { ok(false, `${k} ran to its end`, (e.stack || e.message).split('\n').slice(0, 6).join(' | ')); } }
  await browser.close(); console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})();
