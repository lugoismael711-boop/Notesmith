// Photos: taking them in, the full-screen viewer, and drawing on a photo while keeping the original.

import { media } from './db.js';
import { $, el, esc } from './ui.js';

export const PHOTO_MAX = 2560, THUMB_MAX = 360;

export function decodeImage(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('This picture format is not supported')); };
    img.src = url;
  });
}

function canvasJpeg(c, quality) {
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read the photo'))), 'image/jpeg', quality));
}

/** Re-encode as JPEG, longest side at most maxSide: smaller, upright, no location data. */
export async function toJpeg(img, maxSide, quality) {
  const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
  const k = Math.min(1, maxSide / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';           // a transparent PNG must not turn black
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  return { blob: await canvasJpeg(c, quality), w, h };
}

export function photoName(file) {
  const n = file.name || '';
  if (n && !/^(image|photo|img)[\s_-]*\d*\.(jpe?g|png|heic|heif|webp)$/i.test(n)) return n.replace(/\.[^.]*$/, '') + '.jpg';
  const d = new Date(file.lastModified || Date.now()), z = (v) => String(v).padStart(2, '0');
  return `Photo ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}.jpg`;
}

const newId = () => 'p' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export async function photoFromFile(file) {
  const img = await decodeImage(file);
  const full = await toJpeg(img, PHOTO_MAX, 0.85);
  const thumb = (await toJpeg(img, THUMB_MAX, 0.8)).blob;
  const rec = {
    id: newId(), blob: full.blob, thumb, name: photoName(file), type: 'image/jpeg',
    w: full.w, h: full.h, size: full.blob.size, added: new Date().toISOString(),
    taken: new Date(file.lastModified || Date.now()).toISOString(),
  };
  await media.put(rec);
  return rec;
}

// ---------- the viewer ----------

/**
 * Full-screen viewer for a note's photos.
 * opts: { list(): photo blocks, index, onDescribe(block), onMarkup(block), onDelete(block), onAdd(), onOpen(block): its note, for photos of several }
 * (what isn't given isn't offered)
 */
export function openViewer(opts) {
  const v = el(`<div class="viewer" role="dialog" aria-label="Photo">
    <div class="pv-top">
      <button type="button" class="pv-close" aria-label="Close">✕</button>
      <div class="pv-title"><b class="pv-name"></b><span class="pv-count"></span></div>
    </div>
    <div class="pv-stage"><img class="pv-img" alt=""></div>
    <button type="button" class="pv-nav pv-prev" aria-label="Previous photo">‹</button>
    <button type="button" class="pv-nav pv-next" aria-label="Next photo">›</button>
    <div class="pv-bottom">
      <p class="pv-desc"></p>
      <div class="pv-actions">
        <button type="button" data-a="describe">✎ Description</button>
        <button type="button" data-a="markup">✏︎ Markup</button>
        <button type="button" data-a="open">↗ Open its note</button>
        <button type="button" data-a="share">⇪ Save / Share</button>
        <button type="button" data-a="add">＋ Add photo</button>
        <button type="button" data-a="delete" class="danger">🗑 Delete</button>
      </div>
    </div>
  </div>`);
  for (const a of ['describe', 'markup', 'open', 'share', 'add', 'delete']) if (!opts['on' + a[0].toUpperCase() + a.slice(1)]) $(`[data-a="${a}"]`, v).remove();
  document.body.append(v);
  document.body.classList.add('viewer-open');
  const stage = $('.pv-stage', v), img = $('.pv-img', v);
  let index = opts.index || 0;
  let s = 1, tx = 0, ty = 0, bw = 0, bh = 0;

  const items = () => opts.list();

  function fit() {
    const b = items()[index];
    if (!b) return;
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const iw = b.w || img.naturalWidth || 1, ih = b.h || img.naturalHeight || 1;
    const k = Math.min(sw / iw, sh / ih);
    bw = iw * k; bh = ih * k;
    img.style.width = bw + 'px';
    img.style.height = bh + 'px';
    s = 1; tx = (sw - bw) / 2; ty = (sh - bh) / 2;
    apply();
  }
  function clamp() {
    const sw = stage.clientWidth, sh = stage.clientHeight, w = bw * s, h = bh * s;
    tx = w <= sw ? (sw - w) / 2 : Math.min(0, Math.max(sw - w, tx));
    ty = h <= sh ? (sh - h) / 2 : Math.min(0, Math.max(sh - h, ty));
  }
  function apply() { img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`; }
  function zoomAt(cx, cy, ns) {
    ns = Math.max(1, Math.min(8, ns));
    tx = cx - (cx - tx) * (ns / s);
    ty = cy - (cy - ty) * (ns / s);
    s = ns;
    clamp();
    apply();
  }

  async function show() {
    const list = items();
    if (!list.length) return close();
    index = Math.max(0, Math.min(index, list.length - 1));
    const b = list[index];
    await media.load(b.media);
    img.src = media.url(b.media) || '';
    $('.pv-name', v).textContent = b.name || 'Photo';
    $('.pv-count', v).textContent = list.length > 1 ? ` · ${index + 1} of ${list.length}` : '';
    const d = $('.pv-desc', v);
    d.textContent = b.desc || 'No description';
    d.classList.toggle('empty', !b.desc);
    $('.pv-prev', v).hidden = index === 0;
    $('.pv-next', v).hidden = index >= list.length - 1;
    if (img.complete) fit(); else img.onload = fit;
    fit();
  }

  const go = (d) => { const n = index + d; if (n >= 0 && n < items().length) { index = n; show(); } };

  // pinch, pan, swipe, double-tap
  const ptrs = new Map();
  let pinch = null, swipe = null, lastTap = 0;
  const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch {}
    ptrs.set(e.pointerId, local(e));
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], tx, ty };
      swipe = null;
    } else if (ptrs.size === 1) {
      const p = local(e);
      swipe = { x: p[0], y: p[1], tx, ty, t: performance.now() };
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, local(e));
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const ns = Math.max(1, Math.min(8, pinch.s * d / (pinch.d || 1)));
      // keep the point under the fingers where it is
      tx = mid[0] - (pinch.mid[0] - pinch.tx) * (ns / pinch.s);
      ty = mid[1] - (pinch.mid[1] - pinch.ty) * (ns / pinch.s);
      s = ns;
      clamp();
      apply();
    } else if (swipe && ptrs.size === 1) {
      const p = local(e);
      if (s > 1) { tx = swipe.tx + p[0] - swipe.x; ty = swipe.ty + p[1] - swipe.y; clamp(); apply(); }
      else { img.style.transform = `translate(${tx + (p[0] - swipe.x)}px, ${ty}px) scale(1)`; }
    }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = local(e);
    ptrs.delete(e.pointerId);
    if (pinch) {
      if (ptrs.size === 1) { const q = [...ptrs.values()][0]; swipe = { x: q[0], y: q[1], tx, ty, t: performance.now() }; }
      else swipe = null;
      pinch = null;
      return;
    }
    if (!swipe) return;
    const dx = p[0] - swipe.x, dy = p[1] - swipe.y;
    if (s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) { swipe = null; go(dx < 0 ? 1 : -1); return; }
    if (s === 1) apply();
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
      const now = performance.now();
      if (now - lastTap < 320) { zoomAt(p[0], p[1], s > 1 ? 1 : 2.5); lastTap = 0; }
      else lastTap = now;
    }
    swipe = null;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = local(e);
    zoomAt(p[0], p[1], s * Math.exp(-e.deltaY / 300));
  }, { passive: false });
  stage.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  const onKey = (e) => {
    if (document.querySelector('dialog[open]') || document.querySelector('.photo-editor')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  };
  document.addEventListener('keydown', onKey);
  addEventListener('resize', fit);

  function close() {
    document.removeEventListener('keydown', onKey);
    removeEventListener('resize', fit);
    v.remove();
    document.body.classList.remove('viewer-open');
    if (opts.onClose) opts.onClose();
  }

  $('.pv-close', v).onclick = close;
  $('.pv-prev', v).onclick = () => go(-1);
  $('.pv-next', v).onclick = () => go(1);
  $('.pv-actions', v).addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]');
    if (!a) return;
    const b = items()[index];
    if (!b) return;
    const act = a.dataset.a;
    if (act === 'describe') { await opts.onDescribe(b); show(); }
    else if (act === 'markup') { await opts.onMarkup(b); show(); }
    else if (act === 'open') { close(); opts.onOpen(b); }
    else if (act === 'share') {
      const rec = await media.load(b.media);
      if (rec) await opts.onShare(new File([rec.blob], b.name || rec.name || 'Photo.jpg', { type: rec.type || 'image/jpeg' }));
    }
    else if (act === 'add') { const n = await opts.onAdd(b); if (n) { index = items().indexOf(n); show(); } }
    else if (act === 'delete') { if (await opts.onDelete(b)) show(); }
  });

  show();
  return { close, refresh: show };
}

// ---------- drawing on a photo ----------

const MARK_COLORS = ['#e53935', '#fdd835', '#1e88e5', '#111111', '#ffffff'];

function drawArrow(g, a, b, w) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), head = Math.max(w * 4, 18);
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0] - Math.cos(ang) * head * 0.6, b[1] - Math.sin(ang) * head * 0.6);
  g.stroke();
  g.beginPath();
  g.moveTo(b[0], b[1]);
  g.lineTo(b[0] - head * Math.cos(ang - 0.45), b[1] - head * Math.sin(ang - 0.45));
  g.lineTo(b[0] - head * Math.cos(ang + 0.45), b[1] - head * Math.sin(ang + 0.45));
  g.closePath();
  g.fill();
}

export function drawMarks(g, marks) {
  g.lineCap = g.lineJoin = 'round';
  for (const m of marks) {
    g.strokeStyle = g.fillStyle = m.color;
    g.lineWidth = m.width;
    if (m.type === 'arrow') drawArrow(g, m.points[0], m.points[m.points.length - 1], m.width);
    else {
      const pts = m.points;
      if (pts.length === 1) { g.beginPath(); g.arc(pts[0][0], pts[0][1], m.width / 2, 0, 7); g.fill(); continue; }
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      g.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      g.stroke();
    }
  }
}

/**
 * Draw on a photo. Marks are kept as data over the original; saving flattens them into a new JPEG.
 * Resolves to { media, orig, marks, w, h } or null when cancelled.
 */
export async function openPhotoEditor(block, { title = 'Draw on photo', width = 0, color: first = '' } = {}) {
  const origId = block.orig || block.media;
  const orec = await media.load(origId);
  if (!orec) return null;
  const img = await decodeImage(orec.blob);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  let marks = JSON.parse(JSON.stringify(block.marks || []));
  let tool = 'pen', color = MARK_COLORS.includes(first) ? first : MARK_COLORS[0], cur = null, pen = false;
  const baseW = width || Math.max(4, Math.max(iw, ih) / 280);

  const ed = el(`<div class="photo-editor" role="dialog" aria-label="${esc(title)}">
    <div class="pe-bar">
      <button type="button" data-a="cancel">Cancel</button>
      <span class="pe-tools">
        <button type="button" data-tool="pen" aria-pressed="true">✏︎ Pen</button>
        <button type="button" data-tool="arrow" aria-pressed="false">↗ Arrow</button>
      </span>
      <span class="pe-colors">${MARK_COLORS.map((c) => `<button type="button" class="swatch" data-color="${c}" style="--c:${c}" aria-label="Color ${c}"></button>`).join('')}</span>
      <button type="button" data-a="undo">↶ Undo</button>
      <button type="button" data-a="clear">Clear</button>
      <button type="button" data-a="save" class="primary">✓ Save</button>
    </div>
    <div class="pe-stage"><canvas></canvas></div>
  </div>`);
  document.body.append(ed);
  const stage = $('.pe-stage', ed), canvas = $('canvas', ed), g = canvas.getContext('2d');
  let k = 1;

  const sync = () => {
    for (const b of ed.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    for (const b of ed.querySelectorAll('[data-color]')) b.setAttribute('aria-pressed', String(b.dataset.color === color));
  };
  function layout() {
    const sw = stage.clientWidth - 16, sh = stage.clientHeight - 16;
    k = Math.min(sw / iw, sh / ih);
    const dpr = devicePixelRatio || 1;
    canvas.style.width = iw * k + 'px';
    canvas.style.height = ih * k + 'px';
    canvas.width = Math.round(iw * k * dpr);
    canvas.height = Math.round(ih * k * dpr);
    draw();
  }
  function draw() {
    const dpr = devicePixelRatio || 1;
    g.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
    g.drawImage(img, 0, 0, iw, ih);
    drawMarks(g, cur ? [...marks, cur] : marks);
  }
  const pt = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (e.pointerType === 'pen') pen = true; else if (pen && e.pointerType === 'touch') return;          // (the hand on the glass while the Pencil draws)
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    cur = { type: tool, color, width: baseW, points: [pt(e)], id: e.pointerId };
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!cur || cur.id !== e.pointerId) return;
    if (cur.type === 'arrow') cur.points[1] = pt(e);
    else {
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      for (const ev of evs.length ? evs : [e]) cur.points.push(pt(ev));
    }
    draw();
  });
  const end = (e) => {
    if (!cur || cur.id !== e.pointerId) return;
    const { id, ...m } = cur;
    cur = null;
    if (m.type === 'arrow' && (m.points.length < 2 || Math.hypot(m.points[1][0] - m.points[0][0], m.points[1][1] - m.points[0][1]) < baseW * 2)) { draw(); return; }
    m.points = m.points.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
    marks.push(m);
    draw();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  for (const t of ['touchstart', 'touchmove']) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  addEventListener('resize', layout);

  sync();
  requestAnimationFrame(layout);

  return new Promise((resolve) => {
    const done = (r) => { removeEventListener('resize', layout); ed.remove(); resolve(r); };
    ed.querySelector('.pe-bar').addEventListener('click', async (e) => {
      const t = e.target.closest('[data-tool]'), c = e.target.closest('[data-color]'), a = e.target.closest('[data-a]');
      if (t) { tool = t.dataset.tool; sync(); }
      else if (c) { color = c.dataset.color; sync(); }
      else if (a) {
        const act = a.dataset.a;
        if (act === 'cancel') done(null);
        else if (act === 'undo') { marks.pop(); draw(); }
        else if (act === 'clear') { marks = []; draw(); }
        else if (act === 'save') {
          a.disabled = true;
          if (!marks.length) return done({ media: origId, orig: null, marks: [], w: orec.w || iw, h: orec.h || ih });
          // flatten: the original plus the marks, as a new JPEG everyone sees
          const kk = Math.min(1, PHOTO_MAX / Math.max(iw, ih));
          const c2 = document.createElement('canvas');
          c2.width = Math.round(iw * kk); c2.height = Math.round(ih * kk);
          const g2 = c2.getContext('2d');
          g2.setTransform(kk, 0, 0, kk, 0, 0);
          g2.drawImage(img, 0, 0, iw, ih);
          drawMarks(g2, marks);
          const blob = await canvasJpeg(c2, 0.9);
          const thumb = (await toJpeg(c2, THUMB_MAX, 0.8)).blob;
          const rec = { id: newId(), blob, thumb, name: orec.name, type: 'image/jpeg', w: c2.width, h: c2.height, size: blob.size, added: new Date().toISOString() };
          await media.put(rec);
          done({ media: rec.id, orig: origId, marks, w: rec.w, h: rec.h });
        }
      }
    });
  });
}

/** A thumbnail for a record that arrived without one (from a backup). */
export async function ensureThumb(rec) {
  if (!rec || rec.thumb) return rec;
  try {
    const img = await decodeImage(rec.blob);
    rec.thumb = (await toJpeg(img, THUMB_MAX, 0.8)).blob;
    await media.put(rec);
  } catch {}
  return rec;
}

export { esc };
