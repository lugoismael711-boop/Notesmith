// A setup for each kind of meeting, what the next meeting starts with from it, and meetings and due dates on your own calendar.
// Run: node tests/kinds.test.js [setup|next|calendar|phone]  (with the app served on URL; OUT=folder for pictures)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT || null, J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 900))); if (!c) failed++; };

const seed = (p) => p.evaluate(async () => {
  const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, iso = (k, t = '10:00') => new Date(`${day(k)}T${t}`).toISOString();
  const A = (o) => ({ owner: '', status: 'open', done: false, due: '', created: day(-9), note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], ...o }), T = (id, head, o = {}) => ({ id, type: 'text', text: '', head, ...o });
  const ppl = [['Dana Cole', 'Architect'], ['Maria Lopez', 'Apex Electric'], ['Sam Hill', 'Builder']].map(([name, company]) => ({ name, company }));
  const mt = (id, type, title, project, k, m = {}, blocks = [T(id + 't', 'Schedule')]) => ({ id, type, title, project, created: iso(k), updated: iso(k), blocks, meeting: { series: '', number: 0, when: iso(k), attendees: ppl, dropped: [], actions: [], location: '', purpose: '', next: '', actionsAt: '', ...m } });
  const notes = [
    mt('o1', 'meeting', 'OAC meeting #13', 'Maple St', -24, { series: 'OAC meeting', number: 13 }, [T('o1a', 'Safety', { closed: true }), T('o1b', 'Schedule')]),
    mt('o2', 'meeting', 'OAC meeting #14', 'Maple St', -10, { series: 'OAC meeting', number: 14, location: 'Site trailer', actions: [A({ id: 'x1', seq: 1, text: 'Submit the steel schedule', owner: 'Maria Lopez', due: day(5) }), A({ id: 'x2', seq: 2, text: 'Answer RFI 041', owner: 'Sam Hill', due: day(4) }), A({ id: 'x3', seq: 3, text: 'Late one', owner: 'Dana Cole', due: day(-2) })] },
      [T('o2b', 'Schedule', { topic: 'o1b' }), T('o2c', 'Crane')]),
    mt('q1', 'meeting', 'OAC meeting #3', 'Pier 9', -6, { series: 'OAC meeting', number: 3 }),
    mt('t1', 'meeting', 'Team check-in #22', 'Maple St', -4, { series: 'Team check-in', number: 22, next: iso(3, '09:00') })];
  const db = await new Promise((res, rej) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close();
});
async function start(browser, o, prefs = {}, init = null) {
  const c = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/New_York', ...o });
  await c.addInitScript((prefs) => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', askDesc: 'false', ...prefs })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, prefs);
  if (init) await c.addInitScript(init);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.stack || e.message));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length >= 4);
  return { c, p, errs };
}
const note = (p, id) => p.evaluate((id) => { const n = window.__notesmith.notes.find((x) => x.id === id); return n && JSON.parse(JSON.stringify(n)); }, id);
const here = async (p) => note(p, (await p.evaluate(() => location.hash)).slice(4));
const kinds = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('meetKinds') || '{}'));
const row = (name, n = 0) => `.mt-r:has(.mt-n b:text-is("${name}")) >> nth=${n}`;
const meets = async (p) => { await p.click('#new-meets'); await p.waitForSelector('.mt-r'); };
const setup = async (p, name, n = 0) => { await p.click(`${row(name, n)} >> .mt-n`); await p.click('.sl-kind [value="setup"]'); await p.waitForSelector('.kind-dlg'); };
const save = async (p) => { await p.click('.kind-dlg button[value="ok"]'); await p.waitForSelector('.kind-dlg', { state: 'detached' }); };
const topics = (p) => p.$$eval('.kd-ag li > span:nth-of-type(2)', (e) => e.map((x) => x.textContent));
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/kinds-${n}.png` }); };
const closeLog = (p) => p.click('.series-dlg button[value="cancel"]');
const dayOf = (iso, tz = 'America/New_York') => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz });

const parts = {
  async setup(browser) {
    console.log('A kind’s setup');
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } });
    await meets(p); await setup(p, 'OAC meeting');
    ok(await p.inputValue('#mk-where') === 'Site trailer' && J(await p.$$eval('.kd-p b', (e) => e.map((x) => x.textContent))) === J(['Dana Cole', 'Maria Lopez', 'Sam Hill']), 'starts with the last meeting’s place and people');
    ok(/starts with the topics of the one before/.test(await p.textContent('.kd-none')), 'no standard agenda yet: it says what happens');
    await p.click('[data-fill="start"]'); ok(J(await topics(p)) === J(['Safety', 'Schedule', 'RFIs', 'Submittals', 'Change orders', 'Budget', 'New business']), 'the usual topics of an OAC meeting, to start from', await topics(p));
    await p.click('[data-off="5"]'); await p.click('[data-up="5"]'); await p.fill('[name="topic"]', 'Long-lead items'); await p.press('[name="topic"]', 'Enter'); await p.fill('[name="topic"]', 'rfis'); await p.click('.kd-plus');
    ok(J(await topics(p)) === J(['Safety', 'Schedule', 'RFIs', 'Submittals', 'New business', 'Change orders', 'Long-lead items']), 'taken off, moved, added; not the same one twice', await topics(p));
    const g = await p.locator('.kd-ag li:nth-child(7) .att-grip').boundingBox(), t = await p.locator('.kd-ag li:nth-child(5)').boundingBox();
    await p.mouse.move(g.x + 5, g.y + 8); await p.mouse.down(); await p.mouse.move(g.x + 5, g.y - 10, { steps: 3 }); await p.mouse.move(t.x + 20, t.y + 4, { steps: 5 }); await p.mouse.up();
    ok((await topics(p))[4] === 'Long-lead items', 'dragged to its place', await topics(p));
    await p.selectOption('#mk-every', 'w2'); const say = await p.textContent('.kd-next'); ok(/usually .*10:00 AM/.test(say), 'how often: when the next one usually is', say);
    await p.selectOption('#mk-mins', '90');
    await p.fill('[data-mail="0"]', 'dana@'); await p.click('.kind-dlg button[value="ok"]'); ok(/isn’t an email address: dana@/.test(await p.textContent('.kd-err')), 'an address that isn’t one is said');
    await p.fill('[data-mail="0"]', 'dana@studio.test'); await p.fill('[data-mail="1"]', 'maria@apex.test'); await p.uncheck('[data-get="1"]'); await p.fill('#mk-also', 'inspector@bank.test');
    await p.fill('[name="wname"]', 'Lee Park'); await p.fill('[name="wco"]', 'Owner'); await p.press('[name="wco"]', 'Enter'); ok((await p.$$('.kd-who li')).length === 4, 'someone added');
    ok(/Start its item numbers with OAC \(OAC 15\.01\)/.test(await p.textContent('.kd-num')), 'item numbers, by example'); await p.check('[name="num"]');
    await shot(p, 'setup'); await save(p);
    const k = await kinds(p); ok(J(k['|oac meeting'].agenda.slice(3, 6)) === J(['Submittals', 'Long-lead items', 'New business']) && k['|oac meeting'].num === true && k['|oac meeting'].ext === true && !k['|oac meeting'].who, 'the agenda and the numbers are the kind’s', k);
    ok(k['maple st|oac meeting'].every === 'w2' && k['maple st|oac meeting'].mins === 90 && k['maple st|oac meeting'].who.length === 4 && k['maple st|oac meeting'].who[1].off === true && !k['maple st|oac meeting'].agenda, 'how often, where and who are this project’s', k);
    ok(J(await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('contacts'))).map((x) => x.email))) === J(['dana@studio.test', 'maria@apex.test']), 'the addresses are kept with the people');
    await closeLog(p); ok(/as usual/.test(await p.textContent(`${row('OAC meeting')} >> .mt-x`)) && /#15/.test(await p.textContent(`${row('OAC meeting')} >> .mt-x`)), 'the page shows the usual next date, as usual', await p.textContent(`${row('OAC meeting')} >> .mt-x`));
    // the same kind, on the other project
    await setup(p, 'OAC meeting', 1); ok((await topics(p)).length === 7 && await p.inputValue('#mk-every') === '' && (await p.$$('.kd-who li')).length === 3 && await p.isChecked('[name="num"]'), 'on another project: the same agenda, its own people and days');
    await p.click('.kind-dlg button[value="cancel"]'); await closeLog(p).catch(() => {});
    // every kind
    await p.waitForSelector('.mt-r'); await p.click('.mt-kinds'); await p.waitForSelector('.kinds-dlg');
    const l = await p.$$eval('.kd-used button', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim())); ok(l.length === 2 && /^OACOAC meetingExternal · 3 meetings on 2 projects · 7 topics/.test(l[0]) && /^TEAMTeam check-inInternal · 1 meeting · no standard agenda yet/.test(l[1]), 'Kinds: every one there is', l);
    ok(!/OAC meeting|Team check-in/.test(await p.textContent('.kd-start')) && /Pre-installation/.test(await p.textContent('.kd-start')), 'and some to start from, but those there already'); await shot(p, 'list');
    await p.click('.kd-start button:has-text("Pre-installation")'); await p.waitForSelector('.kind-dlg'); ok((await topics(p)).includes('Mockup') && !(await p.$('#mk-every')), 'one to start from: its topics are in'); await save(p);
    await p.waitForSelector('.kinds-dlg'); await p.fill('#kd-new', 'Owner walk-through'); await p.press('#kd-new', 'Enter'); await p.waitForSelector('.kind-dlg'); ok(await p.inputValue('#mk-name') === 'Owner walk-through' && !(await topics(p)).length, 'one of your own'); await p.fill('[name="topic"]', 'Punch list'); await save(p);
    await p.waitForSelector('.kinds-dlg'); ok((await p.$$('.kd-used li')).length === 4 && (await kinds(p))['|owner walk-through'].agenda[0] === 'Punch list', 'added (a topic typed and not added yet, too)');
    await p.click('.kd-used button:has-text("Owner walk-through")'); await p.click('.kind-dlg button[value="remove"]'); await p.waitForSelector('.kinds-dlg'); ok((await p.$$('.kd-used li')).length === 3, 'one not held yet can be removed');
    // a new name
    await p.click('.kd-used button:has-text("Team check-in")'); await p.waitForSelector('.kind-dlg'); ok(!(await p.$('.kind-dlg button[value="remove"]')), 'one with meetings can’t'); await p.fill('#mk-name', 'OAC Meeting'); await p.click('.kind-dlg button[value="ok"]'); ok(/called “OAC Meeting” already/.test(await p.textContent('.kd-err')), 'not the name of another');
    await p.fill('#mk-name', 'Monday huddle'); await save(p); await p.waitForSelector('.kinds-dlg'); await p.click('.kinds-dlg button[value="cancel"]');
    ok((await note(p, 't1')).meeting.series === 'Monday huddle' && (await note(p, 't1')).title === 'Team check-in #22' && !!(await p.$(row('Monday huddle'))), 'renamed: its meetings are in it under the new name', (await note(p, 't1')).meeting.series);
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async next(browser) {
    console.log('The next meeting, as its kind is set up');
    const meetKinds = J({ '|oac meeting': { ext: true, code: 'OAC', agenda: ['Safety', 'Schedule', 'RFIs', 'New business'], num: true }, 'maple st|oac meeting': { every: 'w2', where: 'Teams', who: [{ name: 'Dana Cole', company: 'Architect' }, { name: 'Lee Park', company: 'Owner' }] }, '|team check-in': { ext: false }, '|pre-installation': { ext: true, agenda: ['Scope', 'Mockup'], name: 'Pre-installation' } });
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } }, { meetKinds });
    await meets(p); const usual = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 4); return d.toLocaleDateString('en-CA'); });
    await p.click(`${row('OAC meeting')} >> .mt-n`); await p.click('.series-dlg button[value="next"]'); await p.waitForFunction(() => /^#\/n\//.test(location.hash) && document.querySelector('#note-meeting .mt-row'));
    const n = await here(p); ok(J(n.blocks.filter((b) => b.head).map((b) => b.head)) === J(['Schedule', 'RFIs', 'New business', 'Crane']), 'the standard topics, those still open, and not the one that was closed', n.blocks.map((b) => b.head));
    ok(n.blocks[0].topic === 'o1b', 'a topic goes on being the same one', n.blocks[0]); ok(J(n.meeting.attendees.map((a) => a.name)) === J(['Dana Cole', 'Lee Park']) && n.meeting.location === 'Teams', 'its people and its place', n.meeting);
    ok(dayOf(n.meeting.when) === usual && /10:00 AM/.test(await p.textContent('#note-meeting')), 'on the usual day, at the usual time', [n.meeting.when, usual]);
    ok((await p.textContent('.ai-head .n')) === 'OAC' && (await p.$eval('.ai-row', (r) => r.textContent)).includes('14.01'), 'its items are numbered under OAC', await p.textContent('.ai-head'));
    // what goes out
    const html = async (id) => p.evaluate(async (id) => { let out = null; const was = URL.createObjectURL; URL.createObjectURL = (b) => { out = b; return was(b); }; location.hash = '#/n/' + id; await new Promise((r) => setTimeout(r, 300)); document.querySelector('#note-menu').click(); await new Promise((r) => setTimeout(r, 100)); document.querySelector('.menu [data-v="html"]').click(); for (let i = 0; i < 40 && !out; i++) await new Promise((r) => setTimeout(r, 50)); URL.createObjectURL = was; return out ? out.text() : ''; }, id);
    await p.evaluate(() => { delete window.showSaveFilePicker; });
    const a = await html('o2'); ok(/<span class="kd">OAC<\/span> 14\.01/.test(a) && !/not for distribution/.test(a), 'the minutes: OAC 14.01, and nothing about internal'); const b = await html('t1'); ok(/Internal, not for distribution/.test(b), 'an internal one says so');
    // today's items
    await p.click('#new-day'); await p.waitForSelector('.my-i'); ok(/^OAC 14\.02 ·/.test((await p.textContent('.my-i .my-m')).trim()), 'on Today: OAC 14.02', await p.textContent('.my-i'));
    // the first of a kind, on a project
    await meets(p); await p.click('.mt-new'); await p.click('.menu [data-v="new"]'); await p.waitForSelector('#info-series'); await p.fill('#info-project', 'Pier 9');
    ok(J(await p.$$eval('.series-chips [data-series]', (e) => e.map((x) => x.textContent))) === J(['OAC meeting', 'Team check-in', 'Pre-installation']), 'the kinds there are, this project’s first', await p.$$eval('.series-chips [data-series]', (e) => e.map((x) => x.textContent)));
    await p.click('[data-series="Pre-installation"]'); ok(/standard agenda: Scope, Mockup/.test(await p.textContent('.ser-hint')) && await p.inputValue('#info-title') === 'Pre-installation #1', 'what it starts with is said', await p.textContent('.ser-hint')); await shot(p, 'form');
    await p.click('.info-dlg button[value="ok"]'); await p.waitForFunction(() => /^#\/n\//.test(location.hash)); ok(J((await here(p)).blocks.filter((x) => x.head).map((x) => x.head)) === J(['Scope', 'Mockup']), 'and it does', (await here(p)).blocks);
    // the next date, offered in the minutes
    await p.evaluate(() => { location.hash = '#/n/o2'; }); await p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'o2'); await p.click('#note-info'); await p.waitForSelector('.info-dlg');
    ok(await p.isVisible('.next-usual') && /The usual time: .*10:00 AM/.test(await p.textContent('.next-usual')), 'the minutes offer the usual next date'); await p.click('.next-usual'); ok((await p.inputValue('#info-next')).startsWith(usual) && !(await p.isVisible('.next-usual')), 'a tap puts it in', [await p.inputValue('#info-next'), usual]); await p.click('.info-dlg button[value="ok"]');
    // who it goes to
    await p.evaluate(() => localStorage.setItem('contacts', JSON.stringify({ 'dana cole': { name: 'Dana Cole', email: 'dana@studio.test', also: '' } }))); await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.click('#note-menu'); await p.click('.menu [data-v="copy-to"]'); await p.waitForFunction(() => /Copied 1 address\. None yet for Lee Park/.test(document.querySelector('#toast').textContent)); ok(await p.evaluate(() => navigator.clipboard.readText()) === 'dana@studio.test', 'the addresses its minutes go to, to paste');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async calendar(browser) {
    console.log('On your own calendar');
    const grab = () => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (/^(ms-outlook|x-safari)/.test(this.href) || /^x-safari|^calendar/.test(this.getAttribute('href') || '')) window.__opened.push(this.getAttribute('href')); else click.call(this); }; };
    const { c, p, errs } = await start(browser, { viewport: { width: 1280, height: 900 } }, {}, grab), last = () => p.evaluate(() => window.__opened[window.__opened.length - 1]);
    await meets(p); ok(!(await p.$(`${row('OAC meeting')} >> .mt-cal`)) && !!(await p.$(`${row('Team check-in')} >> .mt-cal.off`)), '📅 is by the ones with a date');
    await p.click(`${row('Team check-in')} >> .mt-cal`); await p.waitForSelector('.cal-dlg'); ok((await p.$$('.cal-l button')).length === 3 && !(await p.$('.series-dlg')), 'the first time: which calendar'); await shot(p, 'which'); await p.click('.cal-l [value="cal:google"]'); await p.waitForFunction(() => window.__opened.length === 1);
    const g = new URL(await last()); const at = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(9, 0, 0, 0); return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); });
    ok(g.hostname === 'calendar.google.com' && g.searchParams.get('text') === 'Team check-in #23 · Maple St' && g.searchParams.get('dates').startsWith(at + '/'), 'a new event: what, and when', g.href);
    ok(!!(await p.waitForSelector(`${row('Team check-in')} >> .mt-cal.on`)), 'it’s marked as on the calendar');
    // its agenda, the same event; and moved
    await p.click(`${row('Team check-in')} >> .mt-n`); await p.click('.series-dlg button[value="next"]'); await p.waitForFunction(() => /^#\/n\//.test(location.hash) && document.querySelector('[data-cal="when"]')); ok(/On my calendar/.test(await p.textContent('[data-cal="when"]')), 'its agenda knows', await p.textContent('#note-meeting'));
    await p.click('#note-info'); await p.fill('#info-when', await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 6); return d.toLocaleDateString('en-CA') + 'T09:30'; })); await p.fill('#info-location', 'Teams, room 2'); await p.click('.info-dlg button[value="ok"]'); await p.waitForSelector('.mt-mycal.moved'); ok(/The date changed/.test(await p.textContent('.mt-mycal')), 'moved to another day: it says so');
    await p.click('.mt-mycal'); await p.waitForFunction(() => window.__opened.length === 2); ok(/On my calendar/.test(await p.textContent('.mt-mycal')) && /delete it/.test(await p.textContent('#toast')) && new URL(await last()).searchParams.get('location') === 'Teams, room 2', 'straight to the calendar you picked, with a word about the old one');
    // another calendar: a file
    await p.evaluate(() => { delete window.showSaveFilePicker; }); await p.click('#toast button'); await p.waitForSelector('.cal-dlg'); ok(!!(await p.$('.cal-l .on[value="cal:google"]')), 'Other calendar…: the one you use is marked'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('.cal-l [value="cal:file"]')]);
    const ics = require('fs').readFileSync(await d.path(), 'utf8'), L = ics.split('\r\n'); ok(/Team check-in #23.*\.ics$/.test(d.suggestedFilename()) && L[0] === 'BEGIN:VCALENDAR' && L[L.length - 2] === 'END:VCALENDAR' && L.every((x) => Buffer.byteLength(x) <= 75), 'a calendar file', [d.suggestedFilename(), ics]);
    ok(L.includes('LOCATION:Teams\\, room 2') && L.includes('SEQUENCE:2') && L.some((x) => /^UID:maple-st-team-check-in-23@notesmith$/.test(x)) && L.includes('TRIGGER:-PT1H') && L.some((x) => /^DTSTART:\d{8}T\d{6}Z$/.test(x)), 'with the place, a reminder, and the same id each time', ics);
    // a due date
    await p.click('#new-day'); await p.waitForSelector('.my-cal'); await p.click('.my-cal'); ok((await p.$$('.menu button')).length === 2, 'a due date on Today: a tap asks'); await p.evaluate(() => localStorage.setItem('calendar', 'outlook')); await p.click('.menu [data-v="cal"]'); await p.waitForFunction(() => window.__opened.length === 3);
    const o = new URL(await last()); const due = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 4); return d.toLocaleDateString('en-CA'); }); ok(o.hostname === 'outlook.office.com' && o.searchParams.get('startdt') === due && o.searchParams.get('allday') === 'true' && o.searchParams.get('subject') === 'Due: Answer RFI 041' && /Responsible: Sam Hill/.test(o.searchParams.get('body')), 'for the whole day, with its number and who', o.href);
    await p.evaluate(() => { location.hash = '#/n/o2'; }); await p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'o2'); if (!(await p.isVisible('.ai-tpick'))) await p.click('#ai-fold'); await p.waitForSelector('.ai-tpick'); await p.click('.ai-row[data-ai="x1"] .ai-tpick'); ok(!!(await p.$('.menu [data-v="cal"]')), 'from a target’s menu'); await p.dispatchEvent('.menu-scrim', 'pointerdown'); await p.click('.ai-row[data-ai="x3"] .ai-tpick'); ok(!(await p.$('.menu [data-v="cal"]')), 'not once it has gone by'); await p.dispatchEvent('.menu-scrim', 'pointerdown');
    // the page that opens in Safari
    const link = await p.evaluate(async () => { const C = await import('./js/calendar.js'), e = { uid: 'x', title: 'A & B, <i>c</i> + 50%', at: '2027-01-05T15:00:00Z', say: 'Tuesday' }; return C.safariLink(location.origin + '/', e, C.icsOf(e)); });
    await p.goto('about:blank'); await p.goto(link); ok(await p.textContent('#t') === 'A & B, <i>c</i> + 50%' && !(await p.$('#t i')) && /^data:text\/calendar;charset=utf-8,BEGIN%3AVCALENDAR/.test(await p.getAttribute('#go', 'href')), 'Safari’s page has the event, as words', await p.getAttribute('#go', 'href'));
    await p.goto('about:blank'); await p.goto(URL_ + 'calendar.html#i=' + encodeURIComponent('javascript:alert(1)')); ok(!(await p.isVisible('#b')) && !(await p.getAttribute('#go', 'href')), 'and nothing that isn’t an event'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async phone(browser) {
    console.log('On the iPhone');
    const grab = () => { window.__opened = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { const h = this.getAttribute('href') || ''; if (/^(ms-outlook|x-safari|http:.*calendar\.html)/.test(h)) window.__opened.push(h); else click.call(this); }; };
    const { c, p, errs } = await start(browser, devices['iPhone 13'], {}, grab), last = () => p.evaluate(() => window.__opened[window.__opened.length - 1]);
    await p.tap('#new-meets'); await p.waitForSelector('.mt-r'); const fits = () => p.evaluate(() => { const d = document.querySelector('dialog[open]') || document.body, w = innerWidth; return [document.documentElement.scrollWidth <= w, [...d.querySelectorAll('*')].filter((x) => x.getClientRects().length && x.getBoundingClientRect().right > w + 0.5).length]; }); ok(J(await fits()) === J([true, 0]), 'the page fits', await fits()); await shot(p, 'phone-page');
    await setup(p, 'OAC meeting'); await p.tap('[data-fill="start"]'); ok(J(await fits()) === J([true, 0]), 'the setup fits', await fits()); await shot(p, 'phone-setup'); await p.locator('.kd-ag').scrollIntoViewIfNeeded(); await shot(p, 'phone-setup-2');
    const small = await p.$$eval('.kind-dlg button:not([hidden]), .kind-dlg select, .kind-dlg input[type="checkbox"]', (e) => e.filter((x) => x.getClientRects().length && !x.disabled && x.getBoundingClientRect().height < 20).map((x) => x.textContent || x.name)); ok(!small.length, 'nothing too small to tap', small);
    await save(p); await closeLog(p); await p.tap('.mt-kinds'); await p.waitForSelector('.kinds-dlg'); ok(J(await fits()) === J([true, 0]), 'the kinds fit', await fits()); await shot(p, 'phone-kinds'); await p.tap('.kinds-dlg button[value="cancel"]');
    await p.tap(`${row('Team check-in')} >> .mt-cal`); await p.waitForSelector('.cal-dlg'); ok(J(await p.$$eval('.cal-l button', (e) => e.map((x) => x.textContent))) === J(['The iPhone’s own calendar', 'The Outlook app', 'Google Calendar', 'Outlook on the web']), 'which calendar: the phone’s own, Outlook or Google'); await shot(p, 'phone-which');
    await p.tap('[value="cal:app"]'); await p.waitForFunction(() => window.__opened.length === 1); const u = new URL(await last()); ok(u.protocol === 'ms-outlook:' && u.searchParams.get('title') === 'Team check-in #23 · Maple St' && /T09:00:00$/.test(u.searchParams.get('start')) && /T10:00:00$/.test(u.searchParams.get('end')), 'the Outlook app, at the meeting’s own time', u.href);
    await p.waitForFunction(() => /Outlook didn’t open/.test(document.querySelector('#toast').textContent), null, { timeout: 7000 }); ok(true, 'if it doesn’t open, another can be picked'); await p.tap('#toast button'); await p.tap('[value="cal:phone"]'); await p.waitForFunction(() => window.__opened.length === 2); ok(/calendar\.html#t=/.test(await last()) && /BEGIN%3AVCALENDAR/.test(await last()), 'the phone’s own: handed to Safari', await last());
    ok(!errs.length, 'no errors', errs); await c.close();
  },
};
(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2).filter((x) => parts[x]);
  for (const k of want.length ? want : Object.keys(parts)) await parts[k](browser).catch((e) => ok(false, `${k} ran to its end`, e.message));
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exitCode = failed ? 1 : 0;
})();
