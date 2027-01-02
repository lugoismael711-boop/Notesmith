// A project's directory: who's on it, what they do, who they're with, and how to reach them. It's read, shown and copied
// here; js/app.js keeps it. A person's `company` is what minutes show after their name (“Principal, LWCC”); what they do and
// who they're with are kept beside it as `role` and `co`. Before there was a role, the title was often typed as the company.
import { esc } from './ui.js';
import { logHTML } from './decide.js';

const line = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const TITLE = /\b(principal|president|vice president|s?vp|avp|ceo|coo|cfo|executive|px|manager|pm|apm|superintendent|super|director|estimator|coordinator|foreman|foreperson|inspector|assistant|supervisor|administrator|scheduler|expediter|(?:project|field|site|office|resident|safety|lead|senior|junior) (?:architect|engineer|designer|accountant)|(?:owner|client)[’']?s rep(?:resentative)?)\b/i, FIRM = /(\b(inc|llc|llp|corp|ltd|pllc|p\.?c)\b\.?$)|&/i;
/** Is it what someone does (Project Manager), rather than who they're with? */
export const isTitle = (t) => TITLE.test(t) && !FIRM.test(t);
/** What's written after a name: { role, co }. “Principal at LWCC” is both. */
export function split(text) {
  const t = line(text), m = /^(.+?)(?:\s+at\s+|\s*@\s*|,\s*)(.+)$/i.exec(t);
  return m && isTitle(m[1]) && !isTitle(m[2]) ? { role: m[1], co: m[2] } : isTitle(t) ? { role: t, co: '' } : { role: '', co: t };
}
export const label = (role, co) => [line(role), line(co)].filter(Boolean).join(', ');
/** One that's kept: { name, role, co }. */
export const personOf = (a) => ({ name: line(a.name), ...(a.role !== undefined || a.co !== undefined ? { role: line(a.role), co: line(a.co) } : split(a.company)) });

const EMAIL = /[^\s<>,;"']+@[^\s<>,;"']+\.[a-z]{2,}/i, isPhone = (t) => (t.match(/\d/g) || []).length >= 7 && /^[+\d\s().\-–/x#]*(?:ext\.?\s*\d+)?$/i.test(t);
const HEADS = [['first', /^first/i], ['last', /^(last|surname)/i], ['email', /e-?mail/i], ['phone', /phone|cell|mobile|^tel/i], ['co', /company|firm|organi[sz]ation|contractor/i], ['role', /title|role|position|trade|responsib/i], ['name', /name|contact|person/i]];
/** People pasted from a sheet, an email or a note: a line each, with tabs, commas or | between. Column names on top are followed. */
export function parse(text) {
  const rows = String(text || '').split(/\r?\n/).map((t) => t.trim() && t.split(/\t/.test(t) ? '\t' : /\s\|\s|;/.test(t) ? /\s*[|;]\s*/ : /\s*,\s*/).map((x) => line(x.replace(/^"|"$/g, '')))).filter(Boolean);
  const top = rows.length > 1 && rows[0].map((h) => (HEADS.find(([, re]) => re.test(h) && h.length < 30 && !EMAIL.test(h)) || [''])[0]), heads = top && top.filter(Boolean).length > 1 && top.some((h) => /^(name|first)$/.test(h)) ? top : null;
  return (heads ? rows.slice(1) : rows).map((cells) => {
    const p = { name: '', role: '', co: '', phone: '', email: '' };
    if (heads) { const at = (k) => line(heads.map((h, i) => (h === k ? cells[i] || '' : '')).filter(Boolean).join(k === 'phone' || k === 'email' ? ', ' : ' ')); for (const k of ['role', 'co', 'phone', 'email']) p[k] = at(k); p.name = line(`${at('first')} ${at('last')}`) || at('name'); p.email = (EMAIL.exec(p.email) || [''])[0]; return p; }
    for (let c of cells) {
      const m = EMAIL.exec(c); if (m && !p.email) { p.email = m[0]; c = line(c.replace(m[0], '').replace(/mailto:|[<>]|\(\s*\)/gi, ' ')); }
      if (!c) continue;
      if (isPhone(c)) { if (!p.phone) p.phone = c; } else if (!p.name) { const b = /^(.+?)\s*\((.+)\)$/.exec(c); p.name = b ? b[1] : c; if (b) Object.assign(p, split(b[2])); }
      else if (!p.role && isTitle(c)) { const s = split(c); p.role = s.role; if (s.co && !p.co) p.co = s.co; } else if (!p.co) p.co = c; else if (!p.role) p.role = c;
    }
    return p;
  }).filter((p) => p.name);
}

const ICON = { tel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5 9.6 4l1.3 4-2 1.6a13 13 0 0 0 5.5 5.5l1.6-2 4 1.3.5 3.1a2 2 0 0 1-2 2.3A15.9 15.9 0 0 1 4.2 5.5a2 2 0 0 1 2.3-2z"/></svg>', mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6.5L20.5 7"/></svg>' };
const field = (k, name, v, more = '') => `<label><span>${name}</span><input name="pd-${k}" data-k="${k}" class="info-input" value="${esc(v)}" autocomplete="off" ${more || 'inputmode="text"'}></label>`;
/** The list, by company. `on`: the one that's open to change. `me(p)`: is it you? */
export function rows(list, on, me) {
  const groups = new Map();
  for (const p of list) { const g = p.isNew ? '\u0000' : line(p.co).toLowerCase(); if (!groups.has(g)) groups.set(g, { name: p.isNew ? '' : line(p.co), list: [] }); groups.get(g).list.push(p); }
  const order = [...groups].sort(([a, x], [b, y]) => (a === '\u0000') - (b === '\u0000') || !a - !b || y.list.some(me) - x.list.some(me) || a.localeCompare(b)), named = order.some(([k]) => k && k !== '\u0000');
  return order.map(([k, g]) => `${k === '\u0000' || (!k && !named) ? '' : `<li class="pd-g">${esc(g.name || 'No company yet')}</li>`}${g.list.map((p) => {
    const i = list.indexOf(p), tel = line(p.phone).replace(/[^\d+]/g, '');
    if (i === on) return `<li class="pd-e" data-i="${i}"><div class="pd-f">${field('name', 'Name', p.name, 'inputmode="text" autocapitalize="words" list="pd-names"')}${field('role', 'Role', p.role, 'inputmode="text" autocapitalize="words" placeholder="e.g. Project Manager"')}${field('co', 'Company', p.co, 'inputmode="text" list="pd-cos"')}${field('phone', 'Phone', p.phone, 'type="tel" inputmode="tel"')}${field('email', 'Email', p.email, 'inputmode="email" autocapitalize="off" spellcheck="false"')}${field('also', 'Also written as', p.also, 'inputmode="text" placeholder="e.g. Kev, K. Thurman"')}</div>
      <p class="kd-err" role="alert"></p><div class="pd-b"><button type="button" class="pd-off" data-pd="off">Take off this project</button><button type="button" class="pd-done" data-pd="done">Done</button></div></li>`;
    return `<li class="pd-p" data-i="${i}"><button type="button" class="pd-r" data-pd="open" aria-label="Change ${esc(p.name)}"><b>${esc(p.name)}</b>${me(p) ? ' <i>You</i>' : ''}<small>${esc(line(p.role)) || `<em>Add their role${!p.phone && !p.email ? ', phone and email' : ''}</em>`}</small></button>${tel ? `<a class="pd-i" href="tel:${esc(tel)}" aria-label="Call ${esc(p.name)}" title="${esc(p.phone)}">${ICON.tel}</a>` : ''}${p.email ? `<a class="pd-i" href="mailto:${esc(p.email)}" aria-label="Email ${esc(p.name)}" title="${esc(p.email)}">${ICON.mail}</a>` : ''}</li>`;
  }).join('')}`).join('');
}
/** The directory as a table, for Word, Excel or an email: { html, text }. */
export function table(list, project) {
  return logHTML(`${project}: project directory`, ['Name', 'Role', 'Company', 'Phone', 'Email'], [...list].sort((a, b) => !a.co - !b.co || line(a.co).localeCompare(line(b.co))).map((p) => [p.name, p.role, p.co, p.phone, p.email].map(line)));
}
