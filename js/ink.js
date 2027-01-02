// Handwriting: the writing pad, stroke cleanup, and drawing ink as SVG.
// Points are [x, y, ms, pressure] in pad pixels. The pad's ruled line height is kept with the ink,
// so it can be shown at any size later.

export const RULE = 0.78;             // where the rule sits within a line (fraction of the line height)
export const SIZES = { s: 1, m: 1.4, l: 2 };

// ---------- geometry ----------

function distToSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker: drop points within `tol` px of the line between the points kept around them. */
export function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distToSeg(pts[i], pts[a], pts[b]);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Draw one stroke on a canvas: quadratic curves through the midpoints. */
export function drawStroke(g, pts, width) {
  if (pts.length === 1) {
    g.beginPath();
    g.arc(pts[0][0], pts[0][1], width / 2, 0, Math.PI * 2);
    g.fill();
    return;
  }
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  g.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  g.stroke();
}

const f = (n) => Math.round(n * 10) / 10;

/** The same curve as an SVG path. */
function strokePath(pts) {
  if (pts.length === 1) {
    const [x, y] = pts[0];
    return `M${f(x)} ${f(y)}l0.01 0`;
  }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += `Q${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`;
  }
  const l = pts[pts.length - 1];
  return d + `L${f(l[0])} ${f(l[1])}`;
}

export function inkBounds(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const p of s) {
    if (p[0] < x0) x0 = p[0];
    if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[1] > y1) y1 = p[1];
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * The ink of a block as an SVG string, shown so that one pad line is `linePx` CSS pixels tall.
 * Rules are drawn under the writing, like the pad's.
 */
export function inkSVG(block, linePx, { rules = true, label = 'Handwriting' } = {}) {
  const L = block.lineHeight || 64;
  const b = inkBounds(block.strokes);
  if (!b) return '';
  const pad = (block.width || 3.5) + L * 0.15;
  const firstLine = Math.max(0, Math.floor((b.y0 - L * 0.1) / L));
  const lastLine = Math.max(firstLine, Math.floor((b.y1 - L * 0.1) / L));
  const vx = Math.max(0, b.x0 - pad), vy = firstLine * L;
  const vw = b.x1 + pad - vx, vh = (lastLine - firstLine + 1) * L;
  const k = linePx / L;
  let lines = '';
  if (rules) {
    for (let n = firstLine; n <= lastLine; n++) {
      const y = f(n * L + RULE * L);
      lines += `<line x1="${f(vx)}" y1="${y}" x2="${f(vx + vw)}" y2="${y}" stroke="#c9d6e8" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
    }
  }
  const d = block.strokes.map(strokePath).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(vx)} ${f(vy)} ${f(vw)} ${f(vh)}" width="${f(vw * k)}" height="${f(vh * k)}" role="img" aria-label="${esc(label)}">` +
    lines +
    `<path d="${d}" fill="none" stroke="${esc(block.color || '#1a237e')}" stroke-width="${f(block.width || 3.5)}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// ---------- the writing pad ----------

const $ = (s) => document.querySelector(s);

export function fingersMode() {
  try { return localStorage.getItem('fingers') || 'auto'; } catch { return 'auto'; }
}
export function setFingersMode(m) {
  try { localStorage.setItem('fingers', m); } catch {}
}
export function penSeen() {
  try { return localStorage.getItem('penSeen') === 'true'; } catch { return false; }
}
export function notePen() {
  try { localStorage.setItem('penSeen', 'true'); } catch {}
}

const COLORS = ['#1a237e', '#111111', '#c62828', '#2e7d32'];

export function createPad() {
  const sheet = $('#pad'), scroller = $('#pad-scroll'), canvas = $('#pad-canvas');
  const g = canvas.getContext('2d');
  let L = 64, penPx = 3.5, strokes = [], cur = null, fingerScroll = null;
  let color = COLORS[0], size = 'm', t0 = 0, tBase = 0, resolve = null, nextT = null, drawQueued = false;
  let cw = 0, ch = 0, minLines = 0, redoStack = [];

  // pad controls
  const colorBox = $('#pad-colors');
  colorBox.innerHTML = COLORS.map((c) => `<button type="button" class="swatch" data-color="${c}" style="--c:${c}" aria-label="Color ${c}"></button>`).join('');
  const syncControls = () => {
    for (const b of colorBox.querySelectorAll('.swatch')) b.setAttribute('aria-pressed', String(b.dataset.color === color));
    for (const b of sheet.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed', String(b.dataset.size === size));
  };
  colorBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-color]');
    if (!b) return;
    color = b.dataset.color;
    try { localStorage.setItem('padColor', color); } catch {}
    syncControls();
    requestDraw();
  });
  sheet.querySelector('.pad-sizes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-size]');
    if (!b) return;
    size = b.dataset.size;
    try { localStorage.setItem('padSize', size); } catch {}
    syncControls();
    requestDraw();
  });

  function measure() {
    L = Math.round(Math.max(48, Math.min(72, innerHeight * 0.08)));
    penPx = Math.max(2.4, 0.055 * L);
    const lines = innerWidth > innerHeight ? 4 : 5;
    scroller.style.height = lines * L + 'px';
  }

  function linesUsed() {
    const b = inkBounds(strokes);
    return b ? Math.floor((b.y1 - L * 0.1) / L) + 1 : 0;
  }

  function size_() {
    const dpr = devicePixelRatio || 1;
    const b = inkBounds(strokes);
    const w = Math.max(scroller.clientWidth, b ? Math.ceil(b.x1 + L) : 0);
    const visible = Math.round(scroller.clientHeight / L);
    const h = Math.max(visible, linesUsed() + 1, minLines) * L;   // always one blank line below the writing
    if (w !== cw || h !== ch) {
      cw = w; ch = h;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw() {
    drawQueued = false;
    size_();
    g.clearRect(0, 0, cw, ch);
    // the note's own paper and rules
    const cs = getComputedStyle(sheet);
    g.fillStyle = cs.getPropertyValue('--paper').trim() || '#fff';
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = cs.getPropertyValue('--rule').trim() || '#c9d6e8';
    g.lineWidth = 1;
    const y0 = RULE * L, v = (n) => cs.getPropertyValue(n).trim(), across = (y) => { g.beginPath(); g.moveTo(0, Math.round(y) + 0.5); g.lineTo(cw, Math.round(y) + 0.5); g.stroke(); };
    const squares = (d, color) => {
      if (!(d > 3)) return;
      g.strokeStyle = color;
      for (let y = y0 % d; y < ch; y += d) across(y);
      for (let x = 0; x < cw; x += d) { g.beginPath(); g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, ch); g.stroke(); }
    };
    // graph paper: its boxes, as much bigger here as the writing is, so a box here is a box on the page
    const big = L / ((parseFloat(v('--lt')) || L) * (SIZES[size] || SIZES.m)), box = parseFloat(v('--box')) * big;
    if (box) {
      squares(box, v('--rule'));
      if (v('--heavy') && parseFloat(v('--inch')) * big > box * 2.5) squares(parseFloat(v('--inch')) * big, v('--heavy'));
    } else {
      if (v('--small')) squares(L / 2, v('--small'));
      g.strokeStyle = v('--rule') || '#c9d6e8';
      for (let y = y0; y < ch; y += L) across(y);
    }
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = penPx;
    for (const s of strokes) drawStroke(g, s, penPx);
    if (cur) drawStroke(g, cur.pts, penPx);
  }
  const requestDraw = () => { if (!drawQueued) { drawQueued = true; requestAnimationFrame(draw); } };

  const pt = (e) => {
    const r = canvas.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10,
      Math.round(tBase + e.timeStamp - t0), Math.round((e.pressure || 0.5) * 100) / 100];
  };

  function fingersScroll() {
    const m = fingersMode();
    return m === 'scroll' || (m === 'auto' && penSeen());
  }

  canvas.addEventListener('pointerdown', (e) => {
    unselect();
    if (cur) {
      // a second finger: this is a gesture (two-finger tap to undo), not drawing
      if (e.pointerType === 'touch' && cur.touch) { cur = null; requestDraw(); return; }
      // the pen again, while the last stroke never ended (its lift was lost): keep that one, start this one
      if (e.pointerType === 'pen' && !cur.touch && e.pointerId !== cur.id) { strokes.push(simplify(cur.pts, 0.35)); redoStack = []; cur = null; }
      else return;
    }
    if (e.pointerType === 'touch' && fingersScroll()) {
      e.preventDefault();
      fingerScroll = { id: e.pointerId, x: e.clientX, y: e.clientY, top: scroller.scrollTop, left: scroller.scrollLeft };
      return;
    }
    if (e.pointerType === 'pen') notePen();
    e.preventDefault();
    clearTimeout(nextT);
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    cur = { id: e.pointerId, pts: [pt(e)], touch: e.pointerType === 'touch' };
    requestDraw();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (fingerScroll && e.pointerId === fingerScroll.id) {
      scroller.scrollTop = fingerScroll.top - (e.clientY - fingerScroll.y);
      scroller.scrollLeft = fingerScroll.left - (e.clientX - fingerScroll.x);
      return;
    }
    if (!cur || e.pointerId !== cur.id) return;
    e.preventDefault();
    const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    for (const ev of evs.length ? evs : [e]) cur.pts.push(pt(ev));
    requestDraw();
  });

  function endStroke(e) {
    if (fingerScroll && e.pointerId === fingerScroll.id) fingerScroll = null;
    if (!cur || e.pointerId !== cur.id) return;
    if (e.type !== 'pointercancel' || cur.pts.length > 2) {
      strokes.push(simplify(cur.pts, 0.35));
      redoStack = [];
      // lifted on the last line in view: after a pause, move on to the next line
      const y = cur.pts[cur.pts.length - 1][1];
      const line = Math.floor(y / L);
      const lastVisible = Math.floor((scroller.scrollTop + scroller.clientHeight) / L) - 1;
      if (line >= lastVisible) nextT = setTimeout(() => scrollToLine(line + 1), 1100);
    }
    cur = null;
    requestDraw();
  }
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  // a touch on the canvas only draws or scrolls by our rules: no browser gestures
  for (const t of ['touchstart', 'touchmove']) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  sheet.addEventListener('touchstart', (e) => {
    const control = e.target.closest('button, select, input, textarea, label');
    if (!control) e.preventDefault();
  }, { passive: false });
  sheet.addEventListener('contextmenu', (e) => e.preventDefault());
  const unselect = () => { const s = getSelection(); if (s && s.rangeCount) s.removeAllRanges(); };
  document.addEventListener('selectionchange', () => { if (!sheet.hidden) unselect(); });

  function scrollToLine(n) {
    draw();
    const want = (n + 1) * L - scroller.clientHeight;
    if (want > scroller.scrollTop) scroller.scrollTo({ top: want, behavior: 'smooth' });
  }

  sheet.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pad]');
    if (!b) return;
    const a = b.dataset.pad;
    if (a === 'undo') padUndo();
    else if (a === 'clear') { strokes = []; minLines = 0; scroller.scrollTop = 0; requestDraw(); }
    else if (a === 'enter') {
      // a fresh line under the writing, scrolled into view
      const n = Math.max(linesUsed(), Math.ceil((scroller.scrollTop + scroller.clientHeight) / L) - 1);
      minLines = n + 1;
      draw();
      scroller.scrollTo({ top: Math.max(0, (n + 1) * L - scroller.clientHeight), behavior: 'smooth' });
    }
    else if (a === 'cancel') finish(null);
    else if (a === 'done') finish({ strokes, lineHeight: L, color, width: penPx, size });
  });

  function padUndo() {
    if (!strokes.length) return false;
    redoStack.push(strokes.pop());
    requestDraw();
    return true;
  }
  function padRedo() {
    if (!redoStack.length) return false;
    strokes.push(redoStack.pop());
    requestDraw();
    return true;
  }

  function finish(result) {
    clearTimeout(nextT);
    sheet.hidden = true;
    document.body.classList.remove('pad-open');
    const r = resolve;
    resolve = null;
    if (r) r(result);
  }

  addEventListener('resize', () => { if (!sheet.hidden) { measure(); requestDraw(); } });

  /** Open the pad, optionally with existing ink. Resolves to the ink, or null when cancelled. */
  function open(block) {
    if (resolve) finish(null);
    measure();
    try {
      color = localStorage.getItem('padColor') || COLORS[0];
      size = localStorage.getItem('padSize') || 'm';
    } catch {}
    strokes = [];
    redoStack = [];
    tBase = 0;
    minLines = 0;
    if (block && block.strokes && block.strokes.length) {
      const k = L / (block.lineHeight || L);    // ink written on another device: rescale to this pad
      strokes = block.strokes.map((s) => s.map((p) => [p[0] * k, p[1] * k, p[2] || 0, p[3] ?? 0.5]));
      color = block.color || color;
      size = block.size || size;
      tBase = Math.max(0, ...strokes.flat().map((p) => p[2] || 0)) + 1000;
    }
    t0 = performance.now();
    syncControls();
    $('#pad-done').textContent = block ? '✓ Done' : '✓ Place';
    sheet.hidden = false;
    document.body.classList.add('pad-open');
    cw = ch = 0;
    scroller.scrollTop = 0;
    draw();
    return new Promise((res) => { resolve = res; });
  }

  return { open, close: () => finish(null), undo: padUndo, redo: padRedo, get isOpen() { return !sheet.hidden; } };
}
