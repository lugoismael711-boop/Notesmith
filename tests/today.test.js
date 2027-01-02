// Today, the pages and what they gather, by project: the last one opened.
// Run: node tests/today.test.js [day] [more] [pages] [touch] [sync]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 900))); if (!c) failed++; };
const J = JSON.stringify;
const L = (k, ...l) => l.map((t, i) => { const m = /^(-*)([\s\S]*)$/.exec(t); return { id: k + i, text: m[2], indent: m[1].length }; });

/** Two projects, two days, pages with the same name in each. */
const seed = (p, extra = []) => p.evaluate(async (extra) => {
  const day = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return d.toLocaleDateString('en-CA'); }, at = (k) => new Date(Date.now() + k * 36e5).toISOString();
  const L = (k, ...l) => l.map((t, i) => { const m = /^(-*)([^]*)$/.exec(t); return { id: k + i, text: m[2], indent: m[1].length }; });
  const A = (id, text, owner, due) => ({ id, seq: +id.slice(1), text, owner, due, status: 'open', done: false, created: day(-9), note: '', nextAct: '', nextDue: '', nextOwner: '', files: [] });
  const M = (id, project, hours, actions, text) => ({ id, type: 'meeting', title: `${project} check-in`, project, created: at(hours), updated: at(hours), blocks: [{ id: id + 'b', type: 'text', text }], meeting: { when: `${day(-3)}T10:00`, series: '', attendees: [{ name: 'Sam Hill' }, { name: 'Dana Cole' }], actions } });
  const notes = [
    M('m1', 'Maple St', -50, [A('a1', 'Price the flue', 'Sam Hill', day(4)), A('a2', 'Send the boiler cut sheet', 'Dana Cole', day(2))], 'The boiler room door is too small'),
    M('m2', 'Pier 9', -60, [A('b1', 'Order the hoist', 'Sam Hill', day(-2)), A('b2', 'Crane permit', 'Dana Cole', day(-1))], 'The boiler leaks at the relief valve'),
    { id: 'd0', type: 'journal', day: day(0), created: at(-3), updated: at(-3), blocks: [], items: L('t', 'Call the super [[Maple St]]', '-He is out Friday', 'Dentist at 3', '-Bring the form', 'TODO Price the liner [[Maple St]]', 'Crane comes Monday [[Pier 9]]') },
    { id: 'd1', type: 'journal', day: day(-1), created: at(-30), updated: at(-30), blocks: [], items: L('y', 'TODO Renew the permit [[Pier 9]]', 'TODO Ask for the boiler warranty [[Maple St]]', 'TODO Parking ticket') },
    { id: 'p1', type: 'page', title: 'Boiler', project: 'Maple St', created: at(-90), updated: at(-90), blocks: [], items: L('q', 'Lochinvar, 399 MBH') },
    { id: 'p2', type: 'page', title: 'Lessons', created: at(-90), updated: at(-90), blocks: [], items: L('s', 'Order early', 'The [[Boiler]] took nine weeks') },
    { id: 'p3', type: 'page', title: 'Hoist', project: 'Pier 9', created: at(-90), updated: at(-90), blocks: [], items: L('h', 'Two cars', 'See [[Boiler]]') },
  ].filter((n) => !extra.some((x) => x.id === n.id)).concat(extra.map((x) => ({ blocks: [], created: at(-20), updated: at(-20), ...x, ...(x.day === undefined ? {} : { day: day(x.day) }) })));
  const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction('notes', 'readwrite');
  for (const n of notes) tx.objectStore('notes').put(n);
  await new Promise((res) => { tx.oncomplete = res; }); db.close();
}, extra);

async function start(browser, o, { extra, at = '', prefs = {}, seeded = true } = {}) {
  const c = await browser.newContext({ serviceWorkers: 'block', ...o });
  await c.addInitScript((prefs) => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off', ...prefs })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, prefs);
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => /localStorage/.test(e.message) || errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith);
  if (seeded) { await seed(p, extra); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 4); }
  return { c, p, errs };
}
const shown = (p) => p.$$eval('.jn-items > .jn-item', (l) => l.map((e) => '-'.repeat(+getComputedStyle(e).getPropertyValue('--ind') || 0) + (e.querySelector('.jn-ta') ? e.querySelector('.jn-ta').value : e.querySelector('.jn-md').textContent)));
const kept = (p, id = 'd0') => p.evaluate((id) => window.__notesmith.notes.find((n) => n.id === id).items.map((x) => '-'.repeat(x.indent) + x.text), id);
const chip = async (p) => (await p.textContent('.jn-forb >> visible=true')).replace(/🏗|▾/g, '').trim();
const pick = async (p, label) => { await p.click('.jn-forb >> visible=true'); await p.click(`.menu button:has-text("${label}")`); await p.waitForTimeout(80); };
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(160); };
const toast = (p) => p.textContent('#toast');
const PC = { viewport: { width: 1300, height: 900 } };

const parts = {
  async day(browser) {
    const none = await start(browser, PC, { seeded: false }); await none.p.waitForSelector('.jn-day'); ok(!(await none.p.$('.jn-forb')), 'with no projects, Today is as it was'); await none.c.close();
    const { c, p, errs } = await start(browser, PC), others = ['Dentist at 3', '-Bring the form', 'Crane comes Monday [[Pier 9]]'];
    await p.waitForSelector('.jn-today-pill');
    ok((await chip(p)) === 'Maple St', 'it opens for the project last worked in', await chip(p));
    ok(J(await shown(p)) === J(['Call the super', '-He is out Friday', 'Price the liner']), 'with that project’s lines, without its name on each', await shown(p));
    ok(/^3 more lines outside it/.test(await p.textContent('.jn-else')), 'and how many more there are', await p.textContent('.jn-else'));
    if (OUT) await p.screenshot({ path: OUT + '/today.png' });
    ok(J(await p.$$eval('.jn-ci .jn-md', (l) => l.map((x) => x.textContent))) === J(['Ask for the boiler warranty']), 'still to do from earlier days: the project’s', await p.textContent('.jn-carry'));
    ok(J(await p.$$eval('.my-i .my-t', (l) => l.map((x) => x.textContent))) === J(['Price the flue']) && /1 more in other projects\s+1 overdue/.test(await p.textContent('.jn-mine .my-else')), 'your action items: the project’s, and how many more', await p.textContent('.jn-mine'));
    ok(J(await p.$$eval('.wt-i .my-t', (l) => l.map((x) => x.textContent))) === J(['Send the boiler cut sheet']) && !(await p.$('[data-wt="project"]')) && /1 more in other projects\s+1 overdue/.test(await p.textContent('.jn-wait .my-else')), 'what others owe: the same', await p.textContent('.jn-wait'));
    await p.click('.wt-mail'); await p.waitForSelector('.fu-dlg'); ok(/cut sheet/.test(await p.inputValue('#fu-text')) && !/Crane/.test(await p.inputValue('#fu-text')), 'Follow up: what they owe on this project'); await p.click('.fu-dlg button[value="cancel"]');

    console.log('The last project opened');
    await go(p, '#/p/Pier%209'); await p.click('#new-day'); await p.waitForSelector('.jn-today-pill');
    ok((await chip(p)) === 'Pier 9' && J(await shown(p)) === J(['Crane comes Monday']), 'a project’s page, then Today: that project', await shown(p));
    await go(p, '#/n/m1'); await p.click('#new-day'); ok((await chip(p)) === 'Maple St', 'a document of a project does the same');
    await p.click('.jn-prev'); await p.waitForSelector('.jn-go-today'); ok((await chip(p)) === 'Maple St' && J(await shown(p)) === J(['Ask for the boiler warranty']), 'the day before: still that project’s'); await p.click('.jn-go-today');
    await p.reload(); await p.waitForSelector('.jn-today-pill'); ok((await chip(p)) === 'Maple St', 'opened again, too');

    console.log('Writing for a project');
    await p.click('.jn-item >> nth=2'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('Check the chase'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('Plain line'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.type('under it');
    ok(J(await kept(p)) === J(['Call the super [[Maple St]]', '-He is out Friday', 'Dentist at 3', '-Bring the form', 'TODO Price the liner [[Maple St]]', 'TODO Check the chase [[Maple St]]', 'Plain line [[Maple St]]', '-under it', 'Crane comes Monday [[Pier 9]]']) , 'new lines are filed under it by themselves', await kept(p));
    ok(J((await kept(p)).filter((x) => others.includes(x))) === J(others), 'the others’ lines stay as they were');
    ok((await p.inputValue('.jn-ta')) === 'under it' && !(await p.textContent('.jn-items')).includes('[['), 'and its name isn’t in the way');
    await p.keyboard.press('Shift+Tab'); ok((await kept(p)).includes('under it [[Maple St]]'), 'a line moved out from under another is filed by itself', await kept(p));
    await p.keyboard.press('Home'); await p.keyboard.press('Backspace'); ok((await shown(p)).slice(-1)[0] === 'Plain lineunder it' && (await kept(p)).includes('Plain lineunder it [[Maple St]]'), 'Backspace joins it to the project’s line before', await kept(p));
    await p.click('.jn-item >> nth=0'); await p.keyboard.press('Home'); await p.keyboard.press('Backspace'); ok(J((await kept(p)).filter((x) => others.includes(x))) === J(others), 'at the first line, nothing else is touched');
    await p.keyboard.press('Escape'); await p.click('.jn-item:has-text("Price the liner") .jn-box'); ok((await kept(p)).includes('DONE Price the liner [[Maple St]]'), 'ticked', await kept(p)); await p.click('#undo'); ok((await kept(p)).includes('TODO Price the liner [[Maple St]]') && (await chip(p)) === 'Maple St', 'Undo, on the same view');
    const n0 = (await kept(p)).length; await p.click('.jn-item >> nth=0'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); ok((await shown(p)).includes('') || (await shown(p)).includes('-'), 'an empty line to write on…', await shown(p)); ok((await kept(p)).length === n0, '…isn’t kept until it’s written on'); await p.keyboard.press('Escape');
    await p.click('.jn-item >> nth=0'); await p.keyboard.press('End'); await p.evaluate(() => { const t = document.querySelector('.jn-ta'), d = new DataTransfer(); d.setData('text/plain', '- One pasted\n- Two pasted\n  - Three'); t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); ok((await kept(p)).includes('Two pasted [[Maple St]]') && (await kept(p)).some((x) => /^-+Three$/.test(x)), 'pasted lines too', await kept(p));
    await p.evaluate(() => window.__notesmith.flush()); await p.reload(); await p.waitForSelector('.jn-today-pill'); ok(J((await kept(p)).filter((x) => others.includes(x))) === J(others) && (await shown(p)).includes('Two pasted'), 'all there when it’s opened again', await kept(p));

    console.log('Every project');
    await pick(p, 'All projects'); ok((await shown(p)).length === (await kept(p)).length && /Maple St/.test(await p.textContent('.jn-items .jn-proj')), 'All projects: every line, with its project on it', await shown(p));
    ok((await p.$$('.my-i')).length === 2 && !(await p.$('.my-else')) && !!(await p.$('[data-wt="project"]')), 'and everyone’s action items');
    await p.click('.jn-prev'); await p.waitForSelector('.jn-go-today'); ok((await chip(p)) === 'All projects', 'kept from day to day'); await p.click('#new-day'); await p.waitForSelector('.jn-today-pill'); ok((await chip(p)) === 'Maple St', 'Today, tapped again: the last project');
    await p.click('.jn-else'); ok((await chip(p)) === 'All projects', 'the count of the others shows them too'); await pick(p, 'Pier 9'); ok(J(await shown(p)) === J(['Crane comes Monday']), 'another project, from the menu'); await pick(p, 'Open Pier 9'); await p.waitForSelector('.pp-top'); ok(/Pier 9/.test(await p.textContent('.pp-top')), 'and its page');
    ok(!errs.length, 'no errors', errs); await c.close();
  },

  async more(browser) {
    const { c, p, errs } = await start(browser, { ...PC, permissions: ['clipboard-read', 'clipboard-write'] }, { extra: [{ id: 'd2', type: 'journal', day: -2, project: 'Pier 9', items: L('o', 'Old way line', '-under', 'For the other job [[Maple St]]') }] });
    await p.waitForSelector('.jn-today-pill');
    console.log('A line of another project');
    await p.keyboard.press('Control+k'); await p.fill('.qs-in', 'crane comes'); await p.keyboard.press('Enter'); await p.waitForTimeout(250); ok((await chip(p)) === 'All projects' && !!(await p.$('.jn-flash')), 'found by searching: the day opens with it in sight', await chip(p));
    await p.click('#new-day'); await p.click('.jn-find'); ok((await p.getAttribute('.qs-in', 'placeholder')) === 'Search Maple St', '🔍 on the day looks in the project'); await p.fill('.qs-in', 'boiler'); await p.waitForTimeout(60); ok(!/relief valve/.test(await p.textContent('.qs-list')), 'only there'); await p.click('.qs-wide'); await p.waitForTimeout(150); ok(/relief valve/.test(await p.textContent('.qs-list')) && (await p.inputValue('.qs-in')) === 'boiler', 'and in every project with a tap'); await p.keyboard.press('Escape');
    await p.click('.jn-item >> nth=2'); await p.click('.jn-projb'); await p.click('.menu button:has-text("Pier 9")'); await p.waitForTimeout(60);
    ok(!(await shown(p)).includes('Price the liner') && (await kept(p)).includes('TODO Price the liner [[Pier 9]]') && /Filed under Pier 9/.test(await toast(p)), 'a line given to another project leaves this one’s day', await kept(p));
    await p.click('#toast button'); ok((await shown(p)).includes('Price the liner') && (await kept(p)).includes('TODO Price the liner [[Maple St]]'), 'Undo brings it back');
    await p.click('.jn-item >> nth=2'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.click('.jn-projb'); await p.waitForTimeout(40); ok(!(await p.$('.menu')) && /Write something/.test(await toast(p)), 'an empty line: write on it first'); await p.keyboard.press('Escape');

    console.log('The whole day');
    await p.click('#note-menu'); await p.click('.menu [data-v="copy"]'); await p.waitForTimeout(80); const t = await p.evaluate(() => navigator.clipboard.readText()); ok(/Call the super/.test(t) && /Maple St/.test(t) && !/Dentist|Crane|\[\[/.test(t), 'copied: what’s shown, the project’s', t);
    await p.click('#note-menu'); await p.click('.menu [data-v="delete"]'); ok(/also 3 lines outside Maple St/.test(await p.textContent('dialog[open]')), 'deleting the day says what else goes', await p.textContent('dialog[open]')); await p.click('dialog[open] button[value="cancel"]');
    await p.click('#note-menu'); ok(!(await p.$('.menu [data-v="project"]')), 'a day isn’t moved to a project…'); await p.click('.menu [data-v="day-project"]'); await p.click('.menu button:has-text("Maple St")'); await p.waitForTimeout(60); ok((await kept(p)).includes('Dentist at 3 [[Maple St]]') && (await kept(p)).includes('-Bring the form') && (await kept(p)).includes('Crane comes Monday [[Pier 9]]'), '…its lines that aren’t in one are', await kept(p)); await p.click('#toast button'); ok((await kept(p)).includes('Dentist at 3'), 'Undo');
    await go(p, '#/n/d2'); ok(J(await kept(p, 'd2')) === J(['Old way line [[Pier 9]]', '-under', 'For the other job [[Maple St]]']) && !(await p.evaluate(() => window.__notesmith.notes.find((n) => n.id === 'd2').project)), 'a day put in a project before: its lines are filed under it', await kept(p, 'd2'));
    await go(p, '#/p/Maple%20St'); ok(/For the other job/.test(await p.textContent('[data-card="notes"]')), 'and a project’s page has its lines'); await p.click('[data-card="notes"] .pp-r:has-text("For the other job")'); await p.waitForTimeout(250); ok((await chip(p)) === 'Maple St' && J(await shown(p)) === J(['For the other job']) && !!(await p.$('.jn-flash')), 'from there, the day opens for the project', await shown(p));
    ok(!errs.length, 'no errors', errs); await c.close();
  },

  async pages(browser) {
    const { c, p, errs } = await start(browser, PC, { at: '#/p/Pier%209' }), now = () => p.evaluate(() => { const n = window.__notesmith.current; return n && { title: n.title, project: n.project || '', id: n.id }; });
    console.log('Pages of a project');
    await p.click('#new-pages'); await p.waitForSelector('.pg-r');
    ok((await chip(p)) === 'Pier 9' && J(await p.$$eval('.pg-list .pp-c h2', (l) => l.map((x) => x.textContent.trim()))) === J(['Pier 9 1', 'For every project 1', 'Linked to, but no page yet']), 'the project’s pages, and those for every project', await p.$$eval('.pg-list .pp-c h2', (l) => l.map((x) => x.textContent)));
    ok(/^1 page in other projects/.test(await p.textContent('[data-do="everything"]')) && /Boiler 1/.test(await p.textContent('[data-card="wanted"]')), 'how many more, and a name linked to here with no page here', await p.textContent('.pg-list'));
    if (OUT) await p.screenshot({ path: OUT + '/pages.png' });
    await p.click('[data-do="want"]'); await p.waitForSelector('.jn-pagehead'); ok(J([(await now()).title, (await now()).project]) === J(['Boiler', 'Pier 9']) && /Maple St has a “Boiler” too/.test(await toast(p)), 'its page is made in the project, though another project has one by that name', [await now(), await toast(p)]);
    await p.click('.jn-item'); await p.keyboard.type('Weil-McLain'); await p.keyboard.press('Escape'); await p.evaluate(() => window.__notesmith.flush()); const mine = (await now()).id;
    await p.waitForSelector('.jn-brain .qs-line'); ok(/relief valve/.test(await p.textContent('.jn-brain')) && !/door is too small|warranty/.test(await p.textContent('.jn-brain')) && /Mentioned in Pier 9/.test(await p.textContent('.jn-brain h3')), 'it gathers what this project has about it', await p.textContent('.jn-brain'));
    ok(/Hoist/.test(await p.textContent('.jn-refs')) && !/nine weeks/.test(await p.textContent('.jn-refs')), 'and the links from this project', await p.textContent('.jn-refs'));
    await p.click('[data-wide]'); ok(/door is too small/.test(await p.textContent('.jn-brain')) && /Only Pier 9/.test(await p.textContent('[data-wide]')), 'the rest with a tap'); await p.click('[data-wide]'); ok(!/door is too small/.test(await p.textContent('.jn-brain')), 'and back');
    await go(p, '#/n/p1'); await p.waitForSelector('.jn-brain .qs-line'); ok(/door is too small/.test(await p.textContent('.jn-brain')) && !/relief valve/.test(await p.textContent('.jn-brain')) && /warranty/.test(await p.textContent('.jn-brain')), 'the other project’s page has its own', await p.textContent('.jn-brain')); if (OUT) await p.screenshot({ path: OUT + '/page.png' });
    ok(/nine weeks/.test(await p.textContent('.jn-refs')) && !/See/.test(await p.textContent('.jn-refs')), 'with the links that lead to it');

    console.log('Where links lead');
    await go(p, '#/n/p3'); await p.click('.jn-items .jn-page'); await p.waitForTimeout(150); ok((await now()).id === mine, 'from this project: this project’s page');
    await go(p, '#/n/p2'); await p.click('.jn-items .jn-page'); await p.waitForTimeout(150); ok((await now()).title === 'Boiler', 'from a page for every project: one of them');
    await go(p, '#/p/Maple%20St'); await p.click('#new-day'); await p.click('.jn-item >> nth=0'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('New [[Liner kit'); await p.waitForSelector('.jn-ac'); ok(/New page in Maple St/.test(await p.textContent('.jn-ac')), 'a new name, on the project’s day: a page in the project', await p.textContent('.jn-ac')); await p.keyboard.press('Enter'); await p.keyboard.type(' and [[hoi'); ok(/New here · Pier 9 has one/.test(await p.textContent('.jn-ac')), 'a name only another project has: it says so', await p.textContent('.jn-ac')); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    await p.click('.jn-page:has-text("Liner kit")'); await p.waitForSelector('.jn-pagehead'); ok(J([(await now()).title, (await now()).project]) === J(['Liner kit', 'Maple St']) && (await chip(p)) === 'Maple St', 'made, it’s the project’s', await now());
    await go(p, '#/n/m2'); await p.click('.tb-ta'); await p.keyboard.press('End'); await p.keyboard.type(' [[Boi'); await p.waitForSelector('.jn-ac'); ok(/Boiler\s*Page/.test(await p.textContent('.jn-ac-i')), 'in a meeting’s notes: its project’s page first'); await p.keyboard.press('Enter'); await p.evaluate(() => window.__notesmith.flush());

    console.log('Changing a page');
    await go(p, '#/n/' + mine); await p.fill('.jn-title', 'Steam boiler'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const txt = (id, i) => p.evaluate(([id, i]) => window.__notesmith.notes.find((n) => n.id === id).items[i].text, [id, i]), fmt = await p.evaluate(() => JSON.stringify(window.__notesmith.notes.find((n) => n.id === 'm2').blocks[0].fmt));
    ok((await txt('p3', 1)) === 'See [[Steam boiler]]' && /page:Steam boiler/.test(fmt) && (await txt('p2', 1)) === 'The [[Boiler]] took nine weeks', 'renamed: the links that lead to it change, the other project’s don’t', [await txt('p3', 1), fmt, await txt('p2', 1)]);
    await go(p, '#/n/p1'); await p.click('.jn-forb'); await p.click('.menu button:has-text("Pier 9")'); await p.waitForTimeout(60); ok((await now()).project === 'Pier 9' && (await chip(p)) === 'Pier 9', 'moved to another project'); await p.click('#toast button'); await p.waitForTimeout(60); ok((await now()).project === 'Maple St', 'Undo');
    await pick(p, 'Every project'); ok(!(await now()).project && /＋ Project/.test(await p.textContent('.jn-forb')) && /A page for every project/.test(await p.textContent('.jn-for')), 'or to none: for every project');
    await p.click('#new-pages'); await p.waitForSelector('.pg-r'); await pick(p, 'Maple St'); await p.fill('.pg-in', 'Chimney'); ok(/in Maple St/.test(await p.textContent('.pg-make')), 'a page made on purpose says where it goes'); await p.keyboard.press('Enter'); await p.waitForSelector('.jn-pagehead'); ok((await now()).project === 'Maple St', 'and goes there');
    await pick(p, 'Pier 9'); await p.fill('.jn-title', 'Hoist'); await p.keyboard.press('Enter'); await p.waitForTimeout(80); ok((await now()).title === 'Chimney' && /already/.test(await toast(p)), 'two in one project can’t have one name', await toast(p));
    await go(p, '#/p/Pier%209'); ok(/Chimney/.test(await p.textContent('[data-card="pages"]')) && /Steam boiler/.test(await p.textContent('[data-card="pages"]')), 'the project’s page has its pages');
    ok(!errs.length, 'no errors', errs); await c.close();
  },

  async touch(browser) {
    const wide = (p) => p.evaluate(() => { const s = document.querySelector('#note-scroll'); return s.scrollWidth - s.clientWidth; });
    { const { c, p, errs } = await start(browser, devices['iPhone 13']); await p.tap('#new-day'); await p.waitForSelector('.jn-today-pill');
      ok((await chip(p)) === 'Maple St' && (await wide(p)) <= 0 && (await p.$eval('.jn-day', (e) => e.getBoundingClientRect().height)) < 75, 'iPhone: the day is short, the project under it', await p.$eval('.jn-nav', (e) => e.textContent));
      const r = await p.$$eval('.jn-forb, .jn-else', (l) => l.map((e) => { const b = e.getBoundingClientRect(); return [b.top, b.height, b.right]; })); ok(Math.abs(r[0][0] - r[1][0]) < 6 && r.every((x) => x[1] >= 34 && x[2] <= 390), 'with what’s outside it beside it', r); if (OUT) await p.screenshot({ path: OUT + '/phone.png' });
      await p.tap('.jn-newline'); await p.keyboard.type('Typed on the phone'); ok((await kept(p)).includes('Typed on the phone [[Maple St]]'), '＋ New line: filed', await kept(p)); await p.tap('.jn-day');
      await go(p, '#/pages'); ok((await wide(p)) <= 0 && (await chip(p)) === 'Maple St', 'Pages fits'); ok(!errs.length, 'no errors', errs); await c.close(); }
    { const { c, p, errs } = await start(browser, devices['iPad Pro 11 landscape'], { at: '#/p/Pier%209' }); await p.tap('#new-day'); await p.waitForSelector('.jn-pad');
      await p.fill('.jn-pad', 'Written with the Pencil\nand a second line'); await p.tap('.jn-padadd'); ok((await kept(p)).slice(-2).join('|') === 'Written with the Pencil [[Pier 9]]|and a second line [[Pier 9]]' && J(await shown(p)) === J(['Crane comes Monday', 'Written with the Pencil', 'and a second line']), 'iPad: what’s written with the Pencil is filed under the project', await kept(p));
      await p.fill('.jn-pad', 'half written'); await p.evaluate(() => document.querySelector('.jn-pad').focus()); await p.tap('.jn-item >> nth=0'); ok((await kept(p)).slice(-1)[0] === 'half written [[Pier 9]]', 'tapping elsewhere adds it, as before', await kept(p));
      ok(!errs.length, 'no errors', errs); await c.close(); }
  },

  async sync(browser) {
    const ms = await require('./msmock').start(), prefs = { cloud: 'ms', msEndpoints: J({ auth: ms.url + '/login/consumers/oauth2/v2.0', graph: ms.url + '/graph/v1.0' }), msClientId: '00000000-1111-2222-3333-444444444444' };
    const a = await start(browser, PC, { prefs }), b = await start(browser, PC, { prefs, seeded: false }), idle = (p) => p.waitForFunction(() => window.__notesmith.syncState.state === 'idle', null, { timeout: 15000 }), sync = async (p) => { await p.evaluate(() => window.__notesmith.flush()); await p.evaluate(() => window.__notesmith.sync()); await idle(p); };
    const A = a.p, B = b.p, sign = async (p) => { await p.click('#new-day'); await p.click('.jn-sync'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.jn-sync-idle', { timeout: 15000 }); }, of = (p, t) => p.evaluate((t) => { const n = window.__notesmith.notes.find((x) => x.type === 'page' && x.title === t); return n && { star: !!n.star, kept: !!n.kept, project: n.project || '', lines: n.items.length, id: n.id }; }, t);
    await A.waitForSelector('.jn-today-pill'); await A.click('#new-pages'); await A.fill('.pg-in', 'Chimney'); await A.keyboard.press('Enter'); await A.waitForSelector('.jn-star'); await A.click('.jn-star'); await sign(A); await sync(A);
    await sign(B); await sync(B); const got = await of(B, 'Chimney');
    ok(got && got.star && got.kept && got.project === 'Maple St', 'a page made on purpose gets to the other device with nothing on it yet, a favorite, in its project', got);
    await go(B, '#/n/' + got.id); await B.click('.jn-star'); await sync(B); await sync(A); ok((await of(A, 'Chimney')) && !(await of(A, 'Chimney')).star, 'taken off there, it’s off here', await of(A, 'Chimney'));
    console.log('One day, written on two devices, each for its project');
    await go(A, '#/p/Maple%20St'); await A.click('#new-day'); await A.waitForSelector('.jn-today-pill'); await A.click('.jn-item >> nth=0'); await A.keyboard.press('End'); await A.keyboard.press('Enter'); await A.keyboard.type('From the computer'); await A.keyboard.press('Escape');
    await go(B, '#/p/Pier%209'); await B.click('#new-day'); await B.waitForSelector('.jn-today-pill'); await B.click('.jn-item >> nth=0'); await B.keyboard.press('End'); await B.keyboard.press('Enter'); await B.keyboard.type('From the iPad'); await B.keyboard.press('Escape');
    await sync(A); await sync(B); await sync(A); const day = (p) => p.evaluate(() => window.__notesmith.current.items.map((x) => x.text));
    ok(J(await day(A)) === J(await day(B)) && (await day(A)).filter((x) => /^From the computer$|From the iPad \[\[Pier 9\]\]/.test(x)).length === 2, 'both are on the day, on both', [await day(A), await day(B)]);
    ok((await shown(A)).includes('-From the computer') && !(await shown(A)).includes('From the iPad') && (await shown(B)).includes('From the iPad') && !/computer/.test(J(await shown(B))), 'each still shows its project’s', [await shown(A), await shown(B)]);
    ok(!a.errs.length && !b.errs.length, 'no errors', [a.errs, b.errs]); await a.c.close(); await b.c.close(); (ms.close || ms.stop || (() => {}))();
  },
};

(async () => {
  const browser = await chromium.launch(), want = process.argv.slice(2).filter((x) => parts[x]);
  for (const k of want.length ? want : Object.keys(parts)) { console.log(`— ${k}`); await parts[k](browser).catch((e) => ok(false, `${k} stopped`, e.stack)); }
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
