// A meeting's action items as cards, in columns, like a Planner board (on a phone or in the side pane: one list, like To Do).
// This only sorts and draws them. The items, and what a tap or a drag does, are app.js's.

import { esc } from './ui.js';

/** What the columns can be. */
export const GROUPS = { status: 'Status', person: 'Person', target: 'Target' };

const key = (s) => String(s || '').trim().toLowerCase();
/** “Maria Lopez” is ML, “ACME” is AC. */
export function initials(name) {
  const w = String(name || '').replace(/\([^)]*\)/g, ' ').split(/[\s.\-/]+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
  if (!w.length) return '?';
  return (w.length > 1 ? [...w[0]][0] + [...w[w.length - 1]][0] : [...w[0]].slice(0, 2).join('')).toUpperCase();
}
/** The same person is always the same color. */
export function tint(name) { let h = 0; for (const c of key(name)) h = (h * 31 + c.codePointAt(0)) % 9973; return h % 8; }
export const avatar = (name) => `<span class="ac-av t${tint(name)}" aria-hidden="true">${esc(initials(name))}</span>`;

const ISO = /^\d{4}-\d\d-\d\d$/;
/** A target's column: late, in the next 7 days (ASAP too), later, or no set date. `week` is the day a week from `today`. */
function when(x, today, week) {
  const d = x.a.due || '';
  if (/^asap\b/i.test(d)) return 'week';
  if (!ISO.test(d)) return 'none';
  return d < today ? 'late' : d <= week ? 'week' : 'later';
}

/**
 * The columns: [{ key, title, name (a person's), items, add (items can be added there), none }].
 * `items` are { a, num, parties, … } in the meeting's order. What's closed is a column of its own, the last.
 */
export function columns(items, by, { today = '', week = '', me = () => false } = {}) {
  const shut = { key: 'closed', title: 'Closed', items: items.filter((x) => x.a.status === 'closed'), none: 'Nothing closed yet' };
  const live = items.filter((x) => x.a.status !== 'closed');
  if (by === 'person') {
    const g = new Map();
    for (const x of live) for (const p of x.parties) { if (!g.has(key(p))) g.set(key(p), { key: 'p:' + key(p), title: p, name: p, items: [], add: true }); const c = g.get(key(p)); if (!c.items.includes(x)) c.items.push(x); }
    return [{ key: 'none', title: 'No one yet', items: live.filter((x) => !x.parties.length), add: true, none: 'Everything has someone' },
      ...[...g.values()].sort((a, b) => me(b.name) - me(a.name) || a.title.localeCompare(b.title)), shut];
  }
  if (by === 'target') {
    const of = (k) => live.filter((x) => when(x, today, week) === k).map((x, i) => [ISO.test(x.a.due) ? x.a.due : '', i, x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map((t) => t[2]);
    return [{ key: 'late', title: 'Late', items: of('late') }, { key: 'week', title: 'Next 7 days', items: of('week') }, { key: 'later', title: 'Later', items: of('later') }].filter((c) => c.items.length)
      .concat({ key: 'none', title: 'No set date', items: of('none'), add: true, none: 'Everything has a date' }, shut);
  }
  return [{ key: 'open', title: 'Open', items: live.filter((x) => x.a.status !== 'hold'), add: true, none: 'Nothing open' },
    { key: 'hold', title: 'On hold', items: live.filter((x) => x.a.status === 'hold'), none: 'Nothing on hold' }, shut];
}

/** What a card becomes, dropped on another column (`name`: whose it is): changes `a` (its status through `set`); false if nothing would change, or can't. */
export function moveTo(a, parties, by, from, to, name, set) {
  if (from === to) return false;
  if (to === 'closed') { set(a, 'closed'); return true; }
  const back = from === 'closed';
  if (by === 'status') { set(a, to); return true; }
  if (by === 'person') {
    if (back) set(a, 'open');
    if (!name) a.owner = back ? '' : parties.filter((p) => 'p:' + key(p) !== from).join(', ');
    else if (back) { if (!parties.some((p) => key(p) === key(name))) a.owner = name; }
    else {                                             // from one person to another; the others on it stay
      const list = from === 'none' ? [name] : parties.map((p) => ('p:' + key(p) === from ? name : p));
      a.owner = list.filter((p, i) => list.findIndex((q) => key(q) === key(p)) === i).join(', ');
    }
    return true;
  }
  if (back) { set(a, 'open'); return true; }            // it goes where its target says
  if (to === 'none') { a.due = ''; return true; }
  return false;                                        // a day has to be picked, on the card
}

/** One card. */
function cardHTML(x, by, col) {
  const a = x.a, tags = [x.from ? `<span class="ac-tag from" title="From meeting #${x.from}, still open">From #${x.from}</span>` : '', a.status === 'hold' && by !== 'status' ? '<span class="ac-tag hold">On hold</span>' : ''].join('');
  // in a person's column, who else is on it
  const own = by === 'person' && col.key !== 'closed', ps = own && col.name ? x.parties.filter((p) => key(p) !== key(col.name)) : x.parties;
  const who = ps.length ? `<span class="ac-who">${ps.slice(0, 3).map(avatar).join('')}<span class="ac-names">${own ? 'with ' : ''}${esc(ps.length > 3 ? `${ps.slice(0, 2).join(', ')} +${ps.length - 2}` : ps.join(', '))}</span></span>` : own ? '' : '<span class="ac-who none">No one yet</span>';
  const bits = [x.clips ? `<span title="${x.clips} attached">📎 ${x.clips}</span>` : '', x.notes ? `<span title="${x.notes} note${x.notes > 1 ? 's' : ''}">💬 ${x.notes}</span>` : ''].join('');
  return `<article class="ac-card ${a.status} ${x.late ? 'late' : ''}" data-ai="${esc(a.id)}">
    <button type="button" class="ai-check" aria-pressed="${a.status === 'closed'}" aria-label="${a.status === 'closed' ? 'Closed' : 'Close'} ${esc(x.num)}" title="${a.status === 'closed' ? 'Open it again' : 'Close it'}">✓</button>
    <button type="button" class="ac-open"><span class="ac-top"><span class="ac-num">${esc(x.num)}</span>${tags}</span><span class="ac-text">${esc(a.text.trim() || 'No words yet')}</span>${x.next ? `<span class="ac-next"><b>Next:</b> ${esc(x.next)}</span>` : ''}
      ${who || x.due || bits ? `<span class="ac-foot">${who}${x.due ? `<span class="ac-due">${esc(x.due)}</span>` : ''}${bits ? `<span class="ac-bits">${bits}</span>` : ''}</span>` : ''}</button>
  </article>`;
}

/** The board. `shut(key)`: a column folded up where they're in one list; `im`: the fields' inputmode; `still`: it only reads. */
export function boardHTML(cols, by, { shut = () => false, im = 'text', still = false } = {}) {
  return `<div class="ac-board" data-by="${by}">${cols.map((c) => {
    const late = c.key === 'late' || c.key === 'closed' ? 0 : c.items.filter((x) => x.late).length, folded = shut(c.key);
    return `<section class="ac-col ${folded ? 'shut' : ''}" data-col="${esc(c.key)}" ${c.name ? `data-name="${esc(c.name)}"` : ''} aria-label="${esc(c.title)}">
      <button type="button" class="ac-h" aria-expanded="${!folded}"><span class="ac-arrow">${folded ? '▸' : '▾'}</span>${c.name ? avatar(c.name) : ''}<b>${esc(c.title)}</b><span class="ac-n">${c.items.length}</span>${late ? `<span class="ac-late">${late} late</span>` : ''}</button>
      <div class="ac-list">${c.items.map((x) => cardHTML(x, by, c)).join('') || `<p class="ac-none">${esc(c.none || '')}</p>`}</div>
      ${c.add && !still ? `<textarea class="ac-new" rows="1" placeholder="＋ ${c.name ? `Add for ${esc(c.name)}` : 'Add an item'}" inputmode="${im}" enterkeyhint="enter" aria-label="Add an action item${c.name ? ' for ' + esc(c.name) : ''}"></textarea>` : ''}
    </section>`;
  }).join('')}</div>`;
}
