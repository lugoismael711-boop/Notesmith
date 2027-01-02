// Decisions: a line that says “Decision: …”, on a day or page, in the notes of a meeting, on an action item. Who approved it
// and when are at its end, in words anyone can read: (approved by Dana Cole, 12/22/26). The log on a project's page is read
// from those lines: change the line and the log has changed.
import { esc } from './ui.js';

/** A line that starts with a word and a colon (“Decision: …”), after its bullet, bold or not. */
export const leadRE = (word) => new RegExp(`^((?:\\s*(?:[•◦▪‣·*–—☐☑✓-]|\\d+(?:\\.\\d+)*[.)])(?=\\s))*\\s*)(?:\\*\\*)?${word}(?:\\*\\*)?:(?:\\*\\*)?\\s*(.*)$`, 'is');
const LEAD = leadRE('Decision');
const TAIL = /\s*\(approved(?: by (.+?))?(?:,? (\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d))?\)\s*$/i;
export const TAGS = /(?:\s*\[\[[^\]]+\]\])+\s*$/;          // (a line of a day is filed by its project's name, after it all)
const two = (k) => String(k).padStart(2, '0');

/** What a line decides: { text, who, on ('' or YYYY-MM-DD), pre (its bullet), tags (' [[Maple St]]') }, or null when it isn't a decision. */
export function decisionOf(line) {
  const m = LEAD.exec(String(line || ''));
  if (!m || !m[2].trim()) return null;
  const g = TAGS.exec(m[2]), said = g ? m[2].slice(0, g.index) : m[2];
  if (!said.trim()) return null;
  const t = TAIL.exec(said), on = t && t[2] && +t[2] <= 12 && +t[3] <= 31 ? `${t[4].length === 2 ? '20' + t[4] : t[4]}-${two(t[2])}-${two(t[3])}` : '';
  return { text: (t ? said.slice(0, t.index) : said).trim(), who: (t && t[1]) || '', on, pre: m[1], tags: g ? ' ' + g[0].trim() : '' };
}
/** ' (approved by Dana Cole, 12/22/26)', or ''. The day isn't written when it's the day of the meeting or the journal page (`own`). */
export function approval(who, on, own = '') {
  const [y, m, d] = String(on || '').split('-'), day = on && on !== own ? `${+m}/${+d}/${y.slice(2)}` : '', w = String(who || '').replace(/\s+/g, ' ').trim();
  return w || day ? ` (approved${w ? ' by ' + w : ''}${day ? (w ? ', ' : ' ') + day : ''})` : '';
}
export const decisionText = ({ text, who, on }, own = '') => `Decision: ${String(text).replace(/\s+/g, ' ').trim()}${approval(who, on, own)}`;

/** The card on a project's page. `list`: [{ text, who, on, from, i }], the latest first; `all`: show them all. */
export function card(list, { all, fmt }) {
  const shown = all ? list : list.slice(0, 5);
  return `<section class="pp-c" data-card="decisions" aria-label="Decisions"><h2>Decisions${list.length ? ` <span class="jn-count">${list.length}</span>` : ''}<button type="button" class="pp-l" data-do="decide" aria-haspopup="dialog">＋ Add</button></h2>${shown.length
    ? `<ul role="list">${shown.map((x) => `<li><button type="button" class="pp-r" data-do="decision" data-i="${x.i}"><span class="pp-g"><span class="pp-t">${esc(x.text)}</span><small>${[x.who ? esc(x.who) : '<i>Who approved it?</i>', esc(x.from)].filter(Boolean).join(' · ')}</small></span><span class="pp-d">${esc(fmt(x.on))}</span></button></li>`).join('')}</ul>
      <div class="rl-f">${list.length > 5 ? `<button type="button" class="pp-l" data-do="all:decisions">${all ? 'Show less' : `All ${list.length}`}</button>` : ''}<button type="button" class="pp-l" data-do="decision-copy" title="To paste in Excel, Word or an email">⧉ Copy the log</button></div>`
    : '<p class="pp-none">Start a line with “Decision:” in any notes of this project and it’s listed here, with who approved it and when.</p>'}</section>`;
}
/** A log to paste in Excel, Word or an email: { html, text }. */
export function logHTML(title, head, rows) {
  const cell = (c, tag) => `<${tag} style="border:1px solid #bbb;padding:4px 8px;text-align:left;vertical-align:top;mso-number-format:'\\@'">${esc(c)}</${tag}>`;
  return { html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt"><p style="margin:0 0 6pt"><b>${esc(title)}</b></p><table style="border-collapse:collapse"><tr>${head.map((c) => cell(c, 'th')).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</table></div>`,
    text: [title, head.join('\t'), ...rows.map((r) => r.join('\t'))].join('\n') };
}
export const table = (list, name, { fmt, today }) => logHTML(`${name}: decisions, ${fmt(today)}`, ['Date', 'Decision', 'Approved by', 'Where'], list.map((x) => [fmt(x.on), x.text, x.who, x.from]));
