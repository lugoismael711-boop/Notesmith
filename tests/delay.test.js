// The delay log: lines that say “Delay: …”, the box that writes them, and the log on the project's page.
// Run: node tests/delay.test.js [read] [line] [doc] [log] [touch]  (with the app served on URL)
const { chromium, devices } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', OUT = process.env.OUT;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 900))); if (!c) failed++; };
const J = JSON.stringify, PC = { viewport: { width: 1300, height: 900 } }, B = '•\u00a0';
const day = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, say = (iso) => { const [y, m, d] = iso.split('-'); return `${+m}/${+d}/${y.slice(2)}`; };
const seed = (p) => p.evaluate(async () => {
  const d = (k) => { const x = new Date(); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); }, at = (k) => new Date(Date.now() + k * 864e5).toISOString(), B = '•\u00a0', f = (k) => { const [y, m, dd] = d(k).split('-'); return `${+m}/${+dd}/${y.slice(2)}`; };
  const notes = [
    { id: 'd0', type: 'journal', day: d(0), title: '', created: at(0), updated: at(0), blocks: [], items: [{ id: 'i1', text: 'Rain, no deck work [[Maple St]]', indent: 0 }, { id: 'i2', text: 'TODO Ask about the crane [[Maple St]]', indent: 0 }] },
    { id: 'd1', type: 'journal', day: d(-3), title: '', created: at(-3), updated: at(-3), blocks: [], items: [{ id: 'j1', text: 'Delay: Steel came late (materials, 3 days) [[Maple St]]', indent: 0 }, { id: 'j2', text: 'Delay: Power was off (at the north gate) [[Maple St]]', indent: 0 }, { id: 'j3', text: 'Delay: Not this job (weather, 9 days) [[Pier 9]]', indent: 0 }] },
    { id: 'm1', type: 'meeting', title: 'OAC Meeting #14', project: 'Maple St', created: at(-11), updated: at(-11), meeting: { series: 'OAC Meeting', number: 14, when: d(-11) + 'T10:00', next: d(3) + 'T10:00', attendees: [{ name: 'Dana Cole', company: 'Cole Arch' }], actions: [{ id: 'a1', text: 'Panel schedule', owner: 'Apex', due: d(3), status: 'open', seq: 1, note: `Delay: Waiting on the revised riser (design, 6 days, ${f(-20)})`, nextAct: '' }] },
      blocks: [{ id: 'b1', type: 'text', head: 'Schedule', text: B + 'The hoist is late' }] },
    { id: 'r1', type: 'rfi', title: 'Stair landing', project: 'Maple St', created: at(-9), updated: at(-9), blocks: [], rec: { no: '041', moves: [{ id: 'x', who: 'Dana Cole', at: d(-9) }] } },
    { id: 'n2', type: 'note', title: 'Pier', project: 'Pier 9', created: at(-5), updated: at(-5), blocks: [{ id: 't1', type: 'text', text: 'x' }] },
    { id: 'n3', type: 'note', title: 'Oak', project: 'Oak Ave', created: at(-5), updated: at(-5), blocks: [{ id: 't1', type: 'text', text: 'x' }] },
  ];
  const db = await new Promise((r) => { const q = indexedDB.open('notesmith'); q.onsuccess = () => r(q.result); }), tx = db.transaction('notes', 'readwrite'); for (const n of notes) tx.objectStore('notes').put(n); await new Promise((r) => { tx.oncomplete = r; }); db.close();
});
async function start(browser, o, at = '#/p/Maple%20St') {
  const c = await browser.newContext({ serviceWorkers: 'block', ...(o.isMobile ? {} : { permissions: ['clipboard-read', 'clipboard-write'] }), ...o });
  await c.addInitScript(() => { try { for (const [k, v] of Object.entries({ ownerName: 'Sam Hill', backupRemind: 'off' })) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } });
  const p = await c.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => /localStorage/.test(e.message) || errs.push(e.stack));
  await p.goto(URL_); await p.waitForFunction(() => window.__notesmith); await seed(p); await p.goto('about:blank'); await p.goto(URL_ + at); await p.waitForFunction(() => window.__notesmith && window.__notesmith.notes.length > 4); await p.waitForTimeout(200);
  return { c, p, errs };
}
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(250); };
const item = (p, id) => p.evaluate((i) => window.__notesmith.notes.flatMap((n) => n.items || []).find((x) => x.id === i).text, id), toast = (p) => p.textContent('#toast');
const md = (id) => `.jn-item[data-id="${id}"] .jn-md`, rows = (p) => p.$$eval('[data-card="delays"] .pp-r', (l) => l.map((x) => [...x.querySelectorAll('.pp-t, small, .pp-d')].map((y) => y.textContent).join(' | ')));

const parts = {
  async read(browser) {
    const { c, p, errs } = await start(browser, PC);
    const r = await p.evaluate(async () => { const D = await import('./js/delay.js'), f = (s) => { const x = D.delayOf(s); return x && [x.text, x.cause, x.days, x.on, x.tags].join('|'); };
      return ['Delay: Rain (weather, 2 days, 12/22/26)', '• **Delay:** Late steel (Materials, half a day) [[Maple St]]', 'Delay: Gate shut (at the north gate)', 'Delay: No power (owner)', 'Delay: Slab (strike, 1.5 days lost)', 'Delay: Waiting on (a) riser', 'delay: Inspector did not come', 'Delays are bad', 'Delay:', 'Delay: Fire (2 days, 14/40/26)', 'Delay: Rain (2 work days)'].map(f)
        .concat([D.delayText({ text: ' Rain ', cause: 'Weather', days: 1, on: '2026-12-22' }), D.delayText({ text: 'Rain', cause: '', days: null, on: '2026-12-22' }, '2026-12-22'), D.delayText({ text: 'Strike', cause: 'Union (local 3)', days: 0.5, on: '' })]); });
    const want = ['Rain|Weather|2|2026-12-22|', 'Late steel|Materials|0.5|| [[Maple St]]', 'Gate shut (at the north gate)||||', 'No power|Owner|||', 'Slab|Strike|1.5||', 'Waiting on (a) riser||||', 'Inspector did not come||||', null, null, 'Fire|14/40/26|2||', 'Rain||2||', 'Delay: Rain (weather, 1 day, 12/22/26)', 'Delay: Rain', 'Delay: Strike (Union local 3, half a day)'];
    r.forEach((x, i) => ok(x === want[i], `reads and writes: ${want[i]}`, x)); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async line(browser) {
    const { c, p, errs } = await start(browser, PC); await go(p, '#/n/d0');
    await p.click(md('i1')); await p.keyboard.press('End'); await p.keyboard.type(' /delay'); await p.waitForSelector('.jn-ac-i'); await p.keyboard.press('Enter'); await p.waitForSelector('dialog[open] #dl-text');
    ok((await p.inputValue('#dl-text')) === 'Rain, no deck work', 'from /: the line’s words, without the project', await p.inputValue('#dl-text'));
    await p.click('[data-cause="Weather"]'); await p.fill('#dl-days', 'two'); await p.click('dialog[open] button[value="ok"]'); ok(/Write the days as a number/.test(await p.textContent('.kd-err')) && await p.$('dialog[open]'), 'days that aren’t a number: it says so');
    await p.fill('#dl-days', '1'); if (OUT) await p.screenshot({ path: OUT + '/delay-box.png' }); await p.keyboard.press('Enter'); await p.waitForSelector('dialog', { state: 'detached' }).catch(() => {}); await p.waitForTimeout(200);
    ok((await item(p, 'i1')) === 'Delay: Rain, no deck work (weather, 1 day) [[Maple St]]', 'the line says it, and keeps its project', await item(p, 'i1'));
    ok(/^Delay Rain, no deck work Weather · 1 day/.test((await p.textContent(md('i1'))).trim()), 'and shows it', await p.textContent(md('i1')));
    await p.click('.jn-item[data-id="i1"] .jn-decb'); await p.waitForSelector('dialog[open] #dl-text'); ok((await p.inputValue('#dl-cause')) === 'Weather' && (await p.inputValue('#dl-days')) === '1' && (await p.inputValue('#dl-on')) === day(0), 'a tap on Delay opens it again');
    await p.fill('#dl-days', ''); await p.fill('#dl-on', day(-1)); await p.click('dialog[open] button[value="ok"]'); await p.waitForTimeout(200); ok((await item(p, 'i1')) === `Delay: Rain, no deck work (weather, ${say(day(-1))}) [[Maple St]]`, 'no days yet, and it started yesterday', await item(p, 'i1'));
    await p.click('.jn-item[data-id="i1"] .jn-decb'); await p.click('dialog[open] button[value="off"]'); await p.waitForTimeout(200); ok((await item(p, 'i1')) === 'Rain, no deck work [[Maple St]]', 'or it isn’t a delay', await item(p, 'i1'));
    await p.click(md('i2')); await p.keyboard.press('End'); await p.keyboard.type(' /delay'); await p.waitForSelector('.jn-ac-i'); await p.keyboard.press('Enter'); await p.waitForSelector('dialog[open] #dl-text'); await p.click('dialog[open] button[value="cancel"]'); await p.waitForTimeout(150); ok(!/Delay:/.test(await item(p, 'i2')), 'Cancel changes nothing', await item(p, 'i2'));
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async doc(browser) {
    const { c, p, errs } = await start(browser, PC, '#/n/m1');
    await p.click('#blocks .tb-ta, #blocks [data-id="b1"]'); await p.keyboard.press('End'); await p.click('#note-menu'); await p.click('.menu [data-v="delay"]'); await p.waitForSelector('dialog[open] #dl-text');
    ok((await p.inputValue('#dl-text')) === 'The hoist is late', 'in a document: the line you’re on', await p.inputValue('#dl-text')); await p.click('[data-cause="Equipment"]'); await p.fill('#dl-days', '2.5'); await p.click('dialog[open] button[value="ok"]'); await p.waitForTimeout(250);
    const b = await p.evaluate(() => window.__notesmith.current.blocks[0]); ok(b.text === `${B}Delay: The hoist is late (equipment, 2.5 days)` && J(b.fmt).includes('"b":1') && /In Maple St’s delays/.test(await toast(p)), 'the line says it, and it’s in the project’s delays', [b, await toast(p)]);
    await p.click('#toast button'); await p.waitForTimeout(200); ok((await p.evaluate(() => window.__notesmith.current.blocks[0].text)) === `${B}The hoist is late`, 'Undo');
    ok(!errs.length, 'no errors', errs); await c.close();
  },
  async log(browser) {
    const { c, p, errs } = await start(browser, PC); let l = await rows(p);
    ok(l.length === 3 && l[0] === `Steel came late | Materials · ${say(day(-3))} | 3 days` && l[1] === `Power was off (at the north gate) | What caused it? · ${say(day(-3))} | How long?` && l[2] === `Waiting on the revised riser | Design · ${say(day(-20))} · OAC #14 | 6 days`, 'the log: days, meetings and action items of this project only, the latest first', l);
    ok(/Logged so far\s*Design 6 · Materials 3\s*9 days/.test((await p.textContent('[data-card="delays"] .rl-tot')).replace(/(\d)(\d days)/, '$1 $2')), 'the total, and for each cause', await p.textContent('[data-card="delays"] .rl-tot'));
    ok(await p.$('[data-card="decisions"]') && await p.$('[data-card="asks"]'), 'a project with RFIs has its decisions and delays too');
    if (OUT) await (await p.$('[data-card="delays"]')).screenshot({ path: OUT + '/delay-log.png' });
    await p.click('[data-do="delay-copy"]'); await p.waitForTimeout(150); const t = await p.evaluate(() => navigator.clipboard.readText()); ok(/^Maple St: delays, .*\nDate\tWhat held the job up\tCause\tDays lost\tWhere it’s written\n.*\tWaiting on the revised riser\tDesign\t6\tOAC #14\n.*\n.*\n\tTotal\t\t9\t$/.test(t), 'copied, the first one first, with a total', t);
    await p.click('[data-do="delay-new"]'); await p.waitForSelector('dialog[open] #dl-text'); await p.fill('#dl-text', 'Inspector didn’t come'); await p.click('[data-cause="Inspection"]'); await p.fill('#dl-days', '1'); await p.click('dialog[open] button[value="ok"]'); await p.waitForTimeout(300);
    l = await rows(p); ok(l.length === 4 && /^Inspector didn’t come \| Inspection · .* \| 1 day$/.test(l[0]) && /on Today/.test(await toast(p)), '＋ Add: on Today, and in the log', l); ok(await p.evaluate(() => window.__notesmith.notes.find((n) => n.id === 'd0').items.some((x) => x.text === 'Delay: Inspector didn’t come (inspection, 1 day) [[Maple St]]')), 'as a line of today, filed under it');
    await p.click('[data-card="delays"] .pp-r:has-text("revised riser")'); await p.waitForTimeout(600); ok((await p.evaluate(() => window.__notesmith.current.id)) === 'm1', 'a tap opens where it’s written');
    await go(p, '#/p/Oak%20Ave'); ok(/Start a line with “Delay:”/.test(await p.textContent('[data-card="delays"]')), 'a project with none says how'); ok(!errs.length, 'no errors', errs); await c.close();
  },
  async touch(browser) {
    for (const [name, d] of [['phone', 'iPhone 13'], ['ipad', 'iPad Pro 11']]) {
      const { c, p, errs } = await start(browser, devices[d]); await p.waitForTimeout(200); await (await p.$('[data-card="delays"]')).scrollIntoViewIfNeeded(); if (OUT) await p.screenshot({ path: `${OUT}/delay-${name}.png` });
      await p.tap('[data-do="delay-new"]'); await p.waitForSelector('dialog[open] #dl-text'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('dialog[open] input, dialog[open] button, dialog[open] textarea')].every((x) => x.getBoundingClientRect().right <= innerWidth + 1)), `${name}: the box fits`);
      if (OUT) await p.screenshot({ path: `${OUT}/delay-box-${name}.png` }); ok(!errs.length, `${name}: no errors`, errs); await c.close();
    }
  },
};
(async () => {
  const want = process.argv.slice(2), browser = await chromium.launch();
  for (const k of Object.keys(parts)) if (!want.length || want.includes(k)) { console.log(k); try { await parts[k](browser); } catch (e) { ok(false, `${k}: ${e.message.split('\n').slice(0, 3).join(' ')}`); } }
  await browser.close(); console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
})();
