// Emails dropped on Notesmith: reading what Outlook makes of one (.msg) or any other mail program does (.eml) into who sent it, to whom,
// when, its words and its files. Nothing here keeps anything or goes online: js/app.js makes the note.
import { esc } from './ui.js';

export const isMail = (f) => !!f && (/\.(msg|eml)$/i.test(f.name || f.path || '') || /^(message\/rfc822|application\/vnd\.ms-outlook)$/i.test(f.type || ''));

const unquote = (s) => s.replace(/^'(.+)'$/, '$1');
const tidy = (s) => String(s || '').replace(/[\u0000-\u001f\u00a0]+/g, ' ').replace(/ +/g, ' ').trim();
/** What a letter set is called in a message, or Windows' number for it → its words. */
function decode(bytes, set) {
  const n = { 65001: 'utf-8', 1200: 'utf-16le', 20127: 'windows-1252', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 20866: 'koi8-r', 21866: 'koi8-u', 50220: 'iso-2022-jp', 51932: 'euc-jp', 54936: 'gb18030' };
  let name = typeof set === 'number' ? n[set] || (set >= 1250 && set <= 1258 ? 'windows-' + set : set >= 28591 && set <= 28606 ? 'iso-8859-' + (set - 28590) : 'windows-1252') : String(set || 'utf-8').toLowerCase().replace(/^cp(125\d)$/, 'windows-$1');
  if (name === 'us-ascii' || name === 'ascii') name = 'utf-8';
  try { return new TextDecoder(name).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

// ---------- Outlook's .msg: a small disk of its own (a “compound file”), with each fact of the message in a file on it ----------

/** The compound file's folders and files: { name, kids: Map(name in capitals → …), data() }. */
function openDisk(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), END = 0xfffffffa, size = 1 << v.getUint16(0x1e, true), mini = 1 << v.getUint16(0x20, true), cut = v.getUint32(0x38, true);
  if (size < 128 || size > 65536 || mini > size) throw new Error('not one Notesmith can read');
  const at = (s) => (s + 1) * size, per = size / 4, max = Math.ceil(buf.byteLength / size) + 1, u32 = (p) => (p + 4 <= buf.byteLength ? v.getUint32(p, true) : 0xfffffffe);
  const tables = [];
  for (let i = 0; i < 109; i++) { const s = u32(0x4c + i * 4); if (s < END) tables.push(s); }
  for (let s = u32(0x44), k = 0; s < END && k < max; k++) { for (let i = 0; i < per - 1; i++) { const t = u32(at(s) + i * 4); if (t < END) tables.push(t); } s = u32(at(s) + (per - 1) * 4); }
  const next = (s) => (tables[Math.floor(s / per)] === undefined ? 0xfffffffe : u32(at(tables[Math.floor(s / per)]) + (s % per) * 4));
  const chain = (s) => { const out = []; while (s < END && out.length <= max) { out.push(s); s = next(s); } return out; };
  const read = (s, len) => { const c = chain(s), out = new Uint8Array(c.length * size); c.forEach((x, i) => out.set(u8.subarray(at(x), Math.min(at(x) + size, u8.length)), i * size)); return len === undefined ? out : out.slice(0, len); };
  const dir = read(u32(0x30)), dv = new DataView(dir.buffer), count = Math.floor(dir.length / 128), miniFat = read(u32(0x3c)), mf = new DataView(miniFat.buffer);
  const small = count ? read(dv.getUint32(0x74, true)) : new Uint8Array();
  const entry = (i) => {
    const o = i * 128, n = Math.max(0, Math.min(64, dv.getUint16(o + 0x40, true)) - 2), start = dv.getUint32(o + 0x74, true), len = dv.getUint32(o + 0x78, true);
    return { name: new TextDecoder('utf-16le').decode(dir.subarray(o, o + n)), type: dir[o + 0x42], left: dv.getUint32(o + 0x44, true), right: dv.getUint32(o + 0x48, true), child: dv.getUint32(o + 0x4c, true), kids: new Map(),
      data() {
        if (len > buf.byteLength) return new Uint8Array();
        if (len >= cut) return read(start, len);
        const out = new Uint8Array(len);
        for (let s = start, p = 0; s < END && p < len; p += mini) { out.set(small.subarray(s * mini, s * mini + Math.min(mini, len - p)), p); s = s * 4 + 4 <= miniFat.length ? mf.getUint32(s * 4, true) : 0xfffffffe; }
        return out;
      } };
  };
  const seen = new Set(), fill = (into, first) => {
    const todo = [first];
    while (todo.length) {
      const i = todo.pop();
      if (i >= count || seen.has(i)) continue;
      seen.add(i);
      const e = entry(i);
      if (!e.type) continue;
      into.kids.set(e.name.toUpperCase(), e);
      todo.push(e.left, e.right);
      if (e.type === 1) fill(e, e.child);
    }
  };
  const root = entry(0);
  seen.add(0); fill(root, root.child);
  return root;
}
/** The facts of a message, a person or a file in it: id (0x0037: its subject) → what it says. `skip`: how long the head of its list is. */
function factsIn(folder, skip, sets) {
  const list = folder.kids.get('__PROPERTIES_VERSION1.0'), b = list ? list.data() : new Uint8Array(), v = new DataView(b.buffer, b.byteOffset, b.length), fixed = new Map();
  for (let p = skip; p + 16 <= b.length; p += 16) fixed.set(v.getUint32(p, true), p + 8);
  const num = (id) => { const p = fixed.get(((id << 16) | 3) >>> 0); return p === undefined ? 0 : v.getInt32(p, true); };
  const own = { text: num(0x3ffd) || (sets && sets.text) || 1252, html: num(0x3fde) || num(0x3ffd) || (sets && sets.html) || 1252 };
  const file = (id, type) => folder.kids.get('__SUBSTG1.0_' + id.toString(16).padStart(4, '0').toUpperCase() + type);
  return {
    sets: own, num,
    text(...ids) { for (const id of ids) { const w = file(id, '001F'), a = w ? null : file(id, '001E'), t = w ? decode(w.data(), 1200) : a ? decode(a.data(), own.text) : ''; if (t.replace(/\0+$/, '').trim()) return t.replace(/\0+$/, ''); } return ''; },
    bytes: (id) => { const f = file(id, '0102'); return f ? f.data() : null; },
    yes: (id) => { const p = fixed.get(((id << 16) | 0x0b) >>> 0); return p !== undefined && v.getUint16(p, true) !== 0; },
    time(id) { const p = fixed.get(((id << 16) | 0x40) >>> 0); if (p === undefined) return ''; const t = (v.getUint32(p + 4, true) * 4294967296 + v.getUint32(p, true)) / 1e4 - 11644473600000; return t > 0 && t < 4e12 ? new Date(t).toISOString() : ''; },
    inside: (id) => file(id, '000D'),
  };
}
const email = (...l) => l.map(tidy).find((x) => /^[^\s@<>]+@[^\s@<>]+$/.test(x)) || '';
function readMsg(folder, top = true, sets = null, deep = 0) {
  const f = factsIn(folder, top ? 32 : 24, sets), heads = headsOf(f.text(0x007d)), files = [], people = [];
  const html = f.bytes(0x1013), rich = html ? decode(html, f.sets.html) : f.text(0x1013), plain = f.text(0x1000);
  for (const [name, k] of folder.kids) {
    if (name.startsWith('__RECIP_VERSION1.0_')) { const p = factsIn(k, 8, f.sets), mail = email(p.text(0x39fe), p.text(0x3003), p.text(0x403e)); people.push({ name: unquote(tidy(p.text(0x3001, 0x5ff6, 0x3003))), email: mail, kind: p.num(0x0c15), no: name }); } else if (name.startsWith('__ATTACH_VERSION1.0_')) {
      const a = factsIn(k, 8, f.sets), within = a.inside(0x3701), cid = tidy(a.text(0x3712)).replace(/^<|>$/g, ''), called = tidy(a.text(0x3707, 0x3704, 0x3001));
      if (within && a.num(0x3705) === 5) { if (deep < 3) files.push({ mail: readMsg(within, false, f.sets, deep + 1), name: called, no: name }); continue; }
      const data = a.bytes(0x3701);
      if (data) files.push({ name: called || 'Attachment' + tidy(a.text(0x3703)), type: tidy(a.text(0x370e)).toLowerCase(), data, cid, quiet: a.yes(0x7ffe) || (a.num(0x3714) & 4) > 0, no: name });
    }
  }
  const order = (l) => l.sort((a, b) => (a.no < b.no ? -1 : 1)).map(({ no, kind, ...x }) => x), from = { name: tidy(f.text(0x0042, 0x0c1a)), email: email(f.text(0x5d02), f.text(0x5d01), f.text(0x0065), f.text(0x0c1f), (addresses(heads.get('from'))[0] || {}).email) };
  const signed = files.findIndex((x) => x.data && /^multipart\/signed/.test(x.type));          // (a signed email: its files are in the one it came with)
  if (signed >= 0 && deep < 3) { const s = readEml(latin(files[signed].data), deep + 1); files.splice(signed, 1, ...s.files.map((x) => ({ ...x, no: '~' }))); if (!plain && !rich) return { ...s, subject: tidy(f.text(0x0037)) || s.subject }; }
  return wrapUp({ subject: f.text(0x0037, 0x0070), from, to: order(people.filter((p) => p.kind !== 2 && p.kind !== 3)), cc: order(people.filter((p) => p.kind === 2)), sent: f.time(0x0039) || dateOf(heads.get('date')) || f.time(0x0e06) || f.time(0x3007), id: tidy(f.text(0x1035)) || tidy(heads.get('message-id')), rich, plain, files: order(files), kind: tidy(f.text(0x001a)) });
}

// ---------- .eml: the message as it was sent, all in letters ----------

const latin = (b) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return s; };
const bytesOf = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const from64 = (s) => { try { return bytesOf(atob(s.replace(/[^A-Za-z0-9+/]/g, ''))); } catch { return new Uint8Array(); } };
const fromQP = (s) => bytesOf(s.replace(/[ \t]+(\r?\n|$)/g, '$1').replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))));
/** =?utf-8?Q?Caf=C3=A9?= → Café (and plain letters that are really UTF-8). */
function words(s) {
  const t = String(s || '').replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?[^?]+\?[bq]\?)/gi, '$1');
  // a letter can be cut in two between one piece and the next: pieces of a kind are read as one
  const out = t.replace(/(?:=\?[^?]+\?[bq]\?[^?]*\?=)+/gi, (run) => { const l = [...run.matchAll(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi)].map((m) => [m[1].toLowerCase(), m[2].toLowerCase() === 'b' ? from64(m[3]) : fromQP(m[3].replace(/_/g, '=20'))]); let say = ''; for (let i = 0; i < l.length;) { const all = []; const set = l[i][0]; while (i < l.length && l[i][0] === set) all.push(...l[i++][1]); say += decode(new Uint8Array(all), set); } return say; });
  return /[\u0080-\u00ff]/.test(out) && !/[^\u0000-\u00ff]/.test(out) ? utf8Or(out) : out;
}
const utf8Or = (s) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytesOf(s)); } catch { return s; } };
/** The lines at a message's top: name in small letters → what it says. */
function headsOf(text) { const out = new Map(); for (const l of String(text || '').replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) { const m = /^([!-9;-~]+):\s*(.*)$/.exec(l); if (m && !out.has(m[1].toLowerCase())) out.set(m[1].toLowerCase(), m[2]); } return out; }
/** “text/plain; charset="utf-8"; name*0=a” → { is, charset, name } */
function parts(s) {
  const out = { is: tidy(String(s || '').split(';')[0]).toLowerCase() }, long = new Map();
  for (const m of String(s || '').matchAll(/;\s*([\w-]+)(\*\d+)?(\*)?\s*=\s*("(?:[^"\\]|\\.)*"|[^;]*)/g)) {
    const k = m[1].toLowerCase(), v = m[4].trim().replace(/^"|"$/g, '').replace(/\\(.)/g, '$1');
    if (m[2] || m[3]) { const l = long.get(k) || long.set(k, []).get(k); l.push([m[2] ? +m[2].slice(1) : 0, v, !!m[3]]); } else if (!(k in out)) out[k] = v;
  }
  for (const [k, l] of long) {
    l.sort((a, b) => a[0] - b[0]);
    const set = l[0][2] ? /^([^']*)'[^']*'/.exec(l[0][1]) : null, raw = l.map(([, v, pct], i) => { const t = i === 0 && set ? v.slice(set[0].length) : v; return pct ? t.replace(/%([0-9a-f]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))) : t; }).join('');
    out[k] = set ? decode(bytesOf(raw), set[1] || 'utf-8') : raw;
  }
  return out;
}
/** Dana Cole <dana@cole.com>, "Hill, Sam" <sam@lw.com> → [{ name, email }] */
function addresses(s) {
  const out = [];
  for (const m of String(s || '').replace(/[^,:;"]*:|;/g, (x) => (x === ';' ? ',' : /[<@]/.test(x) ? x : '')).matchAll(/(?:"(?:[^"\\]|\\.)*"|[^,"])+/g)) {
    const t = m[0].trim(), a = /<([^<>]*)>/.exec(t), name = tidy(words((a ? t.slice(0, a.index) : /@/.test(t) ? '' : t).trim().replace(/^"|"$/g, '').replace(/\\(.)/g, '$1'))), mail = email(a ? a[1] : t.replace(/\(.*\)/, ''));
    if (name || mail) out.push({ name: name || mail, email: mail });
  }
  return out;
}
const dateOf = (s) => { const t = Date.parse(String(s || '').replace(/\([^)]*\)/g, '').trim()); return isNaN(t) ? '' : new Date(t).toISOString(); };
function readEml(text, deep = 0) {
  const got = { rich: '', plain: '', files: [] }, split = (t) => { const m = /\r?\n\r?\n/.exec(t); return /^\r?\n/.test(t) ? [new Map(), t.replace(/^\r?\n/, '')] : m ? [headsOf(t.slice(0, m.index)), t.slice(m.index + m[0].length)] : [headsOf(t), '']; };
  const [top] = split(text.replace(/^(?:\s*\n|From .*\n)+/, ''));
  const walk = (t, level, alt = '') => {
    const [h, body] = split(t), type = parts(h.get('content-type') || 'text/plain'), disp = parts(h.get('content-disposition')), coded = tidy(h.get('content-transfer-encoding')).toLowerCase(), name = tidy(words(disp.filename || type.name || ''));
    if (type.is.startsWith('multipart/') && type.boundary && level < 12) {
      const lines = body.split(/\r?\n/), nl = body.includes('\r\n') ? '\r\n' : '\n';
      let on = null;
      for (const l of lines) {
        const e = l.startsWith('--' + type.boundary) ? l.slice(type.boundary.length + 2).trim() : null;
        if (e === '' || e === '--') { if (on) walk(on.join(nl), level + 1, type.is); on = e === '' ? [] : null; if (e === '--') break; } else if (on) on.push(l);
      }
      if (on) walk(on.join(nl), level + 1, type.is);          // (cut short: what came is read)
      return;
    }
    const data = () => (coded === 'base64' ? from64(body) : coded === 'quoted-printable' ? fromQP(body) : bytesOf(body)), cid = tidy(h.get('content-id')).replace(/^<|>$/g, '');
    if (type.is === 'message/rfc822') { const inner = coded === 'base64' ? latin(from64(body)) : body; if (deep < 3) got.files.push({ mail: readEml(inner, deep + 1), name }); return; }
    if (disp.is !== 'attachment' && !(name && !/^text\/(plain|html)$/.test(type.is)) && /^text\/(plain|html)$/.test(type.is)) {
      let s = decode(data(), type.charset || (type.is === 'text/html' && /charset=["']?([\w-]+)/i.exec(body.slice(0, 3000)) || [])[1] || 'utf-8');
      if (type.is === 'text/html') got.rich += s;
      else { if (/flowed/i.test(type.format || '')) s = s.replace(/^-- \r?\n/m, '--\n').replace(/^( ?)(?!>)(.*) \r?\n(?!>)/gm, (_m, _a, l) => l + (/yes/i.test(type.delsp || '') ? '' : ' ')); got.plain += (got.plain && alt !== 'multipart/alternative' ? '\n\n' : '') + s; }
      return;
    }
    if (/^application\/(pkcs7-signature|x-pkcs7-signature|pgp-signature)$/.test(type.is)) return;
    got.files.push({ name: name || (type.is.startsWith('image/') ? 'Picture.' + type.is.slice(6).replace('jpeg', 'jpg').replace(/\W.*/, '') : 'Attachment'), type: type.is, data: data(), cid: disp.is === 'attachment' ? '' : cid, quiet: false });
  };
  walk(text.replace(/^(?:\s*\n|From .*\n)+/, ''), 0);
  return wrapUp({ subject: words(top.get('subject')), from: addresses(top.get('from'))[0] || { name: '', email: '' }, to: addresses(top.get('to')), cc: addresses(top.get('cc')), sent: dateOf(top.get('date')), id: tidy(top.get('message-id')), ...got, kind: 'IPM.Note' });
}

// ---------- its words ----------

/** What a message made as a web page says, in plain lines: lists with their bullets, a table's row on a line. (Read, never shown: nothing in it runs or loads.) */
export function htmlText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = [];
  let line = '';
  const end = (gap = 0) => { const t = line.replace(/[ \t\r\n]+/g, ' ').trim(); if (t) out.push(t.replace(/\u0004/g, '\u00a0'.repeat(4))); line = ''; for (let i = 0; i < gap; i++) if (out.length && out[out.length - 1] !== '') out.push(''); };
  const walk = (n, deep, mark) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { line += c.nodeValue.replace(/[ \t\r\n]+/g, ' '); continue; }
      if (c.nodeType !== 1) continue;
      const tag = c.tagName.toLowerCase(), st = c.getAttribute('style') || '';
      if (/^(style|script|head|title|meta|link|template|noscript|o:p)$/.test(tag) && !(tag === 'o:p' && c.textContent.trim())) continue;
      if (/display\s*:\s*none|mso-hide\s*:\s*all/i.test(st)) continue;
      if (tag === 'br') { const had = line.trim(); end(had ? 0 : 1); continue; }
      if (tag === 'hr') { end(1); continue; }
      if (tag === 'a') { const was = line; walk(c, deep, mark); const say = line.slice(was.length).trim(), to = (c.getAttribute('href') || '').trim(); if (/^https?:/i.test(to) && say) line = was + line.slice(was.length).match(/^\s*/)[0] + linked(say, to) + (/\s$/.test(line) ? ' ' : ''); continue; }
      if (tag === 'li') { end(); line = '\u0004'.repeat(Math.max(0, deep - 1)) + (mark ? `${mark.n++}. ` : '•\u00a0'); walk(c, deep, null); end(); continue; }
      if (tag === 'ul' || tag === 'ol') { end(); walk(c, deep + 1, tag === 'ol' ? { n: +c.getAttribute('start') || 1 } : null); end(deep ? 0 : 1); continue; }
      if (tag === 'td' || tag === 'th') { if (c.querySelector('p, div, table, li')) { const flat = c.querySelector('table, li') ? null : tidy(c.textContent); if (flat !== null && flat.length < 120 && c.parentElement.children.length > 1) line += flat; else { end(); walk(c, deep, mark); } } else walk(c, deep, mark); if (c.nextElementSibling && line.trim()) line += ' | '; continue; }
      if (tag === 'tr') { end(); walk(c, deep, mark); line = line.replace(/(\s*\|\s*)+$/, ''); end(); continue; }
      const block = /^(p|div|h[1-6]|table|tbody|thead|blockquote|pre|section|article|header|footer|center|address|form|fieldset|dl|dt|dd)$/.test(tag);
      if (!block) { walk(c, deep, mark); continue; }
      end();
      const before = out.length;
      if (tag === 'pre') { for (const l of c.textContent.split('\n')) out.push(l.trimEnd()); } else walk(c, deep, mark);
      const empty = !line.trim() && out.length === before;
      end();
      if (empty && /^(p|div)$/.test(tag) && !c.querySelector('img') ? /^p$/.test(tag) || c.innerHTML.trim() : /^(h[1-6]|table|blockquote)$/.test(tag) || (tag === 'p' && !/mso|margin(?:-bottom)?\s*:\s*0/i.test(st + (c.getAttribute('class') || '')))) end(1);
    }
  };
  walk(doc.body || doc, 0, null);
  end();
  return out.join('\n');
}
/** Outlook's “safe links”: where they really go. */
const unwrapLink = (u) => { const m = /^https:\/\/[\w.-]*safelinks\.protection\.outlook\.com\/.*?[?&]url=([^&]+)/i.exec(u); if (!m) return u; try { return decodeURIComponent(m[1]); } catch { return u; } };
// a link in the words, until they're in the note: \u0001what it says\u0002where it goes\u0003
const linked = (say, to) => { const u = unwrapLink(to); return /^https?:\S+$/i.test(say) ? (/safelinks\.protection/i.test(say) ? u : say) : `\u0001${say.replace(/[\u0001-\u0003]/g, '')}\u0002${u.replace(/\s/g, '%20')}\u0003`; };
/** The words, and where their links are: { text, links: [[from, to, address]] }. */
export function withLinks(s) {
  const links = [];
  let text = '', at = 0;
  for (const x of String(s || '').matchAll(/\u0001([^\u0001-\u0003]*)\u0002([^\u0001-\u0003]*)\u0003/g)) { text += s.slice(at, x.index); links.push([text.length, text.length + x[1].length, x[2]]); text += x[1]; at = x.index + x[0].length; }
  text += String(s || '').slice(at);
  text = text.replace(/[\u0001-\u0003]/g, ' ');
  for (const x of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) { const u = x[0].replace(/[.,;:!?)\]}'’”]+$/, ''); if (!links.some((l) => l[0] < x.index + u.length && l[1] > x.index)) links.push([x.index, x.index + u.length, u]); }
  return { text, links: links.filter((l) => l[1] > l[0]).sort((a, b) => a[0] - b[0]) };
}
/** Plain words as Outlook writes them: “* ” is a bullet, an address is there twice, and there's a gap after every line. */
function plainText(s) {
  return s.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/(\S+@\S+?)\s*<mailto:[^>]*>/gi, '$1').replace(/<mailto:([^>]*)>/gi, '($1)').replace(/(?:([^\s<>]+) ?)?<(https?:[^>\s]+)>/gi, (_m, w, u) => (w ? linked(w, u) : unwrapLink(u))).replace(/^([ ]*)[*·§o]\s{1,}(?=\S)/gm, (m, sp) => (m.trim() === 'o' && !/\s{2}/.test(m) ? m : sp + '•\u00a0'));
}
const neat = (s) => s.replace(/\u200b|\ufeff|\u200c|\u00ad/g, '').split('\n').map((l) => l.replace(/[ \u00a0]+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
// where the message before this one starts, as Outlook, Gmail and Apple Mail write it
const BEFORE = [/^[ >]*-{2,} ?(?:Original Message|Forwarded message|Begin forwarded message) ?-{2,}.*$/im, /^Begin forwarded message:\s*$/im, /^_{20,}\s*\n+(?=\s*\*?From:)/im, /^\*?From:\*?\s.{2,200}\n+(?:\*?(?:Sent|Date|To|Cc|Subject|Reply-To|Importance|Organization):?\*?.*\n+){2,}/im, /^On .{6,120}(?:\n.{0,120})?\bwrote:\s*$/im];
/** Its own words, and the messages before it that came along: [words, earlier]. A forwarded one with nothing said over it is all its own. */
export function splitThread(text) {
  let at = -1;
  for (const re of BEFORE) { const m = re.exec(text); if (m && (at < 0 || m.index < at)) at = m.index; }
  if (at < 0 || !text.slice(0, at).trim()) return [text, ''];
  return [text.slice(0, at).replace(/\s+$/, ''), text.slice(at).replace(/^[_\s]+/, '').replace(/^(?:> ?)+/gm, '').trim()];
}
function wrapUp(m) {
  const rich = m.rich && /<\w/.test(m.rich) ? neat(htmlText(m.rich)) : '', plain = neat(plainText(m.plain || '')), text = rich || plain || neat(m.rich || ''), used = new Set([...String(m.rich || '').matchAll(/cid:([^"'\s>)]+)/gi)].map((x) => { try { return decodeURIComponent(x[1]).toLowerCase(); } catch { return x[1].toLowerCase(); } }));
  const files = m.files.map((f) => (f.mail || f.inline !== undefined ? f : { ...f, inline: !!f.cid && used.has(f.cid.toLowerCase()) }));
  const [say, before] = splitThread(text);
  return { subject: tidy(m.subject), from: m.from, to: m.to, cc: m.cc, sent: m.sent, id: m.id, text: say, before, files, kind: m.kind };
}

/** An email, read: { subject, from: { name, email }, to: [], cc: [], sent, id, text, before (the messages it answers), files: [{ name, type, data, inline } | { mail }] }. */
export async function readMail(file) {
  const buf = await file.arrayBuffer(), b = new Uint8Array(buf);
  if (b.length > 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) {
    const disk = openDisk(buf);
    if (!disk.kids.has('__PROPERTIES_VERSION1.0')) throw new Error('it isn’t an email');
    return readMsg(disk);
  }
  const head = latin(b.subarray(0, 65536));
  if (!/^(?:from|to|subject|date|received|message-id|mime-version|return-path|content-type|x-[\w-]+|delivered-to):/im.test(head)) throw new Error('it isn’t an email');
  return readEml(latin(b));
}

/** “RE: FW: Boiler lead time” → Boiler lead time */
export const bareSubject = (s) => tidy(s).replace(/^(?:(?:re|fw|fwd|aw|wg|tr|rv)(?:\[\d+\])?:\s*|\[external\]:?\s*)+/i, '').trim();
// what Outlook won't open either: programs, scripts, shortcuts, disks
export const unsafe = (name) => /\.(ade|adp|app|appref-ms|asp|aspx|bas|bat|cer|chm|cmd|com|cpl|crt|csh|der|exe|fxp|gadget|hlp|hta|img|inf|ins|iso|isp|its|jar|jnlp|js|jse|ksh|lnk|mad|maf|mag|mam|maq|mar|mas|mat|mau|mav|maw|mcf|mda|mdb|mde|mdt|mdw|mdz|msc|msh|msh1|msh2|mshxml|msi|msp|mst|ops|osd|pcd|pif|pl|plg|prf|prg|printerexport|ps1|ps1xml|ps2|ps2xml|psc1|psc2|psd1|psdm1|pst|py|pyc|pyo|pyw|pyz|reg|scf|scr|sct|shb|shs|theme|tmp|url|vb|vbe|vbp|vbs|vhd|vhdx|vsmacros|vsw|ws|wsc|wsf|wsh|xbap|xll|xnk)$/i.test(String(name || '').trim().replace(/[. ]+$/, ''));
const who = (p) => (p.email && p.name && p.name.toLowerCase() !== p.email.toLowerCase() ? `${p.name} <${p.email}>` : p.name || p.email);
/** An email that came attached to another: its words, as a text file. */
export const mailAsText = (m) => `${[['From', who(m.from)], ['To', m.to.map(who).join('; ')], ['Cc', m.cc.map(who).join('; ')], ['Sent', m.sent && new Date(m.sent).toLocaleString()], ['Subject', m.subject]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${[m.text, m.before].filter(Boolean).map((t) => withLinks(t).text).join('\n\n')}\n`;

// ---------- on its note ----------

/** What's kept of it with the note. */
export const keptOf = (m) => ({ from: m.from, to: m.to.slice(0, 60), cc: m.cc.slice(0, 60), sent: m.sent, subject: m.subject, id: m.id });
/** What's shown of it, over its words: [[what, [people] | text]]. */
export const mailFacts = (k, when) => [['From', k.from && (k.from.name || k.from.email) ? [k.from] : ''], ['To', k.to || []], ['Cc', k.cc || []], ['Sent', k.sent ? when(k.sent) : '']].filter(([, v]) => v && v.length);
export const mailHTML = (k, when) => mailFacts(k, when).map(([t, v]) => `<div class="mt-row"><span class="mt-k">${t}</span><span class="mt-v">${typeof v === 'string' ? `<span>${esc(v)}</span>` : '<span>' + v.slice(0, 12).map((p) => (p.email ? `<a class="ml-p" href="mailto:${encodeURIComponent(p.email).replace(/%40/g, '@')}?subject=${encodeURIComponent('RE: ' + bareSubject(k.subject))}" title="${esc(p.email)}">${esc(p.name || p.email)}</a>` : `<span>${esc(p.name)}</span>`)).join(', ') + (v.length > 12 ? ` and ${v.length - 12} more` : '') + '</span>'}</span></div>`).join('');
/** As words, for what's sent, printed and searched. */
export const mailWords = (k, when) => mailFacts(k, when).map(([t, v]) => [t, typeof v === 'string' ? v : v.map(who).join('; ')]);
