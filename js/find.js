// Search: the lines your words are on, in every meeting, action item, note, page and day, the latest first.
// What each document says is gathered in js/app.js (its passages); which ones match, and how they're shown, is here.
import { esc } from './ui.js';

/** What was typed, as words and "exact phrases": all of them have to be there. */
export const wordsOf = (q) => [...String(q).toLowerCase().replace(/\[\[|\]\]/g, '"').matchAll(/["“”]([^"“”]+)["“”]|(\S+)/g)].map((m) => (m[1] || m[2]).replace(/["“”]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);

/** What can be shown on its own: [id, name, is a passage of it]. */
export const KINDS = [
  ['meet', 'Meetings', (p, d) => d.meeting], ['item', 'Action items', (p) => p.kind === 'item'], ['note', 'Notes & pages', (p, d) => !d.meeting && !d.record && p.kind !== 'file' && p.kind !== 'said'],
  ['file', 'Photos & files', (p) => p.kind === 'file'], ['said', 'Recordings', (p) => p.kind === 'said'], ['log', 'RFIs, submittals & changes', (p, d) => d.record],
];

/**
 * The documents with every word, the latest first (one with exactly that name before them, and those with the words on different lines after), each with its lines that have them.
 * `docs`: [{ id, title, project, at, meeting, record, passages: [{ text, ctx, label, kind, key, weak, at }] }]. A line's other words can be in
 * what it's under (`ctx`: its topic, who has it) or in its document's name. `key`: the same thing at another meeting (an item carried over) is shown once,
 * as it is at the latest one; `weak`: only when there's nothing else (who came).
 */
export function find(docs, words, kind = '') {
  const low = (s) => String(s || '').toLowerCase().replace(/\u00a0/g, ' '), q = words.join(' '), seen = new Set(), out = [];
  const only = (KINDS.find((k) => k[0] === kind) || [])[2];
  for (const d of [...docs].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))) {
    const title = low(d.title), named = words.every((w) => title.includes(w)), about = `${title} ${low(d.project)}`, strong = [], weak = [], some = [];
    const left = new Set(words.filter((w) => !about.includes(w)));
    for (const p of d.passages) {
      const t = p.low ?? (p.low = low(p.text)), here = words.filter((w) => t.includes(w));
      if (!here.length) continue;
      const all = here.length === words.length || (!named && words.every((w) => t.includes(w) || low(p.ctx).includes(w) || title.includes(w)));
      if (p.key) { const k = p.key + '|' + t; if (seen.has(k)) continue; if (all) seen.add(k); }
      if (all) (p.weak ? weak : strong).push(p); else if (!p.weak) { for (const w of here) left.delete(w); some.push([here.length, p]); }
    }
    let hits = strong.length ? strong : weak, part = false;
    if (!hits.length && !named && !left.size) { hits = some.sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]); part = true; }      // its words are on different lines
    const count = {};
    for (const [id, , is] of KINDS) count[id] = hits.filter((p) => is(p, d)).length || (named && !hits.length && is({ kind: 'name' }, d) ? 1 : 0);
    if (only) hits = hits.filter((p) => only(p, d));
    if (hits.length || (named && (!only || only({ kind: 'name' }, d)))) out.push({ d, hits, part, count, first: title === q });
    else if (Object.values(count).some(Boolean)) out.push({ d, hits: [], count, skip: true });
  }
  const sum = Object.fromEntries(KINDS.map(([id]) => [id, out.reduce((k, x) => k + x.count[id], 0)])), shown = out.filter((x) => !x.skip);
  const first = shown.filter((x) => x.first), full = shown.filter((x) => !x.first && !x.part), part = shown.filter((x) => !x.first && x.part);
  return { groups: [...first, ...full, ...part], part: part.length, sum, lines: shown.reduce((k, x) => k + x.hits.length, 0) };
}

const stem = (t) => { const b = String(t).replace(/\s+/g, ' ').trim(); return /[^s]s$/i.test(b) && b.length > 4 ? b.slice(0, -1) : b; };      // Boilers: boiler, boilers
/** Finds a name, or any of several for the same thing, as whole words: one of them or many. */
export const nameRE = (names) => new RegExp(`(^|[^\\p{L}\\p{N}])(?:${names.map((n) => stem(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|')})(?:s|es|['’]s)?(?![\\p{L}\\p{N}])`, 'iu');
/**
 * Every line that says one of `names`, or links to it, with the lines under it; and what was said under a topic with that name.
 * `skip(doc id, passage)`: what's shown elsewhere. → as find() gives, and `words` to mark.
 */
export function mentions(docs, names, { kind = '', skip = () => false } = {}) {
  const re = nameRE(names), links = new Set(names.map((n) => n.toLowerCase())), seen = new Set(), out = [], only = (KINDS.find((k) => k[0] === kind) || [])[2];
  for (const d of [...docs].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))) {
    const all = [], topics = new Set();
    let under = null;
    for (const p of d.passages) {
      if (p.weak || p.kind === 'said') continue;      // (what was said is found by searching: here, it's what was written)
      if (p.topic) { under = null; if (re.test(p.text)) topics.add(p.at.blk); continue; }
      const same = under && p.lvl !== undefined && p.lvl > under.lvl && (p.at && p.at.blk) === under.blk;
      const yes = re.test(p.text) || (p.owner && re.test(p.owner)) || (p.to && p.to.some((x) => links.has(x))) || (p.at && p.at.blk && p.lvl !== undefined && topics.has(p.at.blk));
      if (!same) under = yes && p.lvl !== undefined ? { lvl: p.lvl, blk: p.at && p.at.blk } : null;
      if ((!yes && !same) || skip(d.id, p)) continue;
      if (p.key) { const k = p.key + '|' + p.text.toLowerCase(); if (seen.has(k)) continue; seen.add(k); }
      all.push(same ? { ...p, sub: p.lvl - under.lvl, label: '' } : p);
    }
    const named = re.test(d.title), count = Object.fromEntries(KINDS.map(([id, , is]) => [id, all.filter((p) => is(p, d)).length || (named && !all.length && is({ kind: 'name' }, d) ? 1 : 0)]));
    const hits = only ? all.filter((p) => only(p, d)) : all;
    if (hits.length || (named && !all.length && (!only || only({ kind: 'name' }, d)))) out.push({ d, hits, count }); else if (Object.values(count).some(Boolean)) out.push({ d, hits: [], count, skip: true });
  }
  const groups = out.filter((x) => !x.skip);
  return { groups, sum: Object.fromEntries(KINDS.map(([id]) => [id, out.reduce((k, x) => k + x.count[id], 0)])), lines: groups.reduce((k, x) => k + (x.hits.length || 1), 0), words: names.map((n) => stem(n).toLowerCase()) };
}

/** Text with the words marked (escaped). */
export function mark(text, words) {
  const s = String(text), l = s.toLowerCase(), spans = [];
  if (l.length !== s.length) return esc(s);
  for (const w of words) for (let i = l.indexOf(w); i >= 0; i = l.indexOf(w, i + w.length)) spans.push([i, i + w.length]);
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let out = '', at = 0;
  for (const [a, b] of spans) { if (b <= at) continue; const from = Math.max(a, at); out += esc(s.slice(at, from)) + `<mark>${esc(s.slice(from, b))}</mark>`; at = b; }
  return out + esc(s.slice(at));
}
/** A long line, cut to the part with the first of the words. */
export function around(text, words, room = 150) {
  const s = String(text).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(), l = s.toLowerCase(), at = Math.min(...words.map((w) => l.indexOf(w)).filter((i) => i >= 0));
  if (s.length <= room || !Number.isFinite(at) || at < room * 0.6) return s;
  const from = s.indexOf(' ', at - 50) + 1;
  return '…' + s.slice(from > 0 && from <= at ? from : at);
}

/** The list: [html, what each row opens ({ id, at })]. `open`: documents showing all their lines; `max`: how many documents. */
export function listHTML(groups, words, { open = new Set(), max = 40, lines = 4 } = {}) {
  const rows = [], row = (to, cls, body, attr = '') => `<li class="qs-i ${cls}" role="option" data-i="${rows.push(to) - 1}"${attr}>${body}</li>`;
  let apart = false;
  const html = groups.slice(0, max).map(({ d, hits, part, first }, i) => {
    const all = open.has(d.id), l = all ? hits : hits.slice(0, hits.length === lines + 1 ? lines + 1 : lines), rest = hits.length - l.length;
    const say = part && !first && !apart && i ? '<li class="qs-sep">The words are in these too, on different lines</li>' : '';
    apart = apart || (part && !first);
    return say + row({ id: d.id, at: null }, 'qs-doc', `<span class="qs-ic" aria-hidden="true">${d.icon}</span><span class="qs-t">${mark(d.title, words)}</span><span class="qs-w">${esc(d.small)}</span>`) +
      l.map((p) => row({ id: d.id, at: p.at }, `qs-line${p.done ? ' qs-done' : ''}`, `${p.sub ? `<span class="qs-sub" style="--sub:${p.sub}" aria-hidden="true">•</span>` : ''}<span class="qs-t">${p.pre ? `<b class="qs-no">${esc(p.pre)}</b> ` : ''}${mark(around(p.text, words), words)}</span>${p.label ? `<span class="qs-w">${part ? '' : mark(p.label, words)}</span>` : ''}`)).join('') +
      (rest > 0 ? row({ more: d.id }, 'qs-more', `<span class="qs-t">${rest} more in this one</span>`) : '');
  }).join('');
  return [html + (groups.length > max ? row({ more: '' }, 'qs-more', `<span class="qs-t">Show ${Math.min(groups.length - max, 40)} more documents</span>`) : ''), rows];
}
export const chipsHTML = (sum, kind) => { const on = KINDS.filter(([id]) => sum[id] || id === kind); return on.length < 2 && !kind ? '' : [['', 'All'], ...on].map(([id, name]) => `<button type="button" class="qs-k" data-kind="${id}" aria-pressed="${id === kind}">${esc(name)}${id ? ` <i>${sum[id]}</i>` : ''}</button>`).join(''); };
