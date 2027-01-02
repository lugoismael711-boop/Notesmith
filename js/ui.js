// Small UI helpers: dialogs, confirmations, a toast with Undo, a menu.

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/** A modal dialog. `body` is HTML; buttons: [{ label, value, primary, danger }]. Resolves to { value, form }. */
export function dialog({ title, body = '', buttons = [{ label: 'OK', value: 'ok', primary: true }], onOpen, cls = '' }) {
  return new Promise((resolve) => {
    const d = el(`<dialog class="dlg ${cls}">
      <form method="dialog">
        ${title ? `<h2>${esc(title)}</h2>` : ''}
        <div class="dlg-body">${body}</div>
        <div class="dlg-buttons">${buttons.map((b) =>
          `<button value="${esc(b.value)}" class="${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}">${esc(b.label)}</button>`).join('')}</div>
      </form>
    </dialog>`);
    document.body.append(d);
    const form = d.querySelector('form');
    let value = null;
    form.addEventListener('submit', (e) => { value = e.submitter ? e.submitter.value : (buttons.find((b) => b.primary) || {}).value; });
    d.addEventListener('close', () => {
      resolve({ value: value ?? d.returnValue ?? null, form });
      d.remove();
    });
    d.addEventListener('cancel', () => { value = null; });
    d.showModal();
    // with the on-screen keyboard up, keep the field being filled in view
    d.addEventListener('focusin', (e) => {
      setTimeout(() => { if (d.open && d.contains(e.target) && e.target.scrollIntoView) e.target.scrollIntoView({ block: 'nearest' }); }, 350);
    });
    if (onOpen) onOpen(d);
    // Return in a one-line box is the main button, not the first one (Cancel)
    d.addEventListener('keydown', (e) => {
      const ok = d.querySelector('.dlg-buttons .primary');
      if (e.key === 'Enter' && !e.defaultPrevented && !e.isComposing && ok && e.target.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="file"])')) { e.preventDefault(); ok.click(); }
    });
  });
}

export async function confirmBox(message, okLabel = 'Delete', danger = true) {
  const r = await dialog({
    body: `<p>${esc(message)}</p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: okLabel, value: 'ok', primary: true, danger }],
  });
  return r.value === 'ok';
}

let toastT = null;
/** A note at the bottom of the screen, optionally with an action (Undo) for 5 seconds. */
export function toast(message, action, onAction, ms = 5000) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  t.hidden = false;
  clearTimeout(toastT);
  const hide = () => { t.hidden = true; };
  t.act = action ? onAction : null;
  if (action) t.querySelector('button').onclick = () => { hide(); onAction(); };
  toastT = setTimeout(hide, ms);
}

/** A pop-up menu under `anchor`. items: [{ label, value, checked, danger, disabled }] or '-' */
const MARK = /^([^\s\p{L}\p{N}“&]{1,3}) /u;          // the sign a choice begins with: they line up (css/looks.css)
export function menu(anchor, items) {
  return new Promise((resolve) => {
    const m = el(`<div class="menu" role="menu">${items.map((it) => it === '-' ? '<hr>' :
      it.note ? `<div class="menu-note">${esc(it.note)}</div>` :
      `<button type="button" role="menuitem" data-v="${esc(it.value)}" class="${it.danger ? 'danger' : ''}" ${it.disabled ? 'disabled' : ''}>` +
      `${it.checked === undefined ? '' : `<span class="check">${it.checked ? '✓' : ''}</span>`}${esc(it.label).replace(MARK, '<span class="m-i">$1</span> ')}</button>`).join('')}</div>`);
    const scrim = el('<div class="menu-scrim"></div>');
    document.body.append(scrim, m);
    const r = anchor.getBoundingClientRect();
    const w = Math.min(280, innerWidth - 16);
    m.style.width = w + 'px';
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    const below = r.bottom + 6;
    m.style.top = below + 'px';
    requestAnimationFrame(() => {
      const h = m.offsetHeight;
      if (below + h > innerHeight - 8) m.style.top = Math.max(8, r.top - h - 6) + 'px';
    });
    const done = (v) => { m.remove(); scrim.remove(); resolve(v); };
    scrim.addEventListener('pointerdown', (e) => { e.preventDefault(); done(null); });
    m.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (b) done(b.dataset.v);
    });
  });
}

/** Share a file through the iOS share sheet (Save to Files, AirDrop, Mail…), or download it. Resolves to false if cancelled. */
/**
 * A computer: Windows, a Mac, Linux or a Chromebook, touch screen or not (an iPad says it's a Mac, but has touch points).
 * It has its own keyboard, and files are saved where you pick, not shared.
 */
export const IS_COMPUTER = !/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export async function shareFile(file) {
  if (window.notesmithDesktop) {      // the Windows program: saved where you pick
    try { return !!(await window.notesmithDesktop.save(file.name, await file.arrayBuffer())); } catch { return false; }
  }
  if (IS_COMPUTER && window.showSaveFilePicker) {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: file.name });
      const w = await h.createWritable();
      await w.write(file);
      await w.close();
      return true;
    } catch (e) { if (e && e.name === 'AbortError') return false; }      // otherwise: downloaded
  } else if (!IS_COMPUTER && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
