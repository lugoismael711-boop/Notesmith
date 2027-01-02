// Running a meeting: one topic at a time, with its open items, and big buttons for what you need to catch. The notes
// are the page's own (only the topic's part of it shows), so writing with the Pencil, photos and sound work as they
// always do. What's shown around them is made here; js/app.js keeps it.
import { esc } from './ui.js';

/** “24 min in”, “1 h 5 min in”. */
export function clock(from, to = Date.now()) {
  const m = Math.max(0, Math.floor((to - Date.parse(from)) / 6e4)), h = Math.floor(m / 60);
  return m < 1 ? 'Just started' : h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}
const many = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
/** An item: a box to close it, and its words (a tap opens everything on it). `place`: which topic it's under can be picked. */
const item = (x, place) => `<li class="rn-i${x.done ? ' done' : ''}${x.late ? ' late' : ''}" data-ai="${esc(x.id)}"><button type="button" class="rn-check" aria-pressed="${x.done}" aria-label="Closed: ${esc(x.num)}">✓</button>
  <button type="button" class="rn-open" aria-label="Open ${esc(x.num)}"><span class="rn-t"><b>${esc(x.num)}</b> ${esc(x.text)}</span><small>${[x.owner ? esc(x.owner) : '<b class="rn-no">Nobody yet</b>', x.due ? `<span class="rn-due">${esc(x.due)}</span>` : '', x.hold ? 'On hold' : ''].filter(Boolean).join(' · ')}</small>${x.note ? `<small class="rn-note">${esc(x.note)}</small>` : ''}</button>
  ${place ? `<button type="button" class="rn-place" aria-haspopup="menu" aria-label="Topic of ${esc(x.num)}">${x.topic ? esc(x.topic) : 'Topic'} ▾</button>` : ''}</li>`;
const list = (title, l, place = false) => (l.length ? `<section class="rn-l"><h2>${esc(title)}</h2><ul role="list">${l.map((x) => item(x, place)).join('')}</ul></section>` : '');

/** What's above the notes: { step: 'start', 'topic' or 'end', k, of, clock, head, old, fresh, … }. */
export function topHTML(d) {
  const open = d.old.filter((x) => !x.done).length, where = d.step === 'start' ? 'Before you start' : d.step === 'end' ? 'Wrap up' : `Topic ${d.k} of ${d.of}`;
  const bar = `<div class="rn-p"><button type="button" class="rn-jump" aria-haspopup="menu">${esc(where)} ▾</button><span class="rn-clock">${esc(d.clock)}</span></div>
    <div class="rn-bar" aria-hidden="true">${d.steps.map((s) => `<i class="${s}"></i>`).join('')}</div><h1>${esc(d.head)}</h1>`;
  if (d.step === 'start') return `${bar}<section class="rn-l"><h2>Who’s here</h2>${d.people.length ? `<div class="rn-who">${d.people.map((p, i) => `<button type="button" class="mt-person mt-at ${p.at || 'unmarked'}" data-att="${i}">${esc(p.name)}${p.company ? ` <i>(${esc(p.company)})</i>` : ''}<span class="mt-mark">${esc(p.said)}</span></button>`).join('')}</div>
      <div class="rn-acts">${d.people.some((p) => !p.at) ? '<button type="button" class="rn-all">✓ Mark the rest present</button>' : ''}<button type="button" class="rn-people">＋ Add someone…</button></div>` : '<div class="rn-acts"><button type="button" class="rn-people">＋ Add who’s here…</button></div>'}</section>
    ${list(`${many(open, 'open item')} from earlier meetings`, d.old, d.of > 0)}${d.old.length && d.of ? '<p class="rn-hint">Put an item under its topic, and it comes up when you get there.</p>' : ''}${list('New', d.fresh, d.of > 0)}`;
  if (d.step === 'end') return `${bar}${list('New action items', d.fresh) || '<p class="rn-hint">No new action items.</p>'}<p class="rn-sum">${esc(d.sum)}</p>
    <section class="rn-l"><h2>Next meeting</h2><div class="rn-acts"><input type="datetime-local" class="info-input rn-next" value="${esc(d.next)}" aria-label="Next meeting">${d.usual ? `<button type="button" class="rn-usual">${esc(d.usual)}</button>` : ''}</div></section>`;
  return `${bar}${list(`${many(open, 'open item')} from last time`, d.old)}${list('New', d.fresh)}<div class="rn-nh"><h2>Notes</h2>${d.past ? `<button type="button" class="rn-past" aria-expanded="${d.down}">Earlier notes ${d.down ? '▴' : '▾'}</button>` : ''}${d.photo ? '<button type="button" class="rn-photo">📷 Photo</button>' : ''}</div>`;
}
/** The buttons under them. */
export const navHTML = (d) => `<button type="button" class="rn-go" data-run="prev" ${d.prev ? '' : 'disabled'} aria-label="Back${d.prev ? ': ' + esc(d.prev) : ''}"><span>‹</span><em>${esc(d.prev)}</em></button>
  <div class="rn-big">${d.step === 'end' ? '' : `<button type="button" data-run="item">＋ Action item</button>${d.step === 'topic' ? '<button type="button" data-run="decision">＋ Decision</button><button type="button" data-run="note">＋ Note</button>' : ''}`}</div>
  ${d.step === 'end' ? '<button type="button" class="rn-go p" data-run="finish"><em>✓ Finish</em></button>' : `<button type="button" class="rn-go p" data-run="next" aria-label="Next: ${esc(d.next)}"><em>${esc(d.next)}</em><span>›</span></button>`}`;

/** The box that comes up to write an action item or a decision in. */
export const addHTML = (d) => `<div class="rn-a" role="dialog" aria-label="${d.kind === 'item' ? 'New action item' : 'Decision'}"><div class="rn-ah"><b>${d.kind === 'item' ? 'New action item' : 'Decision'}</b><span>${esc(d.head)}</span><button type="button" class="rn-x" aria-label="Close">✕</button></div>
  <textarea class="rn-text" rows="2" placeholder="${d.kind === 'item' ? 'What needs to be done' : 'What was decided'}" aria-label="${d.kind === 'item' ? 'What needs to be done' : 'What was decided'}" autocapitalize="sentences"></textarea>
  ${d.kind === 'item' ? '' : '<div class="rn-by">Who approved it</div>'}<div class="rp-chips rn-own" role="group" aria-label="${d.kind === 'item' ? 'Responsible' : 'Who approved it'}">${d.people.map((p) => `<button type="button" class="rp-chip" data-own="${esc(p)}" aria-pressed="false">${esc(p)}</button>`).join('')}</div>
  ${d.kind === 'item' ? `
  <div class="rp-chips rn-dues" role="group" aria-label="Target">${d.dues.map(([l, v]) => `<button type="button" class="rp-chip" data-due="${esc(v)}" aria-pressed="false">${esc(l)}</button>`).join('')}<label class="rp-chip rn-date">📅 <span>Date…</span><input type="date" aria-label="Target: a date"></label></div>` : ''}
  <div class="rn-af"><button type="button" class="rn-x">Cancel</button><button type="button" class="p rn-add">Add</button></div></div>`;
