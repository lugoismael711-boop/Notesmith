// A day as one project sees it: whatever is changed there, everyone else's lines stay as they were.
// Run: node tests/dayview.test.js [how many days]
// Made-up days, and changes like those on the page, one after another.
(async () => {
  const src = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'dayview-')), fs = require('fs'), path = require('path');
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'js')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(__dirname, '..', 'js', f), path.join(src, f));
  fs.writeFileSync(path.join(src, 'package.json'), '{"type":"module"}');
  // (js/journal.js asks a few things of the browser when it loads)
  for (const [k, v] of Object.entries({ localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), document: { querySelector: () => null, querySelectorAll: () => [], createElement: () => ({}), addEventListener() {}, documentElement: { classList: { add() {}, toggle() {}, contains: () => false } } }, window: globalThis, location: { protocol: 'http:' } })) if (!(k in globalThis)) globalThis[k] = v;
  const { take, putBack, filedIds, blank } = await import(path.join(src, 'dayview.js'));
  let failed = 0, seed = 7;
  const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 1200))); if (!c) failed++; };
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, r = (n) => Math.floor(rnd() * n), copy = (x) => JSON.parse(JSON.stringify(x));
  const V = 'Maple St', J = JSON.stringify, say = (l) => l.map((x) => '-'.repeat(x.indent) + x.text);
  const L = (...l) => l.map((t, i) => { const m = /^(-*)(.*)$/s.exec(t); return { id: 'l' + i, text: m[2], indent: m[1].length }; });
  const go = (d, fn) => { const v = take(d, V), known = new Set(v.map((x) => x.id)); fn(v); for (const x of v) known.add(x.id); return say(putBack(copy(d), V, v, known)); };

  console.log('One project’s lines of a day');
  const d = L('Call the super [[Maple St]]', '-He’s out Friday', 'Dentist at 3', '-Bring the form', 'TODO Price the flue [[Maple St]]', 'Crane [[Pier 9]]');
  ok(J(say(take(d, V))) === J(['Call the super', '-He’s out Friday', 'TODO Price the flue']), 'its lines, with those under them, without its name', say(take(d, V)));
  ok(J(go(d, () => {})) === J(say(d)), 'put back as they were');
  ok(J(go(d, (v) => { v[0].text = 'Call the new super'; })) === J(['Call the new super [[Maple St]]', ...say(d).slice(1)]), 'a changed line stays filed');
  ok(J(go(d, (v) => v.splice(2, 0, { id: 'n', text: 'Order pipe', indent: 0 }))) === J(['Call the super [[Maple St]]', '-He’s out Friday', 'Order pipe [[Maple St]]', ...say(d).slice(2)]), 'a new one is filed too, after the one it follows');
  ok(J(go(d, (v) => { v[1].indent = 0; })) === J(['Call the super [[Maple St]]', 'He’s out Friday [[Maple St]]', ...say(d).slice(2)]), 'one moved out from under another is filed by itself');
  ok(J(go(d, (v) => v.splice(0, 3))) === J(['Dentist at 3', '-Bring the form', 'Crane [[Pier 9]]']), 'deleting them all leaves everyone else’s');
  ok(J(go(d, (v) => { v[2].text = ''; })) === J(['Call the super [[Maple St]]', '-He’s out Friday', 'Dentist at 3', '-Bring the form', 'Crane [[Pier 9]]']), 'an empty line isn’t kept');
  ok(J(go(L(''), (v) => v.push({ id: 'n', text: 'First', indent: 0 }))) === J(['First [[Maple St]]']), 'the first line of an empty day');
  ok(J(say(take(L('[[Maple St]]', '-Under it', '[[Maple St]]', '[[Maple St]]Door', '[[Maple St]] door'), V))) === J(['[[Maple St]]', '-Under it', '', 'Door', '[[Maple St]] door']), 'only its name and nothing under it: an empty line; words right up against the name are shown without it', say(take(L('[[Maple St]]', '-Under it', '[[Maple St]]', '[[Maple St]]Door', '[[Maple St]] door'), V)));

  const N = +process.argv[2] || 15000, W = ['flue', 'TODO call', 'DONE pay', '# Head', 'see [[Boilers]]', 'at [[Maple St]] today', '[[Maple St]]', 'x [[Pier 9]]', '#tag', '', 'TODO ', 'two  '];
  let uid = 0, same = null, others = null, ours = null;
  const day = () => { let ind = 0; return Array.from({ length: 1 + r(9) }, (_, i) => { ind = i ? r(Math.min(ind + 1, 3) + 1) : 0; const w = W[r(W.length)]; return { id: 'i' + ++uid, text: w + (w && r(3) === 0 ? ' [[Maple St]]' : ''), indent: ind }; }); };
  const only = (t) => t.trim() === `[[${V}]]`, said = (l) => l.filter((x, i) => { if (blank(x.text)) return false; if (!only(x.text)) return true; for (let k = i + 1; k < l.length && l[k].indent > x.indent; k++) if (!blank(l[k].text)) return true; return false; });          // (a line with only the project's name, and nothing under it, is an empty one)
  const end = (v, i) => { let k = i + 1; while (k < v.length && v[k].indent > v[i].indent) k++; return k; };
  for (let t = 0; t < N; t++) {
    const d0 = day(), ids = filedIds(d0, V), v = take(d0, V), known = new Set(v.map((x) => x.id)), back = putBack(copy(d0), V, v, known);
    if (!v.some((x) => blank(x.text)) && J(back) !== J(d0)) same = same || [say(d0), say(back)];
    let cur = copy(d0);
    for (let s = 0; s < 4; s++) {
      const op = r(6), i = r(v.length || 1);
      if (!v.length || op === 0) v.splice(Math.min(i + 1, v.length), 0, { id: 'n' + ++uid, text: ['new', '', 'TODO new'][r(3)], indent: v[i] ? v[i].indent : 0 });
      else if (op === 1) v[i].text = ['changed', '', 'TODO x ', 'with [[Maple St]] in'][r(4)];
      else if (op === 2 && i) v[i].indent = Math.min(v[i].indent + 1, v[i - 1].indent + 1);
      else if (op === 3 && v[i].indent) for (let q = i, k = end(v, i); q < k; q++) v[q].indent--;
      else if (op === 4) v.splice(i, end(v, i) - i);
      else if (op === 5 && i && !v[i].indent) v.unshift(...v.splice(i, end(v, i) - i));
      for (let q = 0; q < v.length; q++) v[q].indent = Math.min(v[q].indent, q ? v[q - 1].indent + 1 : 0);
      const was = filedIds(cur, V), before = (cur.every((x) => blank(x.text)) ? [] : cur).filter((x) => !was.has(x.id) && !known.has(x.id)).map((x) => [x.id, x.text, x.indent]), theirs = new Set(before.map((x) => x[0]));
      for (const x of v) known.add(x.id);
      cur = putBack(cur, V, v, known);
      const now = filedIds(cur, V), after = cur.filter((x) => theirs.has(x.id)).map((x) => [x.id, x.text, x.indent]);
      if (J(before) !== J(after) || before.some((x) => now.has(x[0])) || new Set(cur.map((x) => x.id)).size !== cur.length) others = others || [say(d0), say(v), say(cur)];
      if (J(said(take(cur, V)).map((x) => [x.id, x.text])) !== J(said(v).map((x) => [x.id, x.text]))) ours = ours || [say(d0), say(v), say(cur), say(take(cur, V))];
    }
  }
  console.log(`${N} made-up days, four changes each`);
  ok(!same, 'untouched, a day is put back exactly as it was', same);
  ok(!others, 'everyone else’s lines: the same words, order and indent, and not under this project’s', others);
  ok(!ours, 'and this project’s are all there, in order', ours);
  fs.rmSync(src, { recursive: true });
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
