// The daily journal: a page for each day, written as lines (bullets that can be indented), in Markdown.
// A line starting TODO (or [ ]) is a task, with a box to tick; DONE (or [x]) is a finished one. Today's page
// also lists the tasks still open on earlier days. Notesmith opens on today's page on a computer.
//
// A day is a note: { type: 'journal', day: 'YYYY-MM-DD', items: [{ id, text, indent }] }.
// Markdown on a line: # heading, **bold**, *italic*, ~~struck~~, ==highlight==, `code`, [text](link),
// web addresses, [[Page]] (a link to the note with that title), #tag (search for it), > quote, --- a rule.

import { esc } from './ui.js';

export const isJournal = (n) => !!n && n.type === 'journal';
const pad2 = (v) => String(v).padStart(2, '0');
/** A day as 'YYYY-MM-DD' (local time). */
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const dayDate = (day) => new Date(day + 'T12:00:00');
export const addDays = (day, k) => { const d = dayDate(day); d.setDate(d.getDate() + k); return dayKey(d); };
/** Wednesday, December 9, 2026 */
export const dayLabel = (day) => dayDate(day).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const dayShort = (day) => dayDate(day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const uid = () => 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const newItem = (text = '', indent = 0) => ({ id: uid(), text, indent });

/** The lines of a day (made tidy). */
export function itemsOf(n) {
  if (!Array.isArray(n.items) || !n.items.length) n.items = [newItem()];
  for (const it of n.items) { if (!it.id) it.id = uid(); it.text = String(it.text || ''); it.indent = Math.max(0, Math.min(8, it.indent | 0)); }
  return n.items;
}

// ---------- tasks ----------

const MARK = /^(TODO|DOING|NOW|LATER|DONE|CANCELED|CANCELLED|\[ \]|\[x\]|\[X\])\s+/;
/** Is a line a task: null, or { done, mark, rest }. */
export function taskOf(text) {
  const m = MARK.exec(text);
  if (!m) return null;
  const mark = m[1];
  return { done: /^(DONE|CANCELED|CANCELLED|\[x\])$/i.test(mark), canceled: /^CANCEL/.test(mark), mark, rest: text.slice(m[0].length) };
}
/** Tick or untick a task (TODO ⇄ DONE, [ ] ⇄ [x]). */
export function toggleTask(text) {
  const t = taskOf(text);
  if (!t) return 'DONE ' + text;
  if (t.mark.startsWith('[')) return (t.done ? '[ ] ' : '[x] ') + t.rest;
  return (t.done ? 'TODO ' : 'DONE ') + t.rest;
}
/** Ctrl+Enter: a line → a task → done → a line again. */
export function cycleTask(text) {
  const t = taskOf(text);
  if (!t) return 'TODO ' + text;
  if (!t.done) return (t.mark.startsWith('[') ? '[x] ' : 'DONE ') + t.rest;
  return t.rest;
}

// ---------- Markdown ----------

const URL_RE = /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g;
/** One line of Markdown as HTML: everything escaped first, so nothing in it can run. */
export function mdInline(text) {
  const keep = [];
  const stash = (html) => `\u0000${keep.push(html) - 1}\u0000`;
  let s = String(text);
  s = s.replace(/`([^`]+)`/g, (_, c) => stash(`<code>${esc(c)}</code>`));
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => stash(safeURL(u) ? `<a href="${esc(u)}" class="jn-link" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)));
  s = s.replace(/\[\[([^\]]+)\]\]/g, (_, t) => stash(`<a href="#" class="jn-page" data-page="${esc(t.trim())}">${esc(t.trim())}</a>`));
  s = s.replace(URL_RE, (u) => stash(`<a href="${esc(u)}" class="jn-link" target="_blank" rel="noopener">${esc(u)}</a>`));
  s = s.replace(/(^|\s)#\[\[([^\]]+)\]\]/g, (_, a, t) => a + stash(`<a href="#" class="jn-tag" data-tag="${esc(t)}">#${esc(t)}</a>`));
  s = s.replace(/(^|\s)#([\p{L}\p{N}_\-/]+)/gu, (_, a, t) => a + stash(`<a href="#" class="jn-tag" data-tag="${esc(t)}">#${esc(t)}</a>`));
  s = esc(s);
  s = s.replace(/\*\*(?=\S)(.+?)\*\*/g, '<b>$1</b>').replace(/__(?=\S)(.+?)__/g, '<b>$1</b>');
  s = s.replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/(^|[^_\w])_(?=\S)([^_]+?)_(?!\w)/g, '$1<i>$2</i>');
  s = s.replace(/~~(?=\S)(.+?)~~/g, '<s>$1</s>').replace(/==(?=\S)(.+?)==/g, '<mark>$1</mark>');
  s = s.replace(/\n/g, '<br>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
}
const safeURL = (u) => /^(https?:|mailto:|file:)/i.test(u);
/** A whole line: a heading, a quote, a rule, or text (a task's mark is shown as its box, not here). */
export function mdLine(text) {
  const t = taskOf(text), body = t ? t.rest : text;
  if (/^\s*(---+|\*\*\*+)\s*$/.test(body)) return { cls: 'jn-hr', html: '<hr>' };
  const h = /^(#{1,3})\s+(.*)$/s.exec(body);
  if (h) return { cls: 'jn-h' + h[1].length, html: mdInline(h[2]) };
  const q = /^>\s?(.*)$/s.exec(body);
  if (q) return { cls: 'jn-quote', html: mdInline(q[1]) };
  return { cls: '', html: mdInline(body) };
}

/** The day as plain lines (for search, the list, Copy as text). */
export function journalLines(n) {
  return itemsOf(n).filter((it) => it.text.trim()).map((it) => '  '.repeat(it.indent) + '- ' + it.text);
}
/** The day as HTML (for the web page and PDF export). */
export function journalHTML(n) {
  const items = itemsOf(n).filter((it) => it.text.trim());
  if (!items.length) return '';
  return '<div class="jn">' + items.map((it) => {
    const t = taskOf(it.text), l = mdLine(it.text);
    return `<div class="jn-l ${l.cls}" style="margin-left:${it.indent * 24}px">${l.cls === 'jn-hr' ? '' : t ? (t.done ? '☑ ' : '☐ ') : '• '}<span class="${t && t.done ? 'jn-done' : ''}">${l.html}</span></div>`;
  }).join('') + '</div>';
}
export const JOURNAL_CSS = '.jn-l{margin:0 0 6px}.jn-h1{font-size:22px;font-weight:700}.jn-h2{font-size:19px;font-weight:700}.jn-h3{font-weight:700}.jn-quote{border-left:3px solid #bbb;padding-left:10px;color:#555}.jn-done{text-decoration:line-through;opacity:.6}code{background:#eee;padding:0 4px;border-radius:3px}';

/** Tasks still open on days before `day`: [{ note, item }], the most recent day first. */
export function openTasksBefore(all, day) {
  const out = [];
  for (const n of all.filter((x) => isJournal(x) && x.day < day).sort((a, b) => (a.day < b.day ? 1 : -1))) {
    for (const it of itemsOf(n)) { const t = taskOf(it.text); if (t && !t.done && t.rest.trim()) out.push({ note: n, item: it }); }
  }
  return out;
}

// ---------- the page ----------

/**
 * Draw a day in `box`. `ctx`: { note, all(), change(coalesce) (before a change: for undo), saved() (after),
 * openDay(day), openPage(title), searchTag(tag), saveOther(note), today() }.
 */
export function renderJournal(box, ctx) {
  const n = ctx.note, items = itemsOf(n), today = ctx.today(), isToday = n.day === today;
  const carried = isToday ? openTasksBefore(ctx.all(), today) : [];
  box.innerHTML = `<div class="jn-nav">
      <button type="button" class="jn-prev" aria-label="The day before" title="The day before (Alt+←)">‹</button>
      <h2 class="jn-day">${esc(dayLabel(n.day))}${isToday ? ' <span class="jn-today-pill">Today</span>' : ''}</h2>
      <button type="button" class="jn-next" aria-label="The day after" title="The day after (Alt+→)">›</button>
      <span class="jn-gap"></span>
      ${isToday ? '' : '<button type="button" class="jn-go-today">Today</button>'}
      <label class="jn-cal" title="Go to a day">📅<input type="date" class="jn-pick" value="${esc(n.day)}" aria-label="Go to a day"></label>
    </div>
    <ul class="jn-items" role="list"></ul>
    <p class="jn-help">Enter: a new line · Tab: indent · Ctrl+Enter: make it a task, then done · <code>TODO</code> or <code>[ ]</code> a task · <code>#</code> heading · <code>**bold**</code> · <code>[[Page]]</code> · <code>#tag</code></p>
    ${carried.length ? `<details class="jn-carry" open><summary>Still to do from earlier days <span class="jn-count">${carried.length}</span></summary><ul role="list">${carried.map(({ note, item }) => {
      const l = mdLine(taskOf(item.text).rest);
      return `<li class="jn-ci" data-note="${esc(note.id)}" data-item="${esc(item.id)}"><button type="button" class="jn-box" aria-pressed="false" aria-label="Done"></button><span class="jn-md ${l.cls}">${l.html}</span><a href="#" class="jn-from" data-day="${esc(note.day)}">${esc(dayShort(note.day))}</a></li>`;
    }).join('')}</ul></details>` : ''}`;
  const ul = box.querySelector('.jn-items');
  for (const it of items) ul.append(itemEl(it, items.length === 1));
}

function itemEl(it, only) {
  const li = document.createElement('li');
  li.className = 'jn-item';
  li.dataset.id = it.id;
  fillItem(li, it, only);
  return li;
}
function fillItem(li, it, only = false) {
  const t = taskOf(it.text), l = mdLine(it.text);
  li.style.setProperty('--ind', it.indent);
  li.classList.toggle('jn-task', !!t);
  li.classList.toggle('jn-isdone', !!(t && t.done));
  li.innerHTML = `<span class="jn-dot" aria-hidden="true"></span>${t ? `<button type="button" class="jn-box" aria-pressed="${t.done}" aria-label="${t.done ? 'Done' : 'To do'}"></button>` : ''}` +
    (it.text.trim() ? `<div class="jn-md ${l.cls}" tabindex="0">${l.html}</div>`
      : `<div class="jn-md jn-empty" tabindex="0">${only ? 'Write today’s notes and tasks here…' : ''}</div>`);
}

/** Wire a journal box once: editing a line, its keys, the boxes, links, the days. */
export function wireJournal(box, getCtx) {
  let editing = null;        // { id, ta }
  const ctx = () => getCtx();
  const items = () => itemsOf(ctx().note);
  const find = (id) => items().findIndex((x) => x.id === id);
  const liOf = (id) => box.querySelector(`.jn-item[data-id="${CSS.escape(id)}"]`);
  const fit = (ta) => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  const redraw = (focusId = null, at = null) => {
    const c = ctx();
    editing = null;
    renderJournal(box, c);
    if (focusId) edit(focusId, at);
  };

  function edit(id, at = null) {
    const c = ctx(), it = items()[find(id)], li = liOf(id);
    if (!it || !li) return;
    if (editing && editing.id === id) { place(editing.ta, at); return; }
    if (editing) commit();
    const ta = document.createElement('textarea');
    ta.className = 'jn-ta';
    ta.rows = 1;
    ta.value = it.text;
    ta.setAttribute('aria-label', 'Line');
    ta.setAttribute('autocapitalize', 'sentences');
    ta.spellcheck = true;
    const md = li.querySelector('.jn-md');
    md.replaceWith(ta);
    editing = { id, ta };
    fit(ta);
    ta.focus({ preventScroll: false });
    place(ta, at);
    c.focused && c.focused();
  }
  const place = (ta, at) => { const p = at == null ? ta.value.length : Math.max(0, Math.min(at, ta.value.length)); ta.setSelectionRange(p, p); };
  function commit() {
    if (!editing) return;
    const { id } = editing, it = items()[find(id)], li = liOf(id);
    editing = null;
    if (it && li) fillItem(li, it, items().length === 1);
  }

  // what's typed
  box.addEventListener('input', (e) => {
    if (!e.target.classList.contains('jn-ta') || !editing) return;
    const it = items()[find(editing.id)];
    if (!it) return;
    ctx().change(true);
    it.text = e.target.value;
    fit(e.target);
    const li = liOf(it.id), t = taskOf(it.text);
    li.classList.toggle('jn-task', !!t);
    ctx().saved();
  });
  box.addEventListener('focusout', (e) => {
    if (!e.target.classList.contains('jn-ta')) return;
    setTimeout(() => { if (editing && editing.ta === e.target && document.activeElement !== e.target) commit(); }, 0);
  });

  box.addEventListener('keydown', (e) => {
    const ta = e.target;
    if (!ta.classList.contains('jn-ta') || !editing) return;
    const list = items(), i = find(editing.id), it = list[i];
    if (!it) return;
    const s = ta.selectionStart, end = ta.selectionEnd, v = ta.value, c = ctx();
    const children = () => { let k = i + 1; while (k < list.length && list[k].indent > it.indent) k++; return k - i - 1; };
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      c.change();
      const next = cycleTask(v);
      it.text = next;
      redraw(it.id, Math.max(0, s + next.length - v.length));
      c.saved();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      c.change();
      const t = taskOf(v);
      if (t && !t.rest.trim() && s >= v.length) { it.text = ''; redraw(it.id, 0); c.saved(); return; }   // an empty task: a plain line
      if (s === 0 && v.length) {            // at the start of a line: a new line above it
        list.splice(i, 0, newItem('', it.indent));
        redraw(it.id, 0);
      } else {
        const rest = v.slice(end);
        it.text = v.slice(0, s);
        let text = rest, at = 0;
        if (t && !t.done && !rest.trim()) { text = t.mark.startsWith('[') ? '[ ] ' : 'TODO '; at = text.length; }   // a task's next line: a task
        const ni = newItem(text, it.indent + (children() && !rest ? 1 : 0));
        list.splice(i + 1, 0, ni);
        redraw(ni.id, at);
      }
      c.saved();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const k = children();
      if (e.shiftKey) { if (it.indent === 0) return; c.change(); for (let j = i; j <= i + k; j++) list[j].indent--; }
      else { const max = i > 0 ? list[i - 1].indent + 1 : 0; if (it.indent >= max) return; c.change(); for (let j = i; j <= i + k; j++) list[j].indent++; }
      redraw(it.id, s);
      c.saved();
    } else if (e.key === 'Backspace' && s === 0 && end === 0) {
      if (it.indent > 0 && !v) { e.preventDefault(); c.change(); it.indent--; redraw(it.id, 0); c.saved(); return; }
      if (i === 0) return;
      e.preventDefault();
      c.change();
      const prev = list[i - 1], at = prev.text.length;
      prev.text += v;
      list.splice(i, 1);
      redraw(prev.id, at);
      c.saved();
    } else if (e.key === 'Delete' && s === v.length && end === s && i + 1 < list.length) {
      e.preventDefault();
      c.change();
      it.text += list[i + 1].text;
      list.splice(i + 1, 1);
      redraw(it.id, s);
      c.saved();
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.altKey && e.shiftKey) {
      e.preventDefault();          // move the line (and the lines under it) up or down
      const k = children(), block = list.slice(i, i + k + 1);
      if (e.key === 'ArrowUp') {
        if (i === 0) return;
        let j = i - 1; while (j > 0 && list[j].indent > it.indent) j--;
        c.change(); list.splice(i, k + 1); list.splice(j, 0, ...block);
      } else {
        const after = i + k + 1;
        if (after >= list.length) return;
        let j = after + 1; while (j < list.length && list[j].indent > list[after].indent) j++;
        c.change(); list.splice(i, k + 1); list.splice(j - k - 1, 0, ...block);
      }
      redraw(it.id, s);
      c.saved();
    } else if (e.key === 'ArrowUp' && !e.shiftKey && v.lastIndexOf('\n', s - 1) === -1 && i > 0) {
      e.preventDefault();
      edit(list[i - 1].id, Math.min(s, list[i - 1].text.length));
    } else if (e.key === 'ArrowDown' && !e.shiftKey && v.indexOf('\n', s) === -1 && i + 1 < list.length) {
      e.preventDefault();
      edit(list[i + 1].id, Math.min(s, list[i + 1].text.length));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      commit();
      ta.blur();
    }
  });

  // pasting several lines: a line each (“- ” and indents kept as indents)
  box.addEventListener('paste', (e) => {
    const ta = e.target;
    if (!ta.classList.contains('jn-ta') || !editing) return;
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (!text.includes('\n')) return;
    e.preventDefault();
    const c = ctx(), list = items(), i = find(editing.id), it = list[i];
    c.change();
    const lines = text.replace(/\r/g, '').split('\n').filter((l, k, a) => l.trim() || (k > 0 && k < a.length - 1));
    const s = ta.selectionStart, v = ta.value, tail = v.slice(ta.selectionEnd);
    const parsed = lines.map((l) => {
      const m = /^(\s*)(?:[-*+]\s+|\d+[.)]\s+)?(.*)$/.exec(l.replace(/\t/g, '  '));
      return { indent: Math.floor(m[1].length / 2), text: m[2] };
    });
    it.text = v.slice(0, s) + parsed[0].text;
    const add = parsed.slice(1).map((p) => newItem(p.text, it.indent + p.indent));
    if (add.length) add[add.length - 1].text += tail; else it.text += tail;
    list.splice(i + 1, 0, ...add);
    const last = add.length ? add[add.length - 1] : it;
    redraw(last.id, last.text.length - tail.length);
    c.saved();
  });

  box.addEventListener('click', (e) => {
    const c = ctx();
    const a = e.target.closest('a');
    if (a && a.classList.contains('jn-page')) { e.preventDefault(); c.openPage(a.dataset.page); return; }
    if (a && a.classList.contains('jn-tag')) { e.preventDefault(); c.searchTag(a.dataset.tag); return; }
    if (a && a.classList.contains('jn-from')) { e.preventDefault(); c.openDay(a.dataset.day); return; }
    if (a) return;                                    // a web link: opens by itself
    if (e.target.closest('.jn-prev')) return c.openDay(addDays(c.note.day, -1));
    if (e.target.closest('.jn-next')) return c.openDay(addDays(c.note.day, 1));
    if (e.target.closest('.jn-go-today')) return c.openDay(c.today());
    const box2 = e.target.closest('.jn-box');
    if (box2) {
      const ci = box2.closest('.jn-ci');
      if (ci) {           // a task from an earlier day: ticked there
        const n = c.all().find((x) => x.id === ci.dataset.note), it = n && itemsOf(n).find((x) => x.id === ci.dataset.item);
        if (it) { it.text = toggleTask(it.text); n.updated = new Date().toISOString(); c.saveOther(n); ci.classList.add('jn-ticked'); box2.setAttribute('aria-pressed', 'true'); }
        return;
      }
      const li = box2.closest('.jn-item'), it = items()[find(li.dataset.id)];
      if (!it) return;
      c.change();
      it.text = toggleTask(it.text);
      if (editing && editing.id === it.id) { editing.ta.value = it.text; } else fillItem(li, it, items().length === 1);
      c.saved();
      return;
    }
    const li = e.target.closest('.jn-item');
    if (li && !e.target.closest('.jn-ta')) { edit(li.dataset.id, null); return; }
    // below the last line: write at its end (or on a new line, if the last one has text)
    if (e.target === box || e.target.classList.contains('jn-items')) {
      const list = items(), last = list[list.length - 1];
      if (last.text.trim()) { c.change(); const ni = newItem('', 0); list.push(ni); redraw(ni.id, 0); c.saved(); } else edit(last.id);
    }
  });
  box.addEventListener('keydown', (e) => {        // Enter on a shown line: edit it
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('jn-md')) { e.preventDefault(); edit(e.target.closest('.jn-item').dataset.id); }
  });
  box.addEventListener('change', (e) => { if (e.target.classList.contains('jn-pick') && e.target.value) ctx().openDay(e.target.value); });

  return {
    /** Start writing: on the first empty line, or at the end of the last one. */
    focusEnd() { const list = items(), last = list[list.length - 1]; edit(last.id); },
    get editing() { return editing; },
  };
}
