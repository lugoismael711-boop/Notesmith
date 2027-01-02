// Formatting: Word's keys, what's copied and pasted, and that it stays on its words everywhere it's shown.
// Run: node tests/format.test.js  (with the app served on URL). Word, Outlook, Excel and Google Docs are stood in for
// by HTML like theirs, and Scribble by text put in: try both by hand on a real iPad and in Word before a big change.
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const URL_ = process.env.URL || 'http://localhost:8765/';
const N = '\u00a0', I4 = N.repeat(4), J = JSON.stringify;
/** The formatted parts of a text: [[words, 'b i c:#ff0000'], …] */
const marks = (b, k = 'text', f = 'fmt') => ((b && b[f]) || []).map(([s, e, st]) => [b[k].slice(s, e), Object.keys(st).map((x) => (st[x] === 1 ? x : x + ':' + st[x])).join(' ')]);
const WORD = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style><!--
 p.MsoNormal, li.MsoNormal {margin-top:0in;margin-right:0in;margin-bottom:8.0pt;margin-left:0in;line-height:107%;font-size:11.0pt;font-family:"Calibri",sans-serif;}
 p.MsoListParagraphCxSpFirst, p.MsoListParagraphCxSpMiddle, p.MsoListParagraphCxSpLast{margin-left:.5in;margin-bottom:0in;font-size:11.0pt;}
 @list l0:level1{mso-level-number-format:bullet;} --></style></head><body lang=EN-US style='tab-interval:.5in'><!--StartFragment-->
<p class=MsoNormal><b>Safety</b> is <i>first</i> and <u>always</u><o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol;mso-bidi-font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Hard hats <b>required</b><o:p></o:p></p>
<p class=MsoListParagraphCxSpMiddle style='margin-left:1.0in;text-indent:-.25in;mso-list:l0 level2 lfo1'><![if !supportLists]><span style='font-family:"Courier New"'><span style='mso-list:Ignore'>o<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]><span style='color:red'>Level 4</span> and <span style='background:yellow;mso-highlight:yellow'>roof</span></p>
<p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l1 level1 lfo2'><![if !supportLists]><span style='mso-list:Ignore'>1.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span><![endif]>First <s>old</s></p>
<p class=MsoNormal><span style='font-size:22.0pt;line-height:107%'>Big</span> see <a href="https://example.com/a">the link</a><o:p></o:p></p>
<!--EndFragment--></body></html>`;
const mk = async (browser, opt) => { const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true, ...opt }); await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(URL_).origin }).catch(() => {}); await ctx.addInitScript(() => { delete window.showSaveFilePicker; }); const p = await ctx.newPage(); p.errs = []; p.setDefaultTimeout(8000); p.on('pageerror', (e) => p.errs.push((e.stack || e.message).slice(0, 300)));  await p.goto(URL_);
  p.newDoc = async (type, title) => { await p.click('#new-note'); await p.click(`.menu [data-v="t:${type}"]`); await p.waitForSelector('.info-dlg'); await p.fill('#info-title', title); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.info-dlg', { state: 'detached' }); };
  p.note = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.current)));
  p.pasteHTML = (html, text = 'x') => p.evaluate(([h, t]) => { const ta = document.activeElement, dt = new DataTransfer(); if (h) dt.setData('text/html', h); dt.setData('text/plain', t); return ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [html, text]);
  return p; };

const parts = {
  async keys(launch, ok, log) {
    const browser = await launch();
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(URL_).origin });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(URL_);
    const newDoc = async (type, title) => { await p.click('#new-note'); await p.click(`.menu [data-v="t:${type}"]`); await p.waitForSelector('.info-dlg'); await p.fill('#info-title', title); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.info-dlg', { state: 'detached' }); };
    const note = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__notesmith.current)));
    const blk = async (i = 0) => { const b = (await note()).blocks.filter((x) => x.type === 'text')[i]; return b; };
    const marks = (b) => (b.fmt || []).map(([s, e, st]) => [b.text.slice(s, e), Object.keys(st).map((k) => (st[k] === 1 ? k : k + ':' + st[k])).join(' ')]);
    const pasteHTML = (html, text = '', sel = null) => p.evaluate(([h, t, sl]) => { const ta = sl ? document.querySelector(sl) : document.activeElement; const dt = new DataTransfer(); if (h) dt.setData('text/html', h); dt.setData('text/plain', t); const g = getSelection(); const at = ta.rich && g.anchorNode ? (g.anchorNode.nodeType === 3 ? g.anchorNode.parentElement : g.anchorNode) : ta; return at.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [html, text, sel]);
    log('Typing and keys');
    await newDoc('note', 'Fmt');
    await p.click('.tb-ta');
    await p.keyboard.type('Plain ');
    ok(await p.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', 'plain text stays in a plain box');
    await p.keyboard.press('Control+b');
    await p.keyboard.type('bold');
    await p.keyboard.press('Control+b');
    await p.keyboard.type(' then ');
    await p.keyboard.press('Control+i');
    await p.keyboard.type('ital');
    await p.keyboard.press('Control+i');
    await p.keyboard.type(' end');
    let b = await blk();
    ok(b.text === 'Plain bold then ital end' && J(marks(b)) === J([['bold', 'b'], ['ital', 'i']]), 'Ctrl+B and Ctrl+I on and off while typing', [b.text, marks(b)]);
    await p.keyboard.press('Control+z');
    await p.evaluate(() => 0);
    await p.keyboard.press('Control+y');
    ok(J(marks(await blk())) === J(marks(b)), 'undo and redo keep it', marks(await blk()));
    // select a word and underline
    await p.keyboard.press('Control+Home');
    await p.keyboard.press('Shift+Control+ArrowRight');
    await p.keyboard.press('Control+u');
    b = await blk(); ok(/^Plain ?$/.test(marks(b)[0][0]) && marks(b)[0][1] === 'u', 'Ctrl+U on a selection', marks(b));
    await p.keyboard.press('Control+u');
    ok(!marks(await blk()).some((m) => m[1].includes('u')), 'again: off', marks(await blk()));
    // in the middle of a word
    await p.keyboard.press('Control+Home'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Control+b');
    ok(marks(await blk())[0][0] === 'Plain', 'in the middle of a word: the word (as Word does)', marks(await blk()));
    await p.keyboard.press('Control+a'); await p.keyboard.press('Control+Space');
    ok(!(await blk()).fmt, 'Ctrl+Space clears it all', marks(await blk()));
    // enter & caret
    log('Lines, lists');
    await p.keyboard.press('Control+End');
    await p.keyboard.press('Control+b'); await p.keyboard.type(' B');
    await p.keyboard.press('Enter'); await p.keyboard.type('next');
    b = await blk(); ok(b.text.endsWith(' B\nnext') && J(marks(b)) === J([[' B', 'b'], ['next', 'b']]), 'Enter: bold goes on', [b.text, marks(b)]);
    await p.keyboard.press('Control+b');
    await p.keyboard.press('Enter'); await p.keyboard.type('- item one'); await p.keyboard.press('Enter'); await p.keyboard.type('two ');
    await p.keyboard.press('Control+b'); await p.keyboard.type('strong'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.type('sub');
    b = await blk();
    ok(b.text.endsWith(`\n•${N}item one\n•${N}two strong\n${I4}–${N}sub`) && J(marks(b).slice(-2)) === J([['strong', 'b'], ['sub', 'b']]), 'bullets, Enter and Tab work in it', [b.text, marks(b)]);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace');
    b = await blk(); ok(b.text.endsWith('two strong\n'), 'Backspace takes the marker off', b.text);
    const caret = () => p.evaluate(() => { const a = document.activeElement, c = a.parentElement.querySelector('.caret'); const g = getSelection().getRangeAt(0).getBoundingClientRect(); const r = c.getBoundingClientRect(); return { hidden: c.hidden, x: r.left, y: r.top, gx: g.left, gy: g.top, s: a.selectionStart, n: a.value.length }; });
    await p.keyboard.press('ArrowUp'); await p.keyboard.press('End'); await p.waitForTimeout(60);
    let c = await caret(); ok(!c.hidden && Math.abs(c.x - c.gx) < 3 && Math.abs(c.y - c.gy) < 14, 'the drawn cursor is at the real one', c);
    log('Paste from Word');
    await p.keyboard.press('Control+a'); await p.keyboard.press('Delete');
    await p.keyboard.press('Control+Space');
    let pd = await pasteHTML(WORD, 'x');
    b = await blk();
    ok(!pd && b.text === `Safety is first and always\n•${N}Hard hats required\n${I4}–${N}Level 4 and roof\n1.${N}First old\nBig see the link`, 'Word: lines, bullets, levels, numbers', [pd, b.text]);
    ok(J(marks(b)) === J([['Safety', 'b'], ['first', 'i'], ['always', 'u'], ['required', 'b'], ['Level 4', 'c:#ff0000'], ['roof', 'h:#ffff00'], ['old', 's'], ['Big', 'z:200'], ['the link', 'a:https://example.com/a']]), 'Word: bold, italic, underline, color, highlight, struck, size, link', marks(b));
    log('Copy, then paste');
    const copied = await (async () => { await p.keyboard.press('Control+a'); await p.keyboard.press('Control+c'); return p.evaluate(async () => { const it = (await navigator.clipboard.read())[0]; const o = {}; for (const t of it.types) o[t] = await (await it.getType(t)).text(); return o; }); })();
    ok(copied['text/plain'] === b.text, 'copied as text', copied['text/plain']);
    const H = copied['text/html'] || ''; 
    ok(/<b>Safety<\/b>/.test(H) && /<i>first<\/i>/.test(H) && /<u>always<\/u>/.test(H) && /<ul[\s\S]*<ul[\s\S]*<ol/.test(H) && /<s>old<\/s>/.test(H) && /href="https:\/\/example.com\/a"/.test(H), 'copied as HTML, with real lists', H);
    const before = [b.text, marks(b)];
    await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.press('Control+v');
    b = await blk(); ok(b.text === before[0] + '\n' + before[0].replace(/^/, '') && marks(b).length === before[1].length * 2, 'pasted again with Ctrl+V: the same', [b.text, marks(b)]);
    // html only (ours, own type lost)
    await p.keyboard.press('Control+a'); await p.keyboard.press('Delete');
    await pasteHTML(H, before[0]);
    b = await blk(); ok(b.text === before[0] && J(marks(b)) === J(before[1]), 'our HTML alone gives the same back', [b.text, marks(b)]);
    await p.keyboard.press('Control+a'); await p.keyboard.press('Control+x');
    b = await blk(); ok(b.text === '' && !b.fmt, 'cut', b.text);
    await p.keyboard.press('Control+Shift+V'); await p.waitForTimeout(100);
    b = await blk(); ok(b.text === before[0] && !b.fmt, 'Ctrl+Shift+V: only the text', [b.text, marks(b)]);
    ok(!errs.length, 'no errors', errs);
  },
  async programs(launch, ok, log) {
    const browser = await launch();
    const p = await mk(browser, { viewport: { width: 1400, height: 900 } });
    const read = (h) => p.evaluate(async (html) => { const F = await import('/js/format.js'); const r = F.readHTML(html); if (!r) return null; const t = F.buildText(r.lines); return { ...t, rich: r.rich, md: F.toMarkdown(r.lines) }; }, h);
    log('What other programs copy');
    let r = await read('<html><body><!--StartFragment--><div style="font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: rgb(0, 0, 0);">Hi <b>Team</b>,</div><div style="font-family: Calibri; font-size: 11pt;"><br></div><ul style="margin-top: 0px;"><li style="font-size: 11pt;"><span style="color: rgb(192, 0, 0);">Late</span> submittals</li><ul><li style="font-size: 11pt;">Doors</li></ul></ul><ol start="3"><li style="font-size:11pt">Third</li></ol><!--EndFragment--></body></html>');
    ok(r.text === `Hi Team,\n\n•${N}Late submittals\n${I4}–${N}Doors\n3. Third` && J(marks(r)) === J([['Team', 'b'], ['Late', 'c:#c00000']]), 'Outlook: bold, a blank line, bullets and a sub-bullet; a list starting at 3 keeps its 3', [r.text, marks(r)]);
    r = await read('<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;"><span style="font-size:11pt;font-weight:700;color:#000000;background-color:transparent;text-decoration:none;">Head</span></p><ol style="margin-top:0;"><li dir="ltr" style="list-style-type:decimal;font-size:11pt;"><p dir="ltr" role="presentation"><span style="font-size:11pt;font-style:italic;">one</span></p></li><ol><li dir="ltr" style="list-style-type:lower-alpha;font-size:11pt;"><p><span style="font-size:11pt;text-decoration:underline;">two</span></p></li></ol></ol></b><br class="Apple-interchange-newline">');
    ok(r.text === `Head\n1.${N}one\n${I4}a.${N}two` && J(marks(r)) === J([['Head', 'b'], ['one', 'i'], ['two', 'u']]), 'Google Docs: bold, italic, underline, a numbered list with a. under 1.', [r.text, marks(r)]);
    r = await read('<html><head><style><!--table{} .xl65{font-weight:700;color:windowtext;border:.5pt solid black;} .xl66{color:red;text-decoration:underline;}--></style></head><body><table border=0><!--StartFragment--><col width=64><tr height=20><td class=xl65 width=64>Trade</td><td class=xl65>Cost</td></tr><tr><td class=xl66>Steel</td><td align=right>1,200</td></tr><!--EndFragment--></table></body></html>');
    ok(r.text === 'Trade\tCost\nSteel\t1,200' && J(marks(r)) === J([['Trade', 'b'], ['Cost', 'b'], ['Steel', 'u c:#ff0000']]), 'Excel: rows with tabs, bold headings, a red underlined cell', [r.text, marks(r)]);
    r = await read('<div style="font-size:16px;color:rgb(31,35,40)"><h2>Scope</h2><p>One <strong>two</strong></p><p>Three <code>x</code></p><script>alert(1)</script><img src="https://example.invalid/x.png" onerror="window.__bad=1"><a href="javascript:alert(1)">bad</a></div>');
    ok(r.text === 'Scope\nOne two\n\nThree x\n\nbad' && !marks(r).some((m) => m[0] === 'bad') && marks(r)[0][1] === 'b z:150' && J(marks(r)[1]) === J(['two', 'b']) && !(await p.evaluate(() => window.__bad)), 'a web page: a big bold heading, paragraphs apart, nothing that runs', [r.text, marks(r)]);
    r = await read('<p>just words</p>'); ok(r && !r.rich, 'plain words in HTML: nothing to keep', r);
    // random round trips through our own HTML
    const bad = await p.evaluate(async () => {
      const F = await import('/js/format.js'), L = await import('/js/lists.js');
      let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n, bad = [];
      const W = ['pour', 'Level 4', 'RFI #12', 'a & b', '<tag>', 'steel', 'x  y', '“ok”', 'é', '100%'], S = [{ b: 1 }, { i: 1 }, { u: 1 }, { s: 1 }, { c: '#c00000' }, { h: '#ffff00' }, { z: 150 }, { b: 1, i: 1, c: '#0070c0' }, { a: 'https://example.com/?a=1&b=2' }, { v: 'sup' }, {}];
      for (let k = 0; k < 400; k++) {
        const ls = []; let lvl = 0;
        for (let i = 0, n = 1 + rnd(7); i < n; i++) {
          const kind = [null, 'bullet', 'number'][rnd(3)]; lvl = kind ? Math.min(lvl + 1, rnd(4)) : 0; if (i === 0) lvl = 0;
          let text = '', ks = [];
          for (let j = 0, m = 1 + rnd(4); j < m; j++) { const t = (j ? ' ' : '') + W[rnd(W.length)], key = F.keyOf(S[rnd(S.length)]); text += t; for (let q = 0; q < t.length; q++) ks.push(key); }
          ls.push({ lvl, kind, text, ks });
        }
        const a = F.buildText(ls), h = F.clipHTML(a.text, a.fmt), rr = F.readHTML(h), b = rr && F.buildText(rr.lines);
        if (!b || a.text !== b.text || JSON.stringify(a.fmt) !== JSON.stringify(b.fmt)) bad.push([a, h, b]);
      }
      return bad;
    });
    ok(!bad.length, '400 random texts copied and pasted back through HTML: all the same', [bad.length, bad[0]]);
    // follow: typing anywhere keeps every other letter's style
    const bad2 = await p.evaluate(async () => {
      const F = await import('/js/format.js'); let seed = 11; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n, out = [];
      for (let k = 0; k < 600; k++) {
        const n = 3 + rnd(20), text = Array.from({ length: n }, () => 'abc \n'[rnd(5)]).join(''), ks = [...text].map((c) => (c === '\n' ? '' : ['', '{"b":1}', '{"i":1}'][rnd(3)])), at = rnd(n + 1), del = rnd(3), ins = ['', 'x', 'yy'][rnd(3)];
        const nt = text.slice(0, at) + ins + text.slice(at + del), f = F.follow(text, ks, nt, at + ins.length).ks, want = [...ks.slice(0, at), ...new Array(ins.length).fill(null), ...ks.slice(at + del)];
        if (want.some((w, i) => w != null && w !== f[i])) out.push([text, ks, nt, f]);
      }
      return out;
    });
    ok(!bad2.length, '600 random edits: every other letter keeps its style', [bad2.length, bad2[0]]);

    log('A meeting: sections, action notes, files, the next meeting');
    await p.newDoc('meeting', 'OAC');
    await p.evaluate(async () => { const n = window.__notesmith.current; n.project = 'Malta'; n.meeting = { ...(n.meeting || {}), series: 'OAC', number: 1 }; });
    await p.click('#note-menu'); await p.click('.menu [data-v="sec-add"]'); await p.fill('.info-dlg input', 'Schedule'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.info-dlg', { state: 'detached' });
    const sec = '.blk-text.has-head .tb-ta';
    await p.click(sec);
    await p.pasteHTML('<ul><li>Steel <b>late</b></li><li>Roof <i>on time</i><ul><li><u>TPO</u></li></ul></li></ul>');
    let n = await p.note(), b = n.blocks.find((x) => x.head === 'Schedule');
    ok(b.text === `•${N}Steel late\n•${N}Roof on time\n${I4}–${N}TPO` && J(marks(b)) === J([['late', 'b'], ['on time', 'i'], ['TPO', 'u']]), 'pasted in an empty section: in place of its empty bullet', [b.text, marks(b)]);
    await p.keyboard.press('Enter'); await p.pasteHTML('<p>alpha <b>one</b></p><p>beta</p>');
    b = (await p.note()).blocks.find((x) => x.head === 'Schedule');
    ok(b.text.endsWith(`\n${I4}–${N}alpha one\n${I4}–${N}beta`), 'paragraphs pasted in a list: items of it', b.text);
    // split by a file at the end of "Steel late"
    await p.evaluate(() => { const ta = document.querySelector('.blk-text.has-head .tb-ta'); ta.focus(); const at = ta.value.indexOf('late') + 4; ta.setSelectionRange(at, at); });
    await p.waitForTimeout(50);
    const [fc] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8000 }), p.click('#add-photo')]);
    await fc.setFiles(path.join(__dirname, '..', 'icons', 'icon-192.png'));
    await p.waitForSelector('dialog[open]', { timeout: 8000 }); await p.keyboard.press('Escape'); await p.waitForSelector('dialog[open]', { state: 'detached', timeout: 5000 });
    n = await p.note(); let tx = n.blocks.filter((x) => x.type === 'text');
    let k = tx.findIndex((x) => x.head === 'Schedule');
    ok(tx[k].text === `•${N}Steel late` && J(marks(tx[k])) === J([['late', 'b']]) && J(marks(tx[k + 1]).slice(0, 2)) === J([['on time', 'i'], ['TPO', 'u']]), 'a photo put in the middle: each part keeps its formatting', [tx.map((x) => x.text), marks(tx[k]), marks(tx[k + 1])]);
    await p.keyboard.press('Control+z'); await p.waitForTimeout(80);
    b = (await p.note()).blocks.find((x) => x.head === 'Schedule'); ok(marks(b).length === 4, 'undo puts it back together', marks(b));
    // action item with notes
    if (!(await p.isVisible('.ai-add'))) await p.click('.aif-toggle');
    await p.click('.ai-add'); await p.keyboard.type('Get the shop drawings');
    await p.click('.ai-notes-btn'); await p.click('.ai-note');
    await p.keyboard.type('Waiting on '); await p.keyboard.press('Control+b'); await p.keyboard.type('ACME'); await p.keyboard.press('Control+b'); await p.keyboard.type(' now'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.press('Control+i'); await p.keyboard.type('call'); 
    let a = (await p.note()).meeting.actions[0];
    ok(a.note === `•${N}Waiting on ACME now\n${I4}–${N}call` && J(marks(a, 'note', 'noteFmt')) === J([['ACME', 'b'], ['call', 'i']]), 'Ctrl+B and Ctrl+I in an action item’s notes, with bullets', [a.note, marks(a, 'note', 'noteFmt')]);
    await p.evaluate(() => window.__notesmith.flush()); await p.reload(); await p.waitForSelector('.tb-ta.rich');
    ok(await p.evaluate(() => [...document.querySelectorAll('.tb-ta.rich span')].some((s) => s.textContent === 'late' && getComputedStyle(s).fontWeight === '700')), 'opened again: still bold');
    // exports
    const [dl] = await Promise.all([p.waitForEvent('download'), (async () => { await p.click('#note-menu'); await p.click('.menu [data-v="html"]'); })()]);
    const html = fs.readFileSync(await dl.path(), 'utf8');
    ok(/Steel <b>late<\/b>/.test(html) && /<u>TPO<\/u>/.test(html) && /Waiting on <b>ACME<\/b> now/.test(html), 'the minutes: bold, underline, and in the action notes', html.slice(html.indexOf('Steel') - 200, html.indexOf('Steel') + 300));
    await p.evaluate(() => navigator.clipboard.writeText('')); await p.click('#note-menu'); await p.click('.menu [data-v="copy"]'); await p.waitForTimeout(300);
    const cp = await p.evaluate(async () => { const it = (await navigator.clipboard.read())[0]; const o = {}; for (const t of it.types) o[t] = await (await it.getType(t)).text(); return o; });
    ok(/<li>Steel <b>late<\/b>/.test(cp['text/html'] || '') && /<b>Schedule<\/b>/.test(cp['text/html']) && /<b>ACME<\/b>/.test(cp['text/html']) && /schedule/i.test(cp['text/plain']), 'Copy the whole note: with its headings, lists, formatting and action items', cp);
    // next meeting: earlier notes and history
    await p.click('#note-menu'); await p.click('.menu [data-v="next-meeting"]'); await p.waitForTimeout(500);
    if (await p.$('.dlg button[value="ok"]')) { await p.click('.dlg button[value="ok"]'); await p.waitForTimeout(400); }
    await p.click('.tb-pastbtn');
    ok(/Steel <b>late<\/b>/.test(await p.innerHTML('.tb-past')), 'the next meeting: earlier notes keep it', await p.innerHTML('.tb-past'));
    if (!(await p.isVisible('.ai-notes-btn'))) await p.click('.aif-toggle');
    if (!(await p.$('.ai-hist'))) await p.click('.ai-notes-btn');
    ok(/<b>ACME<\/b>/.test(await p.innerHTML('.ai-hist')), 'and an item’s history', await p.innerHTML('.ai-hist'));
    // an older version changes the text
    const heal = await p.evaluate(async () => { const F = await import('/js/format.js'); const o = { text: 'one two three', fmt: [[4, 7, { b: 1 }]], fmtOf: 'one two three' }; o.text = 'one more two three'; return F.getFmt(o); });
    ok(J(heal) === J([[9, 12, { b: 1 }]]), 'text changed by an older version: the formatting stays on its words', heal);

    log('The journal');
    await p.click('#new-day'); await p.waitForSelector('.jn-item');
    const its = (await p.textContent('.jn-forb')).replace(/🏗|▾/g, '').trim(), tag = ` [[${its}]]`, items = async () => (await p.note()).items.map((x) => '  '.repeat(x.indent) + x.text);          // (the day is for the project last opened: its lines are filed under it)
    await p.click('.jn-items .jn-item:last-child'); await p.waitForSelector('.jn-ta');
    await p.keyboard.type('Call the '); await p.keyboard.press('Control+b'); await p.keyboard.type('architect'); await p.keyboard.press('Control+b'); await p.keyboard.type(' today');
    ok(its && (await items())[0] === 'Call the **architect** today' + tag, 'Ctrl+B in a line: bold, as Markdown', await items());
    await p.keyboard.press('Control+ArrowLeft'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Control+i'); 
    ok((await items())[0] === 'Call the **architect** *today*' + tag, 'Ctrl+I in a word', await items());
    await p.keyboard.press('Control+i'); ok((await items())[0] === 'Call the **architect** today' + tag, 'again: off', await items());
    await p.keyboard.press('Control+u'); ok((await items())[0] === 'Call the **architect** <u>today</u>' + tag, 'Ctrl+U', await items());
    await p.keyboard.press('End'); await p.keyboard.press('Enter');
    await p.pasteHTML('<p><b>Site</b> walk</p><ul><li>Roof <i>ok</i><ul><li><a href="https://example.com/x">photo</a></li></ul></li></ul>');
    ok(J((await items()).slice(1)) === J(['**Site** walk' + tag, 'Roof *ok*' + tag, '  [photo](https://example.com/x)']), 'a formatted paste: lines, with bold, italics, links and indents', await items());
    await p.keyboard.press('Escape');
    ok(await p.evaluate(() => { const h = document.querySelector('.jn-items').innerHTML; return /<u>today<\/u>/.test(h) && /<b>Site<\/b>/.test(h); }), 'and shown so');
    ok(!p.errs.length, 'no errors', p.errs);

    log('An iPad, and the Pencil');
    const q = await mk(browser, { ...devices['iPad (gen 7) landscape'] });
    await q.newDoc('note', 'Pad'); await q.tap('.tb-ta');
    await q.keyboard.type('Walk with the engineer'); await q.waitForTimeout(700);
    const T = () => q.evaluate(() => ({ text: window.__notesmith.current.blocks[0].text, fmt: window.__notesmith.current.blocks[0].fmt, tag: document.activeElement.tagName, im: document.activeElement.getAttribute('inputmode') }));
    await q.evaluate(() => document.querySelector('.tb-ta').setSelectionRange(5, 9));
    await q.locator('[data-key="bold"]').dispatchEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'pen' });
    let t = await T(); ok(J(marks(t)) === J([['with', 'b']]) && t.tag === 'DIV' && t.im === 'none', 'B on the bar: what’s selected is bold, and the keyboard stays down', t);
    ok(await q.getAttribute('[data-key="bold"]', 'aria-pressed') === 'true', 'the B key shows it');
    await q.waitForTimeout(700);
    // Pencil writing: at the end of the box, as Scribble does, with the cursor after "with"
    const scribble = (s) => q.evaluate((x) => { const ta = document.querySelector('.tb-ta'); ta.setSelectionRange(ta.value.length, ta.value.length); document.execCommand('insertText', false, x); return ta.value; }, s);
    await q.evaluate(() => { const ta = document.querySelector('.tb-ta'); ta.setSelectionRange(9, 9); ta.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await scribble('Joe and');
    t = await T(); ok(t.text === 'Walk with Joe and the engineer', 'writing goes to the cursor in a box with formatting', t);
    await scribble('\n\nquickly'); t = await T(); ok(t.text === 'Walk with Joe and quickly the engineer', 'written lower down: at the cursor still, on the same line', t);
    ok(await q.evaluate(() => { const ta = document.querySelector('.tb-ta'); return ta.textContent === ta.value; }), 'the page shows what’s kept');
    ok(!q.errs.length, 'no errors', q.errs);
  },
  async editing(launch, ok, log) {
    const browser = await launch(), ctx = await browser.newContext({ viewport: { width: 1100, height: 800 }, serviceWorkers: 'block' });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(URL_).origin });
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => errs.push(e.stack.slice(0, 300)));
    await p.goto(URL_);
    const newDoc = async (type, title) => { await p.click('#new-note'); await p.click(`.menu [data-v="t:${type}"]`); await p.waitForSelector('.info-dlg'); await p.fill('#info-title', title); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.info-dlg', { state: 'detached' }); };
    const B = (i = 0) => p.evaluate((k) => JSON.parse(JSON.stringify(window.__notesmith.current.blocks.filter((x) => x.type === 'text')[k])), i);
    const set = (text, fmt) => p.evaluate(([t, f]) => { const R = document.querySelector('.tb-ta'); R.focus(); const go = async () => { const M = await import('/js/rich.js'); const x = M.enrich(document.querySelector('.tb-ta')); x.setContent(t, f, t.length); x.dispatchEvent(new Event('input', { bubbles: true })); }; return go(); }, [text, fmt]);
    await newDoc('note', 'Three'); await p.click('.tb-ta');
    log('The drawn cursor, at every place in long, wrapped, mixed text');
    const words = 'Install the galvanized steel lintels at the north elevation before the masons return on Monday, then confirm the anchor spacing with the engineer of record. '.repeat(3);
    await set(`${words}\n•${N}${words}\n${I4}–${N}short\n\nend`, [[10, 60, { b: 1 }], [70, 90, { z: 150 }], [120, 200, { i: 1, u: 1 }], [300, 340, { z: 60 }], [500, 640, { b: 1, h: '#ffff00' }], [650, 660, { v: 'sup' }]]);
    const off = await p.evaluate(async () => {
      const ta = document.activeElement, car = ta.parentElement.querySelector('.caret'), out = []; let n = 0;
      for (let i = 0; i <= ta.value.length; i += 3) {
        ta.setSelectionRange(i, i); document.dispatchEvent(new Event('selectionchange'));
        const g = getSelection().getRangeAt(0).cloneRange(); let r = g.getClientRects()[0]; if (!r) { const m = g.getBoundingClientRect(); if (!m.height) continue; r = m; }
        const c = car.getBoundingClientRect(), mid = r.top + r.height / 2; n++;
        if (Math.abs(c.left + 1 - r.left) > 3 || Math.abs((c.top + c.height / 2) - mid) > 12) { const lt = 28; if (!(Math.abs(Math.abs(c.top + c.height / 2 - mid) - lt) < 14)) out.push([i, ta.value.slice(i - 3, i + 3), Math.round(c.left - r.left), Math.round(c.top + c.height / 2 - mid)]); }
      }
      return { n, out };
    });
    ok(off.n > 250 && off.out.length === 0, `at ${off.n} places`, [off.out.length, off.out.slice(0, 6)]);
    const hb = await p.evaluate(() => { const ta = document.querySelector('.tb-ta'), sc = document.querySelector('#note-scroll'); return [ta.getBoundingClientRect().bottom, sc.getBoundingClientRect().bottom]; });
    ok(hb[0] >= hb[1], 'the box still covers the paper below its text', hb);
    await p.mouse.click(700, 690); ok(await p.evaluate(() => document.activeElement.classList.contains('rich') && document.activeElement.selectionStart === document.activeElement.value.length), 'a click on the empty paper: the cursor at the end');
    log('Selecting and deleting');
    await set('one two three\nfour five', [[4, 7, { b: 1 }], [14, 18, { i: 1 }]]);
    await p.evaluate(() => document.activeElement.setSelectionRange(5, 5));
    const box = await p.evaluate(() => { const s = [...document.querySelectorAll('.tb-ta span')].find((x) => x.textContent === 'two').getBoundingClientRect(); return [s.left + s.width / 2, s.top + s.height / 2]; });
    await p.mouse.dblclick(...box); await p.keyboard.press('Control+i');
    ok(J(marks(await B())) === J([['two', 'b i'], ['four', 'i']]), 'double-click a word, Ctrl+I', marks(await B()));
    await p.evaluate(() => document.activeElement.setSelectionRange(14, 14)); await p.keyboard.press('Backspace');
    let b = await B(); ok(b.text === 'one two threefour five' && J(marks(b)) === J([['two', 'b i'], ['four', 'i']]), 'Backspace joins two lines', [b.text, marks(b)]);
    await p.evaluate(() => document.activeElement.setSelectionRange(5, 15)); await p.keyboard.press('Delete');
    b = await B(); ok(b.text === 'one tur five' && J(marks(b)) === J([['t', 'b i'], ['ur', 'i']]), 'delete across formatting', [b.text, marks(b)]);
    await p.keyboard.type('X'); b = await B(); ok(b.text === 'one tXur five' && marks(b)[0][0] === 'tX', 'what’s typed next looks like the letter before it', [b.text, marks(b)]);
    await p.keyboard.press('Control+a'); await p.keyboard.type('new'); b = await B(); ok(b.text === 'new' && !b.fmt, 'type over all of it', [b.text, marks(b)]);
    await p.keyboard.press('Control+Backspace'); b = await B(); ok(b.text === '' , 'Ctrl+Backspace', b);
    await p.keyboard.press('Shift+Enter'); await p.keyboard.type('after'); b = await B(); ok(b.text === '\nafter', 'Shift+Enter from empty', b.text);
    log('Typed with an input method (as dictation and some keyboards do)');
    await set('go bold now', [[3, 7, { b: 1 }]]); await p.evaluate(() => document.activeElement.setSelectionRange(7, 7));
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Input.imeSetComposition', { text: 'er', selectionStart: 2, selectionEnd: 2 }); await cdp.send('Input.imeSetComposition', { text: 'erx', selectionStart: 3, selectionEnd: 3 });
    await cdp.send('Input.insertText', { text: 'er' }); await p.waitForTimeout(50);
    b = await B(); ok(b.text === 'go bolder now' && J(marks(b)) === J([['bolder', 'b']]), 'composed text lands in place, in the style there', [b.text, marks(b)]);
    await p.evaluate(() => document.activeElement.setSelectionRange(9, 9)); await p.keyboard.press('Control+b');
    await cdp.send('Input.imeSetComposition', { text: ' ab', selectionStart: 3, selectionEnd: 3 }); await cdp.send('Input.insertText', { text: ' abc' }); await p.waitForTimeout(50);
    b = await B(); ok(b.text === 'go bolder abc now' && J(marks(b)) === J([['bolder', 'b']]), 'Ctrl+B off, then composed: not bold', [b.text, marks(b)]);
    log('More keys');
    await p.keyboard.press('Control+a'); await p.keyboard.press('Control+Space');
    const key = async (k, want) => { await p.evaluate(() => document.activeElement.setSelectionRange(3, 9)); await p.keyboard.press(k); const m = J(marks(await B())); ok(m === J(want), k, m); };
    await key('Control+Shift+X', [['bolder', 's']]); await key('Control+Shift+X', []);
    await key('Control+Alt+h', [['bolder', 'h:#ffff00']]); await key('Control+Alt+h', []);
    await key('Control+]', [['bolder', 'z:115']]); await key('Control+Shift+>', [['bolder', 'z:130']]); await key('Control+[', [['bolder', 'z:115']]); await key('Control+Shift+<', []);
    await key('Control+u', [['bolder', 'u']]); await p.keyboard.press('Control+Alt+c');
    await p.evaluate(() => document.activeElement.setSelectionRange(14, 17)); await p.keyboard.press('Control+Alt+v');
    ok(J(marks(await B())) === J([['bolder', 'u'], ['now', 'u']]), 'Ctrl+Alt+C, Ctrl+Alt+V: the formatting alone', marks(await B()));
    await p.keyboard.press('Control+Shift+L'); b = await B(); ok(b.text === `•${N}go bolder abc now` && J(marks(b)) === J([['bolder', 'u'], ['now', 'u']]), 'Ctrl+Shift+L: a bullet, formatting kept', [b.text, marks(b)]);
    for (let i = 0; i < 40; i++) await p.keyboard.press('Control+z');
    for (let i = 0; i < 40; i++) await p.keyboard.press('Control+y');
    b = await B(); ok(b.text === `•${N}go bolder abc now` && J(marks(b)) === J([['bolder', 'u'], ['now', 'u']]), '40 undos and 40 redos: back to the same', [b.text, marks(b)]);
    log('A plain box');
    await newDoc('note', 'Plain'); await p.click('.tb-ta'); await p.keyboard.type('one'); await p.evaluate(() => navigator.clipboard.writeText('pasted words')); await p.keyboard.press('Control+v');
    b = await B(); ok(b.text === 'onepasted words' && await p.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', 'plain words pasted: still a plain box', b.text);
    await p.keyboard.press('Control+z'); ok((await B()).text === 'one' || (await B()).text === '', 'undone', (await B()).text);
    log('A drag, a long note, a kept agenda');
    await set('alpha beta gamma', [[6, 10, { b: 1 }]]);
    await p.evaluate(() => document.activeElement.setSelectionRange(6, 11));
    const pos = await p.evaluate(() => { const s = document.querySelector('.tb-ta span').getBoundingClientRect(), f = document.querySelector('.tb-ta').firstChild, r = document.createRange(); r.setStart(f, 0); r.setEnd(f, 0); const z = r.getBoundingClientRect(); return [s.left + 8, s.top + 8, z.left + 1, z.top + 8]; });
    await p.mouse.move(pos[0], pos[1]); await p.mouse.down(); await p.mouse.move(pos[0] - 20, pos[1], { steps: 4 }); await p.mouse.move(pos[2], pos[3], { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
    b = await B(); ok(b.text === 'beta alpha gamma' && marks(b)[0] && marks(b)[0][0] === 'beta', 'words dragged with the mouse keep their formatting', [b.text, marks(b)]);
    const long = Array.from({ length: 400 }, (_, i) => `•${N}Item ${i} about the work on level ${i % 9} and who has it`).join('\n');
    await set(long, Array.from({ length: 300 }, (_, i) => [i * 50 + 5, i * 50 + 12, { b: 1 }]));
    const ms = await p.evaluate(() => { const ta = document.activeElement, t0 = performance.now(); for (let i = 0; i < 20; i++) document.execCommand('insertText', false, 'a'); return (performance.now() - t0) / 20; });
    ok(ms < 60, `typing in a ${long.length}-letter section: ${ms.toFixed(1)} ms a letter`, ms);
    await newDoc('agenda', 'Ag'); await p.click('.blk-text.has-head .tb-ta'); await p.keyboard.type('bring '); await p.keyboard.press('Control+b'); await p.keyboard.type('samples');
    await p.click('#to-minutes').catch(async () => { await p.click('#note-menu'); await p.click('.menu [data-v="to-minutes"]'); });
    await p.waitForTimeout(400); await p.click('#note-menu'); await p.click('.menu [data-v^="open:"]'); await p.waitForTimeout(400);
    const fr = await p.evaluate(() => { const x = document.querySelector('.tb-ta.rich'); return { frozen: document.body.classList.contains('frozen'), ro: x && x.readOnly, ce: x && x.isContentEditable, t: x && x.value }; });
    ok(fr.frozen && fr.ro && !fr.ce && /samples/.test(fr.t), 'the agenda kept as it was: formatted, and it can’t be changed', fr);
    await p.locator('.tb-ta.rich span').first().dblclick(); await p.keyboard.press('Control+c'); await p.waitForTimeout(100);
    const c2 = await p.evaluate(async () => (await (await navigator.clipboard.read())[0].getType('text/html')).text()); ok(/<b>samples<\/b>/.test(c2), 'but copied from, with its formatting', c2);
    await p.keyboard.press('Control+b'); await p.keyboard.type('zzz'); ok(!/zzz/.test(J(await p.evaluate(() => window.__notesmith.current.blocks))), 'typing does nothing there');
    const was = J(await p.evaluate(() => window.__notesmith.current.blocks)); await p.evaluate(() => { const t = document.querySelectorAll('#blocks textarea.tb-ta')[0]; t.focus(); }); for (const k of ['Enter', 'Tab', 'Backspace', 'x', 'Control+b', 'Control+Shift+L', 'Control+x']) await p.keyboard.press(k);
    ok(J(await p.evaluate(() => window.__notesmith.current.blocks)) === was, 'nor Enter, Tab, Backspace, Ctrl+B…');
    ok(!errs.length, 'no errors', errs);
  },
  async more(launch, ok, log) {
    const br = await launch(), ctx = await br.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => errs.push(e.stack.slice(0, 300)));
    await p.goto(URL_);
    const read = (h) => p.evaluate(async (html) => { const F = await import('/js/format.js'); const r = F.readHTML(html); return r && { ...F.buildText(r.lines), rich: r.rich }; }, h);
    // Word on Windows as Chrome gives it: conditions in comments, tabs of nbsp, theme colors, smart tags, a table
    let r = await read(`<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style><!-- /* Font Definitions */ @font-face {font-family:Aptos;} p.MsoNormal{margin:0in;margin-bottom:8.0pt;line-height:115%;font-size:12.0pt;font-family:"Aptos",sans-serif;} h1{margin-top:18.0pt;margin-bottom:4.0pt;font-size:20.0pt;color:#0F4761;font-weight:normal;} p.MsoListParagraph{margin-left:.5in;margin-bottom:8.0pt;font-size:12.0pt;} span.Strong{font-weight:bold} --></style></head><body lang=EN-US><!--StartFragment--><h1>Pre-Con<o:p></o:p></h1><p class=MsoListParagraph style='text-indent:-.25in;mso-list:l0 level1 lfo1'><!--[if !supportLists]--><span style='mso-list:Ignore'>1.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span><!--[endif]--><b style='mso-bidi-font-weight:normal'>Dust</b> control<o:p></o:p></p><p class=MsoListParagraph style='margin-left:1.0in;text-indent:-.25in;mso-list:l0 level2 lfo1'><!--[if !supportLists]--><span style='mso-list:Ignore'>a.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span><!--[endif]--><i>Daily</i><o:p></o:p></p><p class=MsoListParagraph style='text-indent:-.25in;mso-list:l0 level1 lfo1'><!--[if !supportLists]--><span style='mso-list:Ignore'>2.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span></span><!--[endif]-->Fences<o:p></o:p></p><table class=MsoTableGrid border=1 style='border-collapse:collapse'><tr><td style='padding:0in 5.4pt'><p class=MsoNormal style='margin-bottom:0in'><b>Who</b></p></td><td><p class=MsoNormal><b>When</b></p></td></tr><tr><td><p class=MsoNormal>Joe</p></td><td><p class=MsoNormal>Friday</p></td></tr></table><!--EndFragment--></body></html>`);
    ok(r.text === `Pre-Con\n1.${N}Dust control\n${I4}a.${N}Daily\n2.${N}Fences\nWho\tWhen\nJoe\tFriday`, 'Word 365: heading, 1. a. 2., a table as rows', r.text);
    ok(J(r.fmt.map(([s, e, k]) => [r.text.slice(s, e), k])) === J([['Pre-Con', { c: '#0f4761', z: 165 }], ['Dust', { b: 1 }], ['Daily', { i: 1 }], ['Who', { b: 1 }], ['When', { b: 1 }]]), 'its styles', r.fmt);
    r = await read('<p class="MsoListParagraph" style="margin: 0in 0in 0in 0.5in; text-indent: -0.25in;"><span style="font-family: Symbol;">·<span style="font: 7pt &quot;Times New Roman&quot;;">&nbsp; &nbsp; &nbsp;&nbsp;</span></span>Hard <b>hats</b></p><p class="MsoListParagraph" style="margin: 0in 0in 0in 1in; text-indent: -0.25in;"><span style="font-family: &quot;Courier New&quot;;">o<span style="font: 7pt &quot;Times New Roman&quot;;">&nbsp; &nbsp;</span></span>Vests</p>');
    ok(r.text === `•${N}Hard hats\n${I4}–${N}Vests`, 'Word with its list codes stripped (as an iPad may): bullets all the same', [r.text, r.fmt]);
    ok(await p.evaluate(() => !document.querySelector('iframe[aria-hidden]')), 'the hidden frame is gone after');
    // the minutes, formatted
    await p.evaluate(() => { localStorage.clear(); });
    await p.click('#new-note'); await p.click('.menu [data-v="t:meeting"]'); await p.waitForSelector('.info-dlg'); await p.fill('#info-title', 'OAC Meeting'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.info-dlg', { state: 'detached' });
    const html = await p.evaluate(async (H) => { const F = await import('/js/format.js'); const n = window.__notesmith.current; const a = F.buildText(F.readHTML(H).lines); n.blocks = [{ id: 'b1', type: 'text', text: a.text, head: 'Schedule', fmt: a.fmt, fmtOf: a.text }]; n.meeting = { series: 'OAC', number: 1, attendees: [], dropped: [], actions: [{ id: 'a1', text: 'Shop drawings', owner: 'ACME', status: 'open', seq: 1, created: '2026-12-30', due: 'ASAP', note: a.text, noteFmt: a.fmt, noteFmtOf: a.text, nextAct: 'Send', nextDue: '', nextOwner: '', files: [] }] }; await window.__notesmith.flush(); let out = null; const c = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => { out = t; }); return c.call(URL, b); }; window.showSaveFilePicker = undefined; document.querySelector('#note-menu').click(); await new Promise((r) => setTimeout(r, 200)); document.querySelector('.menu [data-v="html"]').click(); for (let i = 0; i < 40 && !out; i++) await new Promise((r) => setTimeout(r, 50)); return out; }, `<p>Steel is <b>two weeks late</b>, the mill says <i>January 14</i></p><ul><li><u>Lintels</u> first, <span style="color:#c00000">critical</span></li><ul><li><span style="background:yellow">North elevation</span> before <s>South</s></li></ul><li>See <a href="https://example.com">the schedule</a></li></ul>`);
    ok(html && /<b>two weeks late<\/b>/.test(html), 'exported');
    ok(!errs.length, 'no errors', errs);
    // a phone
    const ic = await br.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' }), q = await ic.newPage(); q.setDefaultTimeout(8000); const e2 = []; q.on('pageerror', (e) => e2.push(e.stack.slice(0, 300)));
    await q.goto(URL_); await q.click('#new-note'); await q.click('.menu [data-v="t:note"]'); await q.waitForSelector('.info-dlg'); await q.fill('#info-title', 'Phone'); await q.click('.dlg button[value="ok"]'); await q.waitForSelector('.info-dlg', { state: 'detached' });
    await q.tap('.tb-ta'); await q.keyboard.type('From the '); await q.locator('[data-key="bold"]').scrollIntoViewIfNeeded(); await q.tap('[data-key="bold"]'); await q.keyboard.type('field'); await q.tap('[data-key="bold"]'); await q.keyboard.type(' today');
    const b = await q.evaluate(() => window.__notesmith.current.blocks[0]); ok(b.text === 'From the field today' && J(b.fmt) === J([[9, 14, { b: 1 }]]) && !e2.length, 'iPhone: B on the bar while typing', [b, e2]);
  },
  // the minutes: what's new at this meeting apart from what earlier ones said, and each with its bullets
  async minutes(launch, ok) {
    const L = (l, m, t) => N.repeat(4 * l) + m + N + t;
    const c = await (await launch()).newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await c.addInitScript(() => { delete window.showSaveFilePicker; });
    const p = await c.newPage(); p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL_); await p.click('#new-note'); await p.click('.menu [data-v="t:meeting"]'); await p.waitForSelector('.info-dlg'); await p.fill('#info-title', 'Check-In #4'); await p.click('.dlg button[value="ok"]'); await p.waitForSelector('.info-dlg', { state: 'detached' });
    const old = [L(0, '•', 'DOB Filings'), L(2, '›', 'GC filing approved'), L(3, '•', 'PL submitted 12/9'), '', L(0, '•', 'Tracking'), L(2, '›', 'One tracker <proposed>')].join('\n');
    await p.evaluate(([old, now]) => {
      const cur = window.__notesmith.current, A = (o) => ({ owner: 'Joe', status: 'open', done: false, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], due: '', ...o });
      const mk = (no, day, actions) => ({ ...JSON.parse(JSON.stringify(cur)), id: 'm' + no, title: 'Check-In #' + no, created: day + 'T17:00:00.000Z', blocks: [{ id: 'b' + no, type: 'text', text: '' }], meeting: { series: 'Check-In', number: no, when: day + 'T17:00:00.000Z', attendees: [], dropped: [], actions } });
      const a = { id: 'a1', text: 'Follow up on the filings', created: '2026-12-02', seq: 1 }, w = { id: 'a2', text: 'Cut sheets', created: '2026-12-16', seq: 1 }, on = (x, o = {}) => A({ ...x, carried: true, from: 1, ...o });
      window.__notesmith.notes.push(mk(1, '2026-12-02', [A({ ...a, note: '•\u00a0First words' })]), mk(2, '2026-12-09', [on(a, { note: '•\u00a0Second words', noteFmt: [[2, 8, { b: 1 }]], noteFmtOf: '•\u00a0Second words' })]),
        mk(3, '2026-12-16', [on(a, { note: old, status: 'hold' }), A(w)]), mk(4, '2026-12-23', [on(a, { note: now }), on(w), A({ id: 'a3', text: 'Brand new', created: '2026-12-23', seq: 1, note: '•\u00a0Just raised' })]));
      location.hash = '#/n/m4';
    }, [old, L(0, '•', 'Tracker updated')]);
    await p.waitForFunction(() => window.__notesmith.current && window.__notesmith.current.id === 'm4');
    const [dl] = await Promise.all([p.waitForEvent('download'), (async () => { await p.click('#note-menu'); await p.click('.menu [data-v="html"]'); })()]);
    const v = await c.newPage(); await v.setContent(fs.readFileSync(await dl.path(), 'utf8'));
    const m = await v.evaluate(() => [...document.querySelectorAll('.ai tbody.item')].map((b) => ({ now: b.querySelector('.nt').innerText.replace(/\s+/g, ' ').trim(), raised: (b.querySelector('.rz') || {}).textContent || '',
      past: [...b.querySelectorAll('.pe')].map((e) => ({ when: e.querySelector('.pw').innerText.replace(/\s+/g, ' '), lines: [...e.querySelectorAll('.li')].map((l) => l.style.getPropertyValue('--l') + l.innerText.replace(/\s+/g, ' ')), html: e.innerHTML })), before: [...b.querySelectorAll('.pb > .pf')].map((x) => x.textContent).join('') })));
    ok(m[0].now === 'This meeting #4 · 12/23/26 • Tracker updated' && m[0].raised === 'Raised at #1 (Dec 2)', 'the minutes: this meeting’s notes beside the item, by themselves', m[0]);
    ok(J(m[0].past.map((e) => e.when)) === J(['#3 · 12/16/26 On hold', '#2 · 12/9/26']), 'and under it the last two meetings, the latest first', m[0].past);
    ok(J(m[0].past[0].lines) === J(['0• DOB Filings', '1– GC filing approved', '2› PL submitted 12/9', '0• Tracking', '1– One tracker <proposed>']), 'a line for each bullet, one step in at a time', m[0].past[0].lines);
    ok(m[0].past[1].html.includes('<b>Second</b> words') && m[0].before === 'Earlier notes: see the minutes of #1 · 12/2/26', 'with their formatting, and the older ones named', m[0]);
    ok(m[1].now === 'No update at this meeting' && !m[1].past.length && m[2].now === '• Just raised' && !m[2].raised && !m[2].past.length, 'an item with nothing new says so; a new one has only its notes', m);
    await p.bringToFront(); await p.click('#note-menu'); await p.click('.menu [data-v="copy"]'); await p.waitForFunction(() => /^Copied/.test(document.querySelector('#toast').textContent));
    const [text, html] = await p.evaluate(async () => { const it = (await navigator.clipboard.read())[0]; return [await (await it.getType('text/plain')).text(), await (await it.getType('text/html')).text()]; });
    ok(/This meeting:\n +• Tracker updated\n +Raised at #1 \(Dec 2\)\n +Previous meeting #3 · 12\/16\/26 \(on hold\):\n +• DOB Filings\n/.test(text.replace(/\u00a0/g, ' ')) && text.includes('Earlier notes: see the minutes of #1'), 'the copy as text, the same way', text);
    await v.setContent(html); const rows = await v.evaluate(() => [...document.querySelectorAll('table')].map((t) => [...t.rows].map((r) => r.innerText.replace(/\s+/g, ' ').trim())));
    ok(/THIS MEETING #4 · 12\/23\/26 • Tracker updated$/.test(rows[0][1]) && /^PREVIOUS MEETINGS #3 · 12\/16\/26 \(on hold\) • DOB Filings – GC filing approved › PL/.test(rows[0][2]) && rows[1].length === 2, 'and in an email or Word', rows);
    ok(!errs.length, 'no errors', errs);
  },
};

// each part in a browser of its own (and a clipboard of its own), side by side
(async () => {
  const runs = await Promise.all(Object.entries(parts).map(async ([name, fn]) => {
    const lines = [], browser = await chromium.launch();
    let failed = 0;
    const ok = (c, m, x) => { lines.push((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x))); if (!c) failed++; };
    try { await fn(async () => browser, ok, (m) => lines.push(m)); } catch (e) { failed++; lines.push(`  ✗ ${name} stopped: ${e.stack}`); }
    await browser.close();
    return { lines, failed };
  }));
  for (const r of runs) console.log(r.lines.join('\n'));
  const failed = runs.reduce((k, r) => k + r.failed, 0);
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
