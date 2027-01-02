// Waiting on others: who owes what from every meeting, on today's page, and the follow-up email.
// Run: node tests/waiting.test.js [computer|phone|words]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };

/** Meetings of two projects, and one without, saved as if written before. `many`: that many more people. */
const seed = (p, many = 0) => p.evaluate(async (many) => {
  const pad = (k) => String(k).padStart(2, '0'), day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const A = (o) => ({ owner: '', status: 'open', done: o.status === 'closed', note: 'PRIVATE NOTE', nextAct: '', nextDue: '', nextOwner: '', files: [], due: '', created: day(-20), ...o });
  const mk = (id, title, project, series, number, when, people, actions, o = {}) => ({ id, title, type: 'meeting', project, created: day(when) + 'T15:00:00.000Z', updated: day(when) + 'T15:00:00.000Z', blocks: [{ id: id + 'b', type: 'text', text: '' }],
    meeting: { series, number, when: day(when) + 'T15:00:00.000Z', attendees: people.map(([name, company]) => ({ name, company })), dropped: [], actions, location: '', purpose: '', next: '', actionsAt: '' }, ...o });
  const P = [['Sam Hill', 'Builder'], ['Maria Lopez', 'Apex Electric'], ['Dana Cole', 'Architect']], c = { carried: true, from: 1 };
  const one = [A({ id: 'a1', seq: 1, text: 'Submit the panel schedule', owner: 'Maria Lopez', due: day(-14) }), A({ id: 'a2', seq: 2, text: 'Done since', owner: 'Maria Lopez', due: day(-9) }), A({ id: 'a3', seq: 3, text: 'My own', owner: 'Sam Hill', due: day(-3) })];
  const two = [A({ ...one[0], ...c }), A({ ...one[1], ...c, status: 'closed', done: true }), A({ ...one[2], ...c, nextAct: 'Price the option', nextOwner: 'Dana Cole', nextDue: day(4) }),
    A({ id: 'b1', seq: 1, text: 'Answer RFI 041 <stair> & landing', owner: 'Dana Cole (Architect), Maria Lopez', due: day(0) }), A({ id: 'b2', seq: 2, text: 'Door schedule', owner: 'Dana Cole', due: 'TBD', status: 'hold' }), A({ id: 'b3', seq: 3, text: 'Nobody yet', owner: 'TBD' }), A({ id: 'b4', seq: 4, text: 'Nobody at all' })];
  const notes = [mk('m1', 'OAC #1', 'Maple St', 'OAC Meeting', 1, -14, P, one), mk('m2', 'OAC #2', 'Maple St', 'OAC Meeting', 2, -7, P, two), mk('m2a', 'OAC #2', 'Maple St', 'OAC Meeting', 2, -7, P, two, { agendaOf: 'm2', type: 'agenda' }),
    mk('x1', 'Check-In #3', 'Pier 9', 'Check-In', 3, -2, [['Sam Hill', '']], [A({ id: 'g1', seq: 1, text: 'Price the lobby lighting', owner: 'M. Lopez', due: day(5) }), A({ id: 'g2', seq: 2, text: 'Riser drawings', owner: 'Smith and Sons', due: day(-1) }), A({ id: 'g3', seq: 3, text: 'Walk the roof', owner: 'Sam Hill and Tom Reed', due: 'ASAP' }), A({ id: 'g4', seq: 4, text: 'Hoist plan', owner: 'Tom Reed', due: day(9) })]),
    ...(many ? [mk('z1', 'Walk', '', '', 0, -1, [], Array.from({ length: many }, (_, i) => A({ id: 'z' + i, seq: i + 1, text: 'Item ' + i, owner: 'Person ' + String.fromCharCode(65 + i) })))] : [])];
  const db = await new Promise((res, rej) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((r) => { tx.oncomplete = r; }); db.close();
}, many);
const view = (p) => p.$$eval('.wt-p', (els) => els.map((e) => ({ who: e.querySelector('.wt-who').textContent.replace(/\s+/g, ' ').trim(), items: [...e.querySelectorAll('.wt-i')].map((i) => i.querySelector('.my-t').textContent), meta: [...e.querySelectorAll('.wt-i')].map((i) => i.querySelector('.my-m').textContent), late: e.querySelectorAll('.wt-i.my-over').length })));
const head = async (p) => (await p.textContent('.jn-wait summary')).replace(/\s+/g, ' ').trim();
const md = (p, k) => p.evaluate((k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getMonth() + 1}/${d.getDate()}`; }, k);
/** Links to other apps are caught, not followed; `hide()`: the other app came up. */
const catchLinks = (p) => p.evaluate(() => { window.__links = []; document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="mailto:"], a[href^="ms-outlook:"]'); if (a) { e.preventDefault(); window.__links.push(a.getAttribute('href')); } }, true); window.__hide = (on) => { Object.defineProperty(document, 'hidden', { value: on, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }; });
const parse = (href) => { const [a, q] = href.split('?'), u = new URLSearchParams(q); return { at: a, to: u.get('to'), subject: u.get('subject'), body: u.get('body') }; };
/** Today opens on the project last worked in: every project's. */
const every = async (p) => { if (await p.$('.jn-forb:not(:has-text("All projects"))')) { await p.click('.jn-forb'); await p.click('.menu [data-v="all"]'); await p.waitForSelector('.jn-forb:has-text("All projects")'); } };
async function start(browser, o, many = 0, me = 'Sam Hill') {
  const c = await browser.newContext({ serviceWorkers: 'block', ...o }); await c.addInitScript((me) => { try { if (me && !localStorage.getItem('ownerName')) localStorage.setItem('ownerName', me); localStorage.setItem('backupRemind', 'off'); } catch { /* about:blank */ } }, me);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p, many); await p.goto('about:blank'); await p.goto(URL_); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length);
  if (!(await p.isVisible('.jn-today-pill'))) await p.click('#new-day'); await p.waitForSelector('.jn-today-pill'); await every(p); await catchLinks(p); return { c, p, errs };
}

/** Notesmith opened again, at today. */
const again = async (p) => { await p.reload(); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length); if (!(await p.isVisible('.jn-today-pill'))) await p.click('#new-day'); await p.waitForSelector('.jn-wait details'); await every(p); };

async function computer(browser) {
  const none = await start(browser, { viewport: { width: 1300, height: 950 } }, 0, ''); ok(!(await none.p.innerHTML('.jn-wait')).trim(), 'whose notebook it is isn’t known yet: no list'); await none.c.close();
  const { c, p, errs } = await start(browser, { viewport: { width: 1300, height: 950 } }, 0), v = await view(p);
  ok(J(v.map((x) => [x.who.replace(/ ·.*| \d.*/, ''), x.items])) === J([['Maria Lopez Apex Electric', ['Submit the panel schedule', 'Answer RFI 041 <stair> & landing']], ['Smith and Sons', ['Riser drawings']], ['Dana Cole Architect', ['Answer RFI 041 <stair> & landing', 'Price the option', 'Door schedule']], ['Tom Reed', ['Walk the roof', 'Hoist plan']], ['M. Lopez', ['Price the lobby lighting']]]),
    'by person, the latest first: shared items under each, a next action given to someone, not one’s own, closed ones or those nobody has', v);
  ok(/^Waiting on others 8 2 overdue$/.test(await head(p)) && /14 days late/.test(v[0].meta[0]) && /1 day late/.test(v[1].meta[0]) && /Due today/.test(v[2].meta[0]) && /On hold/.test(v[2].meta[2]) && /^Next action on 1\.03 My own/.test(v[2].meta[1]), 'how many, and how late each is', [await head(p), v.map((x) => x.meta)]);
  ok(await p.locator('.jn-mine .my-i').count() === 2, 'one’s own are above, as before');
  await p.click('[data-wt="project"]'); let g = await view(p);
  ok(J(g.map((x) => x.who.split(' ').slice(0, 2).join(' '))) === J(['Maple St', 'Pier 9']) && g[0].items.length === 4 && (await p.locator('.wt-p').first().locator('.wt-i', { hasText: 'RFI 041' }).locator('.wt-chip').allTextContents()).join() === '✉ Maria Lopez,✉ Dana Cole', 'by project: an item once, with everyone who has it', g);
  await p.click('.wt-p:nth-of-type(2) .wt-chip[data-who="m lopez"]'); await p.waitForSelector('.fu-dlg'); ok((await p.inputValue('#fu-subject')) === 'Open items: Pier 9', 'from a project: only that project'); await p.click('.fu-dlg button[value="cancel"]');
  await p.click('[data-wt="late"]'); g = await view(p); ok(g.length === 2 && g.every((x) => x.items.length === 1), 'Overdue only', g); await p.click('[data-wt="late"]');
  await again(p); ok((await p.getAttribute('[data-wt="project"]', 'aria-pressed')) === 'true', 'the way they’re listed is kept'); await p.click('[data-wt="person"]'); await catchLinks(p);
  // two ways of writing one name
  await p.click('button.wt-who[data-who="maria lopez"]'); await p.fill('#wp-email', 'not an address'); await p.click('.dlg button[value="ok"]'); ok(/doesn’t look like/.test(await p.textContent('.dlg .own-n')), 'an address that isn’t one: it says so');
  await p.fill('#wp-email', 'maria@example.com'); await p.click('.dlg [data-same="M. Lopez"]'); await p.click('.dlg button[value="ok"]'); await p.waitForFunction(() => !document.querySelector('.dlg'));
  g = await view(p); ok(g.length === 4 && g[0].items.length === 3 && /Maria Lopez/.test(g[0].who), 'M. Lopez is Maria Lopez: put together', g);
  if (OUT) await p.screenshot({ path: OUT + '/wait-pc.png' });
  // the email
  await p.click('.wt-mail[data-who="maria lopez"]'); await p.waitForSelector('.fu-dlg'); const body = await p.inputValue('#fu-text');
  ok((await p.inputValue('#fu-to')) === 'maria@example.com' && body === `Hi Maria,\n\nThese are still open on your side:\n\nMaple St\n• 1.01 Submit the panel schedule (was due ${await md(p, -14)})\n• 2.01 Answer RFI 041 <stair> & landing (due today)\n\nPier 9\n• 3.01 Price the lobby lighting (due ${await md(p, 5)})\n\nPlease send me an update on each, with a date for anything that will be late.\n\nThank you` && !/PRIVATE/.test(body), '✉ Follow up: what they owe, by project, with the dates; not the meeting’s notes', body);
  if (OUT) await p.screenshot({ path: OUT + '/wait-mail.png' });
  await p.fill('#fu-text', body + '\nSam'); await p.click('.fu-dlg button.primary'); await p.waitForFunction(() => window.__links.length); const m = parse((await p.evaluate(() => window.__links))[0]);
  ok(m.at === 'mailto:maria@example.com' && m.subject === 'Open items: Maple St, Pier 9' && m.body === (body + '\nSam').replace(/\n/g, '\r\n'), 'in a browser: a new email in the computer’s email program, as it was changed', m);
  await p.waitForSelector('.wt-done'); ok(await p.locator('.wt-done').count() === 4 && (await p.locator('.wt-done').first().textContent()) === `✓ Followed up ${await md(p, 0)}`, 'each item says when it was followed up (the shared one under both)', await p.locator('.wt-done').count());
  await p.click('#toast button'); ok(await p.locator('.wt-done').count() === 0, 'and Undo');
  await p.click('.wt-mail[data-who="dana cole"]'); await p.waitForSelector('.fu-dlg'); ok(/Left out: 1 on hold/.test(await p.textContent('.fu-dlg .dlg-hint')) && !/Door/.test(await p.inputValue('#fu-text')), 'what’s on hold is left out, and it says so'); await p.click('.fu-dlg button[value="cancel"]'); await p.waitForFunction(() => !document.querySelector('.dlg'));
  ok((await p.evaluate(() => window.__links.length)) === 1 && await p.locator('.wt-done').count() === 0, 'Cancel: nothing opened, nothing marked');
  await p.click('.wt-p .my-t >> nth=0'); await p.waitForSelector('.ai-row[data-ai="a1"]'); ok((await p.evaluate(() => window.__notesmith.current.id)) === 'm2', 'tap an item: it opens in its meeting');
  // closed in its meeting: off the list
  await p.evaluate(async () => { const n = window.__notesmith.current, a = n.meeting.actions.find((x) => x.id === 'a1'); a.status = 'closed'; a.done = true; await window.__notesmith.flush(); }); await p.click('#new-day'); await p.waitForSelector('.wt-p'); ok(!(await view(p)).some((x) => x.items.includes('Submit the panel schedule')), 'closed in its meeting: off the list');
  await p.click('.jn-wait summary'); await p.waitForFunction(() => localStorage.getItem('waitOpen') === 'off', null, { timeout: 1000 }).catch(() => {}); await again(p); ok((await p.getAttribute('.jn-wait details', 'open')) === null, 'folded, it stays folded');
  ok(!errs.length, 'no errors', errs); await c.close();
}

async function phone(browser) {
  const { c, p, errs } = await start(browser, devices['iPhone 13'], 9);
  ok(await p.locator('.wt-p').count() === 6 && /Show 8 more/.test(await p.textContent('.wt-more')), 'many people: the first six', await p.textContent('.jn-wait')); await p.click('.wt-more'); ok(await p.locator('.wt-p').count() === 14, 'and the rest with a tap', await p.locator('.wt-p').count());
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.wt-mail')].every((b) => b.getBoundingClientRect().height >= 30 && b.getBoundingClientRect().right <= innerWidth)), 'it fits the phone');
  if (OUT) { await p.locator('.jn-wait').evaluate((e) => e.scrollIntoView()); await p.screenshot({ path: OUT + '/wait-phone.png' }); }
  await p.click('.wt-mail[data-who="maria lopez"]'); await p.waitForSelector('.fu-dlg'); if (OUT) await p.screenshot({ path: OUT + '/wait-phone-mail.png' });
  ok((await p.$$eval('.fu-dlg .dlg-buttons button', (b) => b.map((x) => x.textContent))).join() === 'Cancel,Other email app,✉ Draft in Outlook' && await p.evaluate(() => { const r = document.querySelector('.fu-dlg').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.querySelector('.fu-dlg').scrollWidth <= document.querySelector('.fu-dlg').clientWidth + 1 && document.querySelector('.fu-dlg button.primary').getBoundingClientRect().bottom <= Math.min(innerHeight, r.bottom); }), 'on a phone: a draft in Outlook, or another email app, all in view');
  await p.fill('#fu-to', 'maria@example.com, pm@example.com'); await p.click('.fu-dlg button[value="outlook"]'); let l = await p.evaluate(() => window.__links), m = parse(l[0]);
  ok(l.length === 1 && m.at === 'ms-outlook://compose' && m.to === 'maria@example.com;pm@example.com' && m.subject === 'Open items: Maple St' && /^Hi Maria,\r\n\r\nThese are/.test(m.body), 'Draft in Outlook: the Outlook app, filled in', m);
  ok(await p.locator('.wt-done').count() === 0, 'not marked until Outlook comes up'); await p.evaluate(() => window.__hide(true)); await p.evaluate(() => window.__hide(false)); await p.waitForSelector('.wt-done'); ok(await p.locator('.wt-done').count() === 3, 'then marked', await p.locator('.wt-done').count());
  await p.click('.wt-mail[data-who="maria lopez"]'); ok((await p.inputValue('#fu-to')) === 'maria@example.com; pm@example.com', 'the address is there the next time'); await p.click('.fu-dlg button[value="cancel"]');
  // no Outlook on the phone
  await p.click('.wt-mail[data-who="smith and sons"]'); ok(/^Hi Smith and Sons,\n\nThis is still open/.test(await p.inputValue('#fu-text')), 'a company: its whole name; one item: “This is”'); await p.click('.fu-dlg button[value="outlook"]'); await p.waitForFunction(() => /Outlook didn’t open/.test(document.querySelector('#toast').textContent), null, { timeout: 7000 });
  await p.click('#toast button'); l = await p.evaluate(() => window.__links); await p.evaluate(() => window.__hide(true)); await p.evaluate(() => window.__hide(false)); await p.waitForTimeout(150);
  ok(l.length === 3 && /^mailto:\?subject=/.test(l[2]) && await p.locator('.wt-i', { hasText: 'Riser drawings' }).locator('.wt-done').count() === 1, 'Outlook isn’t there: it says so, and offers the other email app', l);
  ok(!errs.length, 'no errors', errs); await c.close();
}

async function words(browser) {
  const p = await browser.newPage(); await p.goto(URL_); const r = await p.evaluate(async () => { const m = await import('./js/follow.js'), T = '2027-01-01', I = (text, due = '', project = '', num = '1.01') => ({ num, text, due, project });
    return { subj: [m.followSubject([I('a')]), m.followSubject(['A', 'B', 'C', 'D'].map((x) => I('a', '', x)))], days: [m.daysLate('2026-12-18', T), m.daysLate(T, T), m.daysLate('TBD', T)], tw: ['2026-12-18', T, '2027-01-06', '2028-01-06', 'ASAP', 'TBD', '', 'Prior to 12/16 meeting'].map((d) => m.targetWords(d, T)),
      mail: ['a@b.co', 'a@b.co; c@d.org', 'a@b', 'a b@c.d', '', 'x@y.com?bcc=z@y.com'].map(m.isEmail), one: m.followText('Ana', [I('Two\n lines', '2026-12-18')], T), html: m.followHTML('Hi <Ana>,\n\nMaple & Co\n• 1.01 One\n• 1.02 Two\n\nThank you\nSam'), link: m.mailLink('mail', { to: "o'x@y.com; b+1@y.com", subject: 'A & B?', text: 'x\ny' }) }; });
  ok(J(r.subj) === J(['Open items', 'Open items: A, B and 2 more']) && J(r.days) === J([14, 0, 0]), 'the subject, and days late', r);
  ok(J(r.tw) === J([' (was due 12/18)', ' (due today)', ' (due 1/6)', ' (due 1/6/28)', ' (ASAP)', '', '', ' (target: Prior to 12/16 meeting)']), 'targets, in words', r.tw); ok(J(r.mail) === J([true, true, false, false, false, false]), 'addresses', r.mail);
  ok(r.one === 'Hi Ana,\n\nThis is still open on your side:\n\n• 1.01 Two lines (was due 12/18)\n\nPlease send me an update, with the date it will be done.\n\nThank you', 'one item', r.one);
  ok(r.html.includes('<p style="margin:0 0 10pt">Hi &lt;Ana&gt;,</p>') && r.html.includes('<b>Maple &amp; Co</b></p>\n<ul style="margin:0 0 10pt"><li>1.01 One</li><li>1.02 Two</li></ul>') && r.html.includes('Thank you<br>Sam'), 'for Outlook: a real list, the project in bold', r.html);
  ok(r.link === "mailto:o'x@y.com,b%2B1@y.com?subject=A%20%26%20B%3F&body=x%0D%0Ay", 'a link that can’t be taken apart by what’s in it', r.link); await p.close();
}

(async () => {
  const browser = await chromium.launch(), only = process.argv[2], run = (n, f) => (!only || only === n ? f(browser).catch((e) => ok(false, `${n} stopped`, e.stack)) : null);
  await Promise.all([run('computer', computer), run('phone', phone), run('words', words)]);
  await browser.close(); console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})();
