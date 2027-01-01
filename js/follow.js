// A follow-up email to someone with open action items: its words, the same words laid out for Outlook,
// and the links that open a new email with them on a phone or tablet. (The list it starts from is in js/app.js.)

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const line = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');

/** The addresses in what was typed (“a@x.com; b@y.com”). */
export const addresses = (s) => String(s || '').split(/[;,\s]+/).filter(Boolean);
/** “Tom Reed”, “Tom Reed and Dana Cole”, “Tom Reed, Dana Cole and 2 more”. */
export const names = (l) => (l.length < 2 ? l[0] || '' : l.length === 2 ? l.join(' and ') : `${l.slice(0, 2).join(', ')} and ${l.length - 2} more`);
/** Is it an address, or a few? */
export const isEmail = (s) => { const l = addresses(s); return l.length > 0 && l.every((x) => /^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&.]+$/.test(x)); };
/** How many days late (0: not). */
export const daysLate = (due, today) => (isDay(due) && due < today ? Math.round((Date.parse(today + 'T12:00Z') - Date.parse(due + 'T12:00Z')) / 864e5) : 0);
/** A day as 12/18, with its year when it's far off. */
export function shortDay(iso, today) {
  if (!isDay(iso)) return String(iso || '');
  const [y, m, d] = iso.split('-').map(Number), far = Math.abs(Date.parse(today + 'T12:00Z') - Date.parse(iso + 'T12:00Z')) > 183 * 864e5;
  return `${m}/${d}${far ? '/' + String(y).slice(2) : ''}`;
}
/** “ (was due 12/18)” after an item. */
export function targetWords(due, today) {
  const t = line(due);
  if (!t || /^(tbd|tba|n\/?a|-+)$/i.test(t)) return '';
  if (!isDay(t)) return /^asap\b/i.test(t) ? ` (${t})` : ` (target: ${t})`;
  return t === today ? ' (due today)' : ` (${t < today ? 'was due' : 'due'} ${shortDay(t, today)})`;
}

/** The items by project, in the order given: [[project, items]]. */
function byProject(items) {
  const g = new Map();
  for (const x of items) { const p = line(x.project); (g.get(p) || g.set(p, []).get(p)).push(x); }
  return [...g];
}
/** “Open items: Maple St, Pier 9”. */
export function followSubject(items) {
  const p = byProject(items).map(([x]) => x).filter(Boolean);
  return 'Open items' + (p.length ? ': ' + (p.length > 3 ? `${p.slice(0, 2).join(', ')} and ${p.length - 2} more` : p.join(', ')) : '');
}
/** The email: `hi` is who it's to, and each item { num, text, due, project }. */
export function followText(hi, items, today) {
  const one = items.length === 1, late = items.some((x) => daysLate(x.due, today));
  const list = byProject(items).map(([p, l]) => [...(p ? [p] : []), ...l.map((x) => `• ${[x.num, line(x.text)].filter(Boolean).join(' ')}${targetWords(x.due, today)}`)].join('\n'));
  return [`Hi${hi ? ' ' + line(hi) : ''},`, one ? 'This is still open on your side:' : 'These are still open on your side:', ...list,
    one ? `Please send me an update${late ? ', with the date it will be done' : ', and let me know if it will be late'}.` : 'Please send me an update on each, with a date for anything that will be late.', 'Thank you'].join('\n\n');
}
/** The same words as Outlook lays them out: bullets as a list, and the projects above them in bold. */
export function followHTML(text) {
  const out = [], rows = String(text || '').replace(/\r/g, '').split('\n'), dot = (s) => /^\s*[•\-*]\s+/.test(s || '');
  let para = [], list = [];
  const flush = () => {
    if (para.length) out.push(`<p style="margin:0 0 10pt">${para.join('<br>')}</p>`);
    if (list.length) out.push(`<ul style="margin:0 0 10pt">${list.map((x) => `<li>${x}</li>`).join('')}</ul>`);
    para = []; list = [];
  };
  rows.forEach((r, i) => {
    if (!r.trim()) return flush();
    if (dot(r)) { if (para.length) flush(); list.push(esc(r.replace(/^\s*[•\-*]\s+/, '').trim())); return; }
    if (list.length) flush();
    if (dot(rows[i + 1])) { flush(); out.push(`<p style="margin:0 0 2pt"><b>${esc(r.trim())}</b></p>`); } else para.push(esc(r.trim()));
  });
  flush();
  return `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${out.join('\n')}</div>`;
}
/** A link that opens a new email, filled in: in the Outlook app, or in whatever app the device uses for email. */
export function mailLink(app, { to, subject, text }) {
  const e = encodeURIComponent, q = `subject=${e(subject)}&body=${e(String(text).replace(/\r?\n/g, '\r\n'))}`, l = addresses(to);
  return app === 'outlook' ? `ms-outlook://compose?${l.length ? `to=${e(l.join(';'))}&` : ''}${q}` : `mailto:${l.map((x) => e(x).replace(/%40/g, '@')).join(',')}?${q}`;
}
