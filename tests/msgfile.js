// An Outlook message file (.msg), made for the tests: a “compound file” with each fact of the email in a file on it.
const utf16 = (s) => Buffer.from(s, 'utf16le'), SEC = 512, END = 0xfffffffe, FREE = 0xffffffff;
/** tree: { name: Buffer | { …a folder } } → the whole file. */
function compound(tree) {
  const dir = [], big = [], small = [];
  const add = (name, x, type) => { const e = { name, type, left: FREE, right: FREE, child: FREE, start: END, size: 0, data: Buffer.isBuffer(x) ? x : null }; dir.push(e); return [dir.length - 1, e]; };
  const fill = (e, kids) => {
    const ids = Object.entries(kids).map(([name, x]) => { const [i, k] = add(name, x, Buffer.isBuffer(x) ? 2 : 1); if (!k.data) fill(k, x); return i; });
    const tie = (l) => { if (!l.length) return FREE; const m = l.length >> 1; dir[l[m]].left = tie(l.slice(0, m)); dir[l[m]].right = tie(l.slice(m + 1)); return l[m]; };
    e.child = tie(ids);
  };
  const [, root] = add('Root Entry', null, 5);
  fill(root, tree);
  const mini = [], fat = [];
  const put = (buf) => {
    const at = big.length, n = Math.ceil(buf.length / SEC);
    for (let i = 0; i < n; i++) { const b = Buffer.alloc(SEC); buf.copy(b, 0, i * SEC, (i + 1) * SEC); big.push(b); fat.push(i + 1 < n ? at + i + 1 : END); }
    return n ? at : END;
  };
  for (const e of dir) {
    if (!e.data) continue;
    e.size = e.data.length;
    if (e.size >= 4096) e.start = put(e.data);
    else if (e.size) {
      e.start = small.length;
      const n = Math.ceil(e.size / 64);
      for (let i = 0; i < n; i++) { const b = Buffer.alloc(64); e.data.copy(b, 0, i * 64, (i + 1) * 64); small.push(b); mini.push(i + 1 < n ? e.start + i + 1 : END); }
    }
  }
  const all = Buffer.concat(small);
  root.start = put(all); root.size = all.length;
  const mf = Buffer.alloc(Math.ceil(mini.length / 128) * SEC, 0xff);
  mini.forEach((x, i) => mf.writeUInt32LE(x, i * 4));
  const mfAt = put(mf), db = Buffer.alloc(Math.ceil(dir.length / 4) * SEC);
  dir.forEach((e, i) => {
    const o = i * 128;
    utf16(e.name).copy(db, o);
    db.writeUInt16LE((e.name.length + 1) * 2, o + 64); db[o + 66] = e.type; db[o + 67] = 1;
    db.writeUInt32LE(e.left, o + 68); db.writeUInt32LE(e.right, o + 72); db.writeUInt32LE(e.child, o + 76); db.writeUInt32LE(e.start, o + 116); db.writeUInt32LE(e.size, o + 120);
  });
  const dirAt = put(db), need = Math.ceil((fat.length + Math.ceil(fat.length / 127) + 1) / 128), fatAt = big.length;
  for (let i = 0; i < need; i++) fat.push(0xfffffffd);
  const fb = Buffer.alloc(need * SEC, 0xff);
  fat.forEach((x, i) => fb.writeUInt32LE(x, i * 4));
  const h = Buffer.alloc(SEC, 0xff);
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(h);
  h.fill(0, 8, 24); h.fill(0, 34, 44);
  for (const [at, v] of [[24, 0x3e], [26, 3], [28, 0xfffe], [30, 9], [32, 6]]) h.writeUInt16LE(v, at);
  for (const [at, v] of [[44, need], [48, dirAt], [52, 0], [56, 4096], [60, mfAt], [64, mf.length / SEC], [68, END], [72, 0]]) h.writeUInt32LE(v, at);
  for (let i = 0; i < need; i++) h.writeUInt32LE(fatAt + i, 76 + i * 4);
  return Buffer.concat([h, ...big, fb]);
}
const num = (id, type, lo, hi = 0) => { const b = Buffer.alloc(16); b.writeUInt16LE(type, 0); b.writeUInt16LE(id, 2); b.writeUInt32LE(6, 4); b.writeUInt32LE(lo, 8); b.writeUInt32LE(hi, 12); return b; };
const when = (id, iso) => { const t = BigInt(Date.parse(iso) + 11644473600000) * 10000n; return num(id, 0x40, Number(t % 4294967296n), Number(t / 4294967296n)); };
const facts = (list) => Object.fromEntries(list.filter(([, v]) => v).map(([k, v]) => ['__substg1.0_' + k + (Buffer.isBuffer(v) ? '0102' : '001F'), Buffer.isBuffer(v) ? v : utf16(v)]));
const no = (i) => i.toString(16).padStart(8, '0').toUpperCase(), LIST = '__properties_version1.0';
/** m: { subject, from: [name, email], to: [[name, email]], cc, sent, id, text, html, files: [{ name, data, type, cid, mail }] } */
function folder(m, inside = false) {
  const t = facts([['001A', 'IPM.Note'], ['0037', m.subject], ['0C1A', m.from[0]], ['0C1E', 'EX'], ['0C1F', '/O=EXCHANGE/OU=X/CN=SENDER'], ['5D01', m.from[1]], ['1035', m.id], ['1000', m.text], ['1013', m.html && Buffer.from(m.html)]]);
  const people = [...(m.to || []).map((p) => [...p, 1]), ...(m.cc || []).map((p) => [...p, 2])];
  people.forEach(([name, mail, kind], i) => { t['__recip_version1.0_#' + no(i)] = { ...facts([['3001', name], ['39FE', mail]]), [LIST]: Buffer.concat([Buffer.alloc(8), num(0x0c15, 3, kind)]) }; });
  (m.files || []).forEach((f, i) => {
    t['__attach_version1.0_#' + no(i)] = { ...facts([['3707', f.name], ['370E', f.type], ['3712', f.cid], ['3701', f.mail ? null : f.data]]), ...(f.mail ? { '__substg1.0_3701000D': folder(f.mail, true) } : {}), [LIST]: Buffer.concat([Buffer.alloc(8), num(0x3705, 3, f.mail ? 5 : 1)]) };
  });
  t[LIST] = Buffer.concat([Buffer.alloc(inside ? 24 : 32), when(0x0039, m.sent), num(0x3fde, 3, 65001)]);
  return t;
}
module.exports = { msg: (m) => compound({ '__nameid_version1.0': { '__substg1.0_00020102': Buffer.alloc(16) }, ...folder(m) }) };
