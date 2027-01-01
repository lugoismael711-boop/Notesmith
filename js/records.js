// A project's logs: RFIs and submittals (who has each one now, and for how long), and changes (what was asked for, its
// price, and whether it's approved). Each is a document of its own, with a page for notes, photos and files; what the
// logs show is kept in `rec`. Your own list: nothing here is connected to other software. What's said about them, and
// the HTML of the logs, is made here; js/app.js keeps them.
import { esc } from './ui.js';

export const KINDS = {
  rfi: { name: 'RFI', many: 'RFIs', short: 'RFI', ref: 'Drawing or spec', refEg: 'e.g. A-201', eg: 'e.g. Stair landing', done: ['Answered', 'Withdrawn'] },
  submittal: { name: 'Submittal', many: 'submittals', short: 'Sub', ref: 'Spec section', refEg: 'e.g. 26 24 16', eg: 'e.g. Panel schedule', done: ['Approved', 'Approved as noted', 'Rejected', 'Withdrawn'] },
  change: { name: 'Change', many: 'changes', short: 'Change', eg: 'e.g. Extra crane day' },
};
export const AGAIN = 'Revise and resubmit';              // back to whoever makes it: still open
export const isRecord = (n) => !!n && !!KINDS[n.type];
export const isChange = (n) => n.type === 'change';
const line = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const days = (a, b) => Math.round((Date.parse(b + 'T12:00Z') - Date.parse(a + 'T12:00Z')) / 864e5);
const count = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;

/** What's kept about one, whole, whatever a file or an older copy left out. */
export function recOf(n) {
  const r = (n && n.rec) || {}, s = (v) => (typeof v === 'string' ? line(v) : ''), d = (v) => (isDay(v) ? v : '');
  const f = r.from && typeof r.from === 'object' ? { note: s(r.from.note), ai: s(r.from.ai), rec: s(r.from.rec), label: s(r.from.label) } : null;
  return {
    no: s(r.no), ref: s(r.ref), due: d(r.due), done: d(r.done), result: s(r.result), from: f && (f.label || f.note || f.rec) ? f : null,
    moves: (Array.isArray(r.moves) ? r.moves : []).filter((m) => m && m.id && isDay(m.at)).map((m) => ({ id: String(m.id), who: s(m.who), at: m.at, ...(s(m.note) ? { note: s(m.note) } : {}) })).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)),
    asked: d(r.asked), price: typeof r.price === 'number' && Number.isFinite(r.price) ? r.price : null, state: ['approved', 'declined'].includes(r.state) ? r.state : '', decided: d(r.decided),
  };
}
/** Who has it now: { who, at, note }. */
export const holder = (r) => r.moves[r.moves.length - 1] || { who: '', at: '' };
export const isOpen = (n) => { const r = recOf(n); return isChange(n) ? !r.state : !r.done; };
export const isLate = (n, today) => { const r = recOf(n); return !isChange(n) && !r.done && !!r.due && r.due < today; };
/** “RFI 041”, “Sub 22”, “Change 3”; without a number, “RFI”. */
export const label = (n) => [KINDS[n.type].short, recOf(n).no].filter(Boolean).join(' ');

/** The number after the last one of its kind, written the same way (041 → 042, 22.1 → 23, A-7 → A-8). */
export function nextNo(list, type) {
  let best = null;
  for (const n of list) { if (n.type !== type) continue; const m = /^(.*?)(\d+)(?:\.\d+)?$/.exec(recOf(n).no); if (m && (!best || +m[2] > +best[2])) best = m; }
  return best ? best[1] + String(+best[2] + 1).padStart(best[2].length, '0') : type === 'rfi' ? '001' : '1';
}
/** What was typed as a price (“$4,800”, “4.8k”, “-1,200 credit”), as a number; null for nothing, NaN for what isn't one. */
export function readPrice(s) {
  const t = String(s || '').replace(/[\s,$]/g, '').toLowerCase();
  if (!t || /^(tbd|noprice(yet)?|\?|-+)$/.test(t)) return null;
  const m = /^(\()?([-–−]?)(\d+(?:\.\d+)?|\.\d+)(k|m)?(\))?(credit|cr)?$/.exec(t);
  if (!m) return NaN;
  const v = Math.round(+m[3] * (m[4] === 'k' ? 1e3 : m[4] === 'm' ? 1e6 : 1) * 100) / 100;
  return m[1] || m[2] || m[6] ? -v || 0 : v;
}
export const money = (v) => `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** What's not decided yet, and what's approved: { wait, price (how many to price), ok, text }. */
export function totals(changes) {
  let wait = 0, price = 0, priced = 0, ok = 0;
  for (const n of changes) { const r = recOf(n); if (r.state === 'approved') ok += r.price || 0; else if (!r.state) { if (r.price === null) price++; else { wait += r.price; priced++; } } }
  return { wait, price, ok, text: priced && price ? `${money(wait)} + ${price} to price` : price ? `${price} to price` : money(wait) };
}
/** In the order you'd look at them: late first, then yours, then the longest waiting; what's closed after, the latest first. */
export function inOrder(list, today, isMe) {
  const key = (n) => {
    const r = recOf(n), h = holder(r);
    if (isChange(n)) return r.state ? ['2', 9e9 - Date.parse(r.decided || '2000-01-01') / 6e4] : [r.price === null ? '0' : '1', Date.parse(r.asked || today) / 6e4];
    return r.done ? ['3', 9e9 - Date.parse(r.done) / 6e4] : [isLate(n, today) ? '0' : isMe(h.who) ? '1' : '2', Date.parse(r.due && isLate(n, today) ? r.due : h.at || today) / 6e4];
  };
  return list.map((n) => [key(n), n]).sort((a, b) => (a[0][0] < b[0][0] ? -1 : a[0][0] > b[0][0] ? 1 : a[0][1] - b[0][1])).map((x) => x[1]);
}

/** What a row says of one: { title, small, pill, cls, price }. `fmt` writes a day, `isMe` knows your name. */
export function say(n, today, isMe, fmt) {
  const r = recOf(n), h = holder(r), title = line(n.title) || 'No subject yet';
  if (isChange(n)) {
    return { title, no: r.no ? label(n) : '', small: r.from ? r.from.rec ? `From ${r.from.label}` : `Raised at ${r.from.label}` : r.asked && (r.state || r.price !== null) ? `Asked ${fmt(r.asked)}` : '', price: r.price === null ? 'No price yet' : money(r.price),
      pill: r.state === 'approved' ? 'Approved' : r.state === 'declined' ? 'Not going ahead' : r.price === null ? `Asked${r.asked ? ' ' + fmt(r.asked) : ''}` : 'Priced', cls: r.state === 'approved' ? 'ok' : r.state ? 'off' : r.price === null ? 'wait' : 'tan' };
  }
  if (r.done) return { title, no: label(n), small: [`${r.result || 'Closed'} ${fmt(r.done)}`, r.ref].filter(Boolean).join(' · '), pill: 'Closed', cls: /reject/i.test(r.result) ? 'off' : 'ok' };
  const late = isLate(n, today), mine = isMe(h.who), d = h.at ? Math.max(0, days(h.at, today)) : 0;
  return { title, no: label(n), small: [h.note, mine ? 'With you' : h.who ? `With ${h.who}` : 'Nobody has it yet', r.ref, r.due && !late && `due ${fmt(r.due)}`].filter(Boolean).join(' · '),
    pill: (mine ? 'Your turn' : !h.who ? 'Open' : d ? count(d, 'day') : 'Today') + (late ? ' · late' : ''), cls: late ? 'wait' : mine ? 'blue' : 'tan' };
}
const row = (n, s) => `<li><button type="button" class="pp-r rl-r" data-do="record" data-note="${esc(n.id)}"><span class="pp-g"><span class="pp-t">${s.no ? `<b class="rl-no">${esc(s.no)}</b> ` : ''}${esc(s.title)}</span>${s.small ? `<small>${esc(s.small)}</small>` : ''}</span>
  <span class="rl-e">${s.price ? `<span class="rl-p">${esc(s.price)}</span>` : ''}<span class="rl-pill ${s.cls}">${esc(s.pill)}</span></span></button></li>`;

/** The cards on a project's page. `list`: the project's records; `all`: which cards show everything. */
export function cards(list, { all, today, isMe, fmt }) {
  const asks = inOrder(list.filter((n) => !isChange(n)), today, isMe), changes = inOrder(list.filter(isChange), today, isMe), out = [];
  const head = (id, title, badge, kind) => `<section class="pp-c" data-card="${id}" aria-label="${esc(title)}"><h2>${esc(title)}${badge}<button type="button" class="pp-l" data-do="record-new:${kind}" aria-haspopup="${kind ? 'dialog' : 'menu'}">＋ Add</button></h2>`;
  const foot = (id, l, shown) => `<div class="rl-f">${l.length > shown || all.has(id) ? `<button type="button" class="pp-l" data-do="all:${id}">${all.has(id) ? 'Show less' : `All ${l.length}`}</button>` : ''}<button type="button" class="pp-l" data-do="record-copy:${id}" title="To paste in Excel, Word or an email">⧉ Copy the log</button></div>`;
  if (!list.length) return [`<section class="pp-c" data-card="asks" aria-label="RFIs, submittals and changes"><h2>RFIs, submittals and changes</h2><p class="pp-none">Keep your own list: who has each one, for how long, and what extra work costs.</p>
    <div class="rl-start">${Object.entries(KINDS).map(([k, v]) => `<button type="button" data-do="record-new:${k}">＋ ${v.name}</button>`).join('')}</div></section>`];
  const open = asks.filter(isOpen), late = open.filter((n) => isLate(n, today)).length;
  const l1 = all.has('asks') ? asks : open.slice(0, 5);
  out.push(head('asks', 'RFIs and submittals', `${open.length ? ` <span class="jn-count">${open.length}</span>` : ''}${late ? ` <span class="my-late">${late} late</span>` : ''}`, '') +
    (l1.length ? `<ul role="list">${l1.map((n) => row(n, say(n, today, isMe, fmt))).join('')}</ul>` : `<p class="pp-none">${asks.length ? 'Nothing waiting for an answer.' : 'None yet.'}</p>`) + (asks.length ? foot('asks', asks, l1.length) : '') + '</section>');
  const t = totals(changes), live = changes.filter(isOpen), l2 = all.has('changes') ? changes : [...live, ...changes.filter((n) => !isOpen(n))].slice(0, Math.max(5, Math.min(live.length, 8)));
  out.push(head('changes', 'Changes', live.length ? ` <span class="jn-count">${live.length}</span>` : '', 'change') +
    (l2.length ? `<ul role="list">${l2.map((n) => row(n, say(n, today, isMe, fmt))).join('')}</ul><div class="rl-tot"><span>Not approved yet</span><b>${esc(t.text)}</b></div>${t.ok ? `<div class="rl-tot ok"><span>Approved</span><b>${esc(money(t.ok))}</b></div>` : ''}` : '<p class="pp-none">When extra work comes up, write it down here with a price.</p>') +
    (changes.length ? foot('changes', changes, l2.length) : '') + '</section>');
  return out;
}

/** A log to paste in Excel, Word or an email: { html, text }. */
export function logTable(list, name, which, { today, me, isMe, fmt }) {
  const change = which === 'changes', l = inOrder(list.filter((n) => isChange(n) === change), today, isMe), who = (w) => (isMe(w) ? me || w : w);
  const head = change ? ['No.', 'Change', 'From', 'Asked', 'Price', 'Status', 'Decided'] : ['No.', 'Subject', 'Drawing or spec', 'With', 'Since', 'Days', 'Due', 'Status', 'Closed'];
  const rows = l.map((n) => { const r = recOf(n), h = holder(r), s = say(n, today, isMe, fmt);
    return change ? [r.no, s.title, r.from ? r.from.label : '', fmt(r.asked), r.price === null ? '' : money(r.price), r.state ? s.pill : r.price === null ? 'To price' : 'Priced', fmt(r.decided)]
      : [label(n), s.title, r.ref, r.done ? '' : who(h.who), r.done ? '' : fmt(h.at), r.done || !h.at ? '' : String(Math.max(0, days(h.at, today))), fmt(r.due), r.done ? r.result || 'Closed' : isLate(n, today) ? 'Late' : 'Open', fmt(r.done)]; });
  const t = totals(l), foot = change ? [['', 'Not approved yet', '', '', t.text, '', ''], ['', 'Approved', '', '', money(t.ok), '', '']] : [];
  const cell = (c, tag) => `<${tag} style="border:1px solid #bbb;padding:4px 8px;text-align:left;vertical-align:top;mso-number-format:'\\@'">${esc(c)}</${tag}>`, title = `${name}: ${change ? 'changes' : 'RFIs and submittals'}, ${fmt(today)}`;
  return { html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt"><p style="margin:0 0 6pt"><b>${esc(title)}</b></p><table style="border-collapse:collapse"><tr>${head.map((c) => cell(c, 'th')).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}${foot.map((r) => `<tr>${r.map((c) => cell(c, 'th')).join('')}</tr>`).join('')}</table></div>`,
    text: [title, head.join('\t'), ...rows.map((r) => r.join('\t')), ...foot.map((r) => r.join('\t'))].join('\n') };
}
/** What one is, line by line: for its page, and when its page is exported. [[what, value]] */
export function facts(n, { today, isMe, fmt }) {
  const r = recOf(n), h = holder(r);
  return (isChange(n) ? [['Status', { approved: `Approved${r.decided ? ' ' + fmt(r.decided) : ''}`, declined: `Not going ahead${r.decided ? ', ' + fmt(r.decided) : ''}` }[r.state] || (r.price === null ? 'To price' : 'Priced, not approved yet')], ['Price', r.price === null ? 'No price yet' : money(r.price)], ['Asked', fmt(r.asked)]]
    : [r.done ? ['Closed', `${r.result || 'Closed'} ${fmt(r.done)}`] : ['With', `${isMe(h.who) ? 'You' : h.who || 'Nobody yet'}${h.at ? `, since ${fmt(h.at)}` : ''}${h.note ? ` (${h.note})` : ''}`], ['Answer due', r.due ? fmt(r.due) + (isLate(n, today) ? ', late' : '') : ''], [KINDS[n.type].ref, r.ref]])
    .concat([[isChange(n) || !r.from || !r.from.rec ? 'Raised at' : 'From', r.from ? r.from.label : '']]).filter((x) => x[1]);
}
/** Where it's been, the latest first: [“Dec 12 · Dana Cole”]. */
export const history = (r, isMe, fmt) => [...(r.done ? [`${fmt(r.done)} · ${r.result || 'Closed'}`] : []), ...[...r.moves].reverse().map((m) => `${fmt(m.at)} · ${[m.note, m.who ? (isMe(m.who) ? 'You' : m.who) : 'Nobody'].filter(Boolean).join(', ')}`)];
