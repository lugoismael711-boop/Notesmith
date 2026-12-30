// Putting two devices' versions of a document together (js/merge.js): random edits on both sides, thousands of times.
// Run: node tests/merge.test.js  (with the app served on URL)
const { chromium } = require('playwright');
const URL_ = process.env.URL || 'http://localhost:8765/', J = JSON.stringify;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + J(x).slice(0, 1500))); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage(); await p.goto(URL_);
  const r = await p.evaluate(async (N) => {
    const M = await import('./js/merge.js'), F = await import('./js/format.js'), bad = {};
    let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, pick = (l) => l[Math.floor(rnd() * l.length)], word = () => 'w' + Math.floor(rnd() * 1e9).toString(36);
    const cl = (x) => JSON.parse(JSON.stringify(x)), fail = (k, x) => { (bad[k] = bad[k] || []).length < 2 && bad[k].push(x); };
    const text = (n) => Array.from({ length: n }, () => word() + ' ' + word()).join('\n'), bold = (o, k = 'text') => { const t = o[k]; if (t.length > 4) { const ks = new Array(t.length).fill(''); const s = Math.floor(rnd() * (t.length - 3)); for (let i = s; i < s + 3; i++) if (t[i] !== '\n') ks[i] = F.keyOf({ b: 1 }); F.setFmt(o, F.gather(t, ks), k); } };
    const make = () => ({ id: 'd', type: 'meeting', title: word(), folder: '', blocks: Array.from({ length: 4 }, (_, i) => { const x = { id: 'b' + i, type: 'text', head: 'H' + i, text: text(1 + Math.floor(rnd() * 5)) }; if (rnd() < 0.5) bold(x); return x; }).concat({ id: 'ink', type: 'ink', lineHeight: 64, strokes: [[[1, 2, 3, 1]], [[4, 5, 6, 1]]] }),
      meeting: { series: 'S', attendees: [{ name: 'Kim' }, { name: 'Lee' }], dropped: ['q'], actions: Array.from({ length: 5 }, (_, i) => ({ id: 'a' + i, seq: i + 1, text: word(), owner: 'Kim', status: 'open', done: false, note: text(2), files: [] })) } });
    /** One side's edits; what it added (words that must still be there) and what it took off. */
    const edit = (d, who) => {
      const added = [], gone = [], k = 1 + Math.floor(rnd() * 5);
      for (let i = 0; i < k; i++) {
        const z = rnd(), x = pick(d.blocks.filter((q) => q.type === 'text')), a = pick(d.meeting.actions);
        if (z < 0.3 && x) { const l = x.text.split('\n'), w = who + word(); l.splice(Math.floor(rnd() * (l.length + 1)), 0, w); x.text = l.join('\n'); F.setFmt(x, F.getFmt(x)); added.push(w); }
        else if (z < 0.45 && x) { const l = x.text.split('\n'), w = who + word(); l[Math.floor(rnd() * l.length)] += ' ' + w; x.text = l.join('\n'); F.setFmt(x, F.getFmt(x)); added.push(w); }
        else if (z < 0.6 && a) { const w = who + word(); a.note += '\n' + w; added.push(w); }
        else if (z < 0.7) { const id = who + word(); d.meeting.actions.splice(Math.floor(rnd() * 5), 0, { id, seq: 9, text: id, owner: '', status: 'open', done: false, note: '', files: [] }); added.push(id); }
        else if (z < 0.78 && d.meeting.actions.length > 2 && a && !/^[mt]/.test(a.id)) { d.meeting.actions = d.meeting.actions.filter((q) => q !== a); gone.push(a.id); }
        else if (z < 0.86) { const w = who + word(); d.blocks.push({ id: w, type: 'text', head: w, text: w }); added.push(w); }
        else if (z < 0.92) d.blocks.find((q) => q.type === 'ink').strokes.push([[who === 'm' ? 1000 + i : 2000 + i, Math.floor(rnd() * 1e6), 0, 1]]);
        else if (a) a.owner = who + word();
      }
      const w = JSON.stringify(d);                   // (an edit after may have changed or removed it again)
      return { added: added.filter((q) => w.includes(q)), gone };
    };
    for (let n = 0; n < N; n++) {
      const base = make(), m = cl(base), t = cl(base), em = edit(m, 'm'), et = edit(t, 't'), newer = rnd() < 0.5;
      const { result: r } = M.mergeDocs(base, cl(m), cl(t), newer), all = JSON.stringify(r);
      if (!M.same(M.mergeDocs(base, m, base, newer).result, m) || !M.same(M.mergeDocs(base, base, t, newer).result, t)) fail('one side', { m, t });
      if (!M.same(M.mergeDocs(base, t, m, !newer).result, r)) fail('either way', { base, m, t, r, o: M.mergeDocs(base, t, m, !newer).result });
      for (const w of [...em.added, ...et.added]) if (!all.includes(w)) { const id = [...em.gone, ...et.gone]; fail('lost', { w, id, base, m, t, r }); }
      for (const [e, o] of [[em, t], [et, m]]) for (const id of e.gone) if (r.meeting.actions.some((a) => a.id === id) && M.same(base.meeting.actions.find((a) => a.id === id), o.meeting.actions.find((a) => a.id === id))) fail('came back', id);
      if (new Set(r.blocks.map((x) => x.id)).size !== r.blocks.length || new Set(r.meeting.actions.map((x) => x.id)).size !== r.meeting.actions.length) fail('twice', r);
      const strokes = new Set([...m.blocks, ...t.blocks].filter((x) => x.type === 'ink').flatMap((x) => x.strokes.map((s) => JSON.stringify(s))));
      if (r.blocks.find((x) => x.type === 'ink').strokes.length !== strokes.size) fail('strokes', r);
      for (const x of r.blocks) if (x.fmt && (x.fmtOf !== x.text || F.spread(x.text, x.fmt).length !== x.text.length)) fail('formatting', x);
      const again = M.mergeDocs(r, cl(r), cl(r), true); if (!M.same(again.result, r) || again.lost) fail('settled', r);
    }
    // bold on one side, new words on the other
    const base = { id: 'd', blocks: [{ id: 'b', type: 'text', text: 'Pour Friday\nSteel Monday' }] }, m = cl(base), t = cl(base);
    F.setFmt(m.blocks[0], F.gather(m.blocks[0].text, [...m.blocks[0].text].map((c, i) => (i < 4 ? F.keyOf({ b: 1 }) : ''))));
    t.blocks[0].text += '\nGlass Tuesday'; const x = M.mergeDocs(base, m, t, false).result.blocks[0];
    const big = make(); big.blocks[0].text = text(1500); const bm = cl(big), bt = cl(big); bm.blocks[0].text = 'x\n' + bm.blocks[0].text.replace(/ w/g, ' v'); bt.blocks[0].text += '\ny'; const t0 = performance.now(); M.mergeDocs(big, bm, bt, true);
    return { bad, bold: [x.text, F.spread(x.text, x.fmt).filter(Boolean).length], ms: performance.now() - t0 };
  }, 4000);
  for (const [k, m] of [['one side', 'changed on one side only: that side’s version'], ['either way', 'the same result whichever device puts it together'], ['lost', 'nothing written on either side is lost'], ['came back', 'an action item taken off stays off'], ['twice', 'nothing is there twice'], ['strokes', 'every stroke of handwriting'], ['formatting', 'formatting stays on its words'], ['settled', 'and then it’s settled']]) ok(!r.bad[k], m, r.bad[k]);
  ok(r.bold[0] === 'Pour Friday\nSteel Monday\nGlass Tuesday' && r.bold[1] === 4, 'made bold on one, added to on the other: both', r.bold);
  ok(r.ms < 1500, `1,500 lines rewritten on both: ${Math.round(r.ms)} ms`);
  await b.close(); console.log(failed ? `\n${failed} failed` : '\nAll passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('  ✗ stopped: ' + e.stack); process.exit(1); });
