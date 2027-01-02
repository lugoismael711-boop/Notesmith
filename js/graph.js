// The map of your pages: each page a dot, with a line to every page it's linked to or named together with. This file lays it out and
// draws it, on a canvas you can drag, pinch and tap; js/app.js gathers the pages, and what's between them.

/** Names said together: [[id, names]] and lines of text → Map('a b' → how many lines have both), ids in order. */
export function together(pages, lines) {
  const of = new Map(), out = new Map();
  for (const [id, names] of pages) for (const n of names) { const k = n.toLowerCase().replace(/\s+/g, ' ').trim(); if (k.length > 2 && !of.has(k)) of.set(k, id); }
  if (of.size < 2) return out;
  const words = [...of.keys()].sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')), re = new RegExp(`(^|[^\\p{L}\\p{N}])(${words.join('|')})(?=$|(?:s|es)?(?:[^\\p{L}\\p{N}]|$))`, 'giu');
  for (const text of lines) {
    const ids = new Set();
    re.lastIndex = 0;
    for (let m; (m = re.exec(text));) { ids.add(of.get(m[2].toLowerCase().replace(/\s+/g, ' '))); re.lastIndex = m.index + m[0].length; }
    const l = [...ids].filter(Boolean).sort();
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const k = l[i] + ' ' + l[j]; out.set(k, (out.get(k) || 0) + 1); }
  }
  return out;
}

/**
 * Gives each node an x and y: linked ones near each other, and the ones linked to nothing in rows under them. `shape`: how wide the
 * place for it is, for its height. The same pages always come out the same way.
 */
export function layout(nodes, edges, shape = 1.4) {
  const joined = new Set(edges.flatMap((e) => [e.a, e.b])), alone = nodes.filter((x) => !joined.has(x.id)), rest = nodes.filter((x) => joined.has(x.id)), q = Math.sqrt(Math.max(0.45, Math.min(2.2, shape)));
  pull(rest, edges, q);
  const xs = rest.map((x) => x.x), ys = rest.map((x) => x.y), wide = rest.length ? Math.max(...xs) - Math.min(...xs) : 0, mid = rest.length ? (Math.max(...xs) + Math.min(...xs)) / 2 : 0, top = rest.length ? Math.max(...ys) + 84 : 0;
  const cols = Math.max(1, Math.min(alone.length, Math.max(Math.ceil(wide / 140), Math.ceil(Math.sqrt(alone.length * 0.45) * q), shape < 1 ? 2 : 4)));
  alone.sort((a, b) => String(a.title).localeCompare(String(b.title)) || (a.id < b.id ? -1 : 1)).forEach((x, i) => { const row = Math.floor(i / cols), n = Math.min(cols, alone.length - row * cols); x.x = mid + ((i % cols) - (n - 1) / 2) * 140; x.y = top + row * 56; x.deg = 0; });
}
function pull(nodes, edges, q) {
  const n = nodes.length, at = new Map(nodes.map((x, i) => [x.id, i])), deg = new Array(n).fill(0), E = edges.map((e) => [at.get(e.a), at.get(e.b), e.w]).filter(([a, b]) => a !== undefined && b !== undefined);
  for (const [a, b] of E) { deg[a]++; deg[b]++; }
  const order = nodes.map((_, i) => i).sort((a, b) => deg[b] - deg[a] || (nodes[a].id < nodes[b].id ? -1 : 1)), X = new Float64Array(n), Y = new Float64Array(n);
  order.forEach((i, k) => { const r = 46 * Math.sqrt(k + 0.5), t = k * 2.399963; X[i] = r * Math.cos(t); Y[i] = r * Math.sin(t); });
  const L = 92, steps = n > 600 ? 60 : n > 250 ? 140 : 320, DX = new Float64Array(n), DY = new Float64Array(n);
  for (let s = 0; s < steps; s++) {
    const heat = 26 * (1 - s / steps) ** 1.3 + 0.4;
    DX.fill(0); DY.fill(0);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = X[i] - X[j], dy = Y[i] - Y[j], d2 = dx * dx + dy * dy;
      if (d2 > 360000) continue;
      if (d2 < 1) { dx = 1 + (i % 3); dy = 1; d2 = 2; }
      const f = (L * L) / d2;
      DX[i] += dx * f; DY[i] += dy * f; DX[j] -= dx * f; DY[j] -= dy * f;
    }
    for (const [a, b, w] of E) { const dx = X[a] - X[b], dy = Y[a] - Y[b], d = Math.hypot(dx, dy) || 1, f = (d / L) * Math.min(1.6, 0.7 + w * 0.15); DX[a] -= dx * f; DY[a] -= dy * f; DX[b] += dx * f; DY[b] += dy * f; }
    for (let i = 0; i < n; i++) {
      DX[i] -= (X[i] * 0.16) / q; DY[i] -= Y[i] * 0.16 * q;
      const d = Math.hypot(DX[i], DY[i]) || 1, m = Math.min(d, heat);
      X[i] += (DX[i] / d) * m; Y[i] += (DY[i] / d) * m;
    }
  }
  nodes.forEach((x, i) => { x.x = X[i]; x.y = Y[i]; x.deg = deg[i]; });
}

/**
 * The map in `box`: a canvas that's dragged, pinched, scrolled (to zoom) and tapped. `on.pick(id | '')`: a page was tapped, or nothing; `on.open(id)`: twice.
 * set(nodes: [{ id, title, color, star }], edges: [{ a, b, w, said }]), pick(id, { center }), fit(), stop().
 */
export function mapView(box, on) {
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.className = 'mp-cv'; cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'The map of your pages');
  box.append(cv);
  let nodes = [], edges = [], near = new Map(), sel = '', k = 1, tx = 0, ty = 0, W = 0, H = 0, raf = 0, ink = '#1a237e', halo = 'rgba(251,246,228,0.9)', words = '#26262b', moved = false;
  const r = (x) => 6 + Math.min(12, Math.sqrt(x.deg) * 3), draw = () => { if (!raf) raf = requestAnimationFrame(paint); };
  function size() { const b = box.getBoundingClientRect(), d = devicePixelRatio || 1; W = b.width; H = b.height; cv.width = Math.round(W * d); cv.height = Math.round(H * d); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  function fit() {
    if (!nodes.length || !W) return;
    const xs = nodes.map((x) => x.x), ys = nodes.map((x) => x.y), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
    k = Math.max(0.15, Math.min(1.4, (W - 130) / Math.max(1, b - a), (H - 110) / Math.max(1, d - c)));
    tx = W / 2 - ((a + b) / 2) * k; ty = H / 2 - 8 - ((c + d) / 2) * k; moved = false; draw();
  }
  function paint() {
    raf = 0;
    const d = devicePixelRatio || 1, lit = sel ? near.get(sel) || new Set() : null, on_ = (id) => !lit || id === sel || lit.has(id), by = new Map(nodes.map((x) => [x.id, x]));
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    g.lineCap = 'round';
    for (const e of edges) {
      const a = by.get(e.a), b = by.get(e.b), hot = sel && (e.a === sel || e.b === sel);
      if (!a || !b) continue;
      g.globalAlpha = sel ? (hot ? 0.8 : 0.07) : e.said ? 0.24 : 0.42; g.strokeStyle = ink; g.lineWidth = Math.min(4, 0.8 + Math.sqrt(e.w) * 0.6);
      g.setLineDash(e.said ? [3, 5] : []);
      g.beginPath(); g.moveTo(a.x * k + tx, a.y * k + ty); g.lineTo(b.x * k + tx, b.y * k + ty); g.stroke();
    }
    g.setLineDash([]);
    const z = Math.max(0.55, Math.min(1.5, k));
    for (const x of nodes) {
      const px = x.x * k + tx, py = x.y * k + ty, q = r(x) * z;
      if (px < -40 || py < -40 || px > W + 40 || py > H + 40) continue;
      g.globalAlpha = on_(x.id) ? 1 : 0.18; g.fillStyle = x.color; g.beginPath(); g.arc(px, py, q, 0, 7); g.fill();
      g.lineWidth = x.id === sel ? 3 : 1.4; g.strokeStyle = x.id === sel ? ink : 'rgba(255,255,255,0.9)'; g.stroke();
      if (x.star) { g.fillStyle = '#fff'; g.font = `${Math.round(q * 1.3)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★', px, py + 0.5); }
    }
    // names: the most linked first, and none over another (closer in, there's room for more)
    const taken = [], fs = Math.round(Math.max(11.5, Math.min(15, 13 * z)));
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (const x of [...nodes].sort((a, b) => (b.id === sel) - (a.id === sel) || (lit ? on_(b.id) - on_(a.id) : 0) || b.deg - a.deg || a.title.localeCompare(b.title))) {
      const px = x.x * k + tx, py = x.y * k + ty + r(x) * z + 3;
      if (px < -60 || py < -20 || px > W + 60 || py > H + 10 || !on_(x.id)) continue;
      g.font = `${x.id === sel ? 700 : 600} ${fs}px -apple-system, "Segoe UI", system-ui, sans-serif`;
      const t = x.title.length > 26 ? x.title.slice(0, 25) + '…' : x.title, w = g.measureText(t).width / 2 + 3, b = [px - w, py - 1, px + w, py + fs + 2];
      if (taken.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
      taken.push(b); g.globalAlpha = 1;
      g.lineWidth = 3.5; g.strokeStyle = halo; g.lineJoin = 'round'; g.strokeText(t, px, py); g.fillStyle = words; g.fillText(t, px, py);
    }
    g.globalAlpha = 1;
  }
  const hit = (x, y, far = 24) => { let best = null, d = far; for (const n of nodes) { const e = Math.hypot(n.x * k + tx - x, n.y * k + ty - y) - r(n) * Math.max(0.55, Math.min(1.5, k)); if (e < d) { d = e; best = n; } } return best; };
  const zoom = (x, y, to) => { to = Math.max(0.12, Math.min(4, to)); tx = x - (x - tx) * (to / k); ty = y - (y - ty) * (to / k); k = to; moved = true; draw(); };
  const pts = new Map(), here = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  let from = null, pinch = null, last = { id: '', t: 0 };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, here(e)); const l = [...pts.values()]; if (l.length === 2) { pinch = { d: Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) || 1, k }; from = null; } else from = { p: here(e), tx, ty, far: 0 }; });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) { cv.style.cursor = e.pointerType === 'mouse' && hit(...here(e), 6) ? 'pointer' : 'grab'; return; }
    const p = here(e); pts.set(e.pointerId, p);
    const l = [...pts.values()];
    if (pinch && l.length === 2) return zoom((l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2, pinch.k * (Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) / pinch.d));
    if (!from) return;
    from.far = Math.max(from.far, Math.hypot(p[0] - from.p[0], p[1] - from.p[1]));
    if (from.far > 5) { tx = from.tx + p[0] - from.p[0]; ty = from.ty + p[1] - from.p[1]; moved = true; draw(); }
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size) { pinch = null; from = null; return; }
    pinch = null;
    if (!from || from.far > 5 || e.type === 'pointercancel') { from = null; return; }
    from = null;
    const n = hit(...here(e)), id = n ? n.id : '', t = performance.now();
    if (id && id === last.id && t - last.t < 400) { last = { id: '', t: 0 }; return on.open(id); }
    last = { id, t };
    pick(id); on.pick(id);
  };
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(...here(e), k * Math.exp(-e.deltaY / (e.ctrlKey ? 90 : 320))); }, { passive: false });
  for (const t of ['touchstart', 'touchmove']) cv.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  const ro = new ResizeObserver(() => { const w = W, h = H; size(); if (!w || !moved) fit(); else { tx += (W - w) / 2; ty += (H - h) / 2; draw(); } });
  function pick(id, { center = false } = {}) {
    sel = nodes.some((x) => x.id === id) ? id : '';
    const n = center && nodes.find((x) => x.id === sel);
    if (n) { k = Math.max(k, 0.9); tx = W / 2 - n.x * k; ty = H / 2 - 20 - n.y * k; moved = true; }
    draw();
  }
  ro.observe(box);
  return {
    set(ns, es) {
      nodes = ns; edges = es; near = new Map();
      for (const e of es) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) { if (!near.has(a)) near.set(a, new Set()); near.get(a).add(b); }
      if (!W) size();
      layout(nodes, edges, W / (H || 1));
      const cs = getComputedStyle(box), own = cs.getPropertyValue('--k-bg').trim();
      ink = cs.getPropertyValue('--note-ink').trim() || ink;
      halo = own || 'rgba(251,246,228,0.9)'; words = own ? cs.getPropertyValue('--k-ink').trim() : '#26262b';
      fit();
    },
    pick, fit, zoom: (by) => zoom(W / 2, H / 2, k * by), stop() { ro.disconnect(); cancelAnimationFrame(raf); cv.remove(); },
    /** Where a page is on the screen (for tests). */
    where(id) { const n = nodes.find((x) => x.id === id), b = cv.getBoundingClientRect(); return n ? { x: b.left + n.x * k + tx, y: b.top + n.y * k + ty, k } : null; },
  };
}
