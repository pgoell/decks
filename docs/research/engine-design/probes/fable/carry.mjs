// Zero-dependency zip read/write (node:zlib only) + splice patch of one slide part.
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync, deflateRawSync, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';
const sha = b => createHash('sha256').update(b).digest('hex').slice(0, 12);
function readZip(buf) {
  let e = buf.length - 22; while (buf.readUInt32LE(e) !== 0x06054b50) e--;
  const n = buf.readUInt16LE(e + 10); let o = buf.readUInt32LE(e + 16); const out = [];
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(o + 10), csize = buf.readUInt32LE(o + 20), nl = buf.readUInt16LE(o + 28), xl = buf.readUInt16LE(o + 30), cl = buf.readUInt16LE(o + 32), lo = buf.readUInt32LE(o + 42);
    const name = buf.toString('utf8', o + 46, o + 46 + nl);
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const raw = buf.subarray(ds, ds + csize);
    out.push({ name, method, raw, crc: buf.readUInt32LE(o + 16), size: buf.readUInt32LE(o + 24), data: null });
    o += 46 + nl + xl + cl;
  }
  return out;
}
const bytes = x => x.data ?? (x.method ? inflateRawSync(x.raw) : x.raw);
function writeZip(entries) {
  const parts = [], cd = []; let off = 0;
  for (const x of entries) {
    let raw = x.raw, crc = x.crc, size = x.size, method = x.method;
    if (x.data) { raw = deflateRawSync(x.data); crc = crc32(x.data); size = x.data.length; method = 8; } // only touched parts are recompressed
    const nm = Buffer.from(x.name), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(method, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt32LE(size, 22); h.writeUInt16LE(nm.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(method, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(raw.length, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nm, raw); cd.push(c, nm); off += 30 + nm.length + raw.length;
  }
  const cdb = Buffer.concat(cd), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdb, end]);
}
// --- import: shapes of every slide as nodes with a source span
const zip = readZip(readFileSync('sample.pptx'));
const before = new Map(zip.map(x => [x.name, sha(bytes(x))]));
const stats = { typed: 0, foreign: 0 }; const nodes = {};
for (const x of zip.filter(x => /^ppt\/slides\/slide\d+\.xml$/.test(x.name))) {
  const xml = bytes(x).toString('utf8');
  for (const m of xml.matchAll(/<p:(sp|pic|graphicFrame|grpSp|cxnSp)>.*?<\/p:\1>/gs)) {
    const id = /<p:cNvPr id="(\d+)"/.exec(m[0])[1];
    const kind = m[1] === 'sp' ? 'text/shape' : m[1] === 'pic' ? 'image' : /<a:tbl>/.test(m[0]) ? 'table' : 'foreign';
    kind === 'foreign' ? stats.foreign++ : stats.typed++;
    nodes[`${x.name}#${id}`] = { kind, start: m.index, end: m.index + m[0].length };
  }
}
console.log('nodes', Object.entries(nodes).map(([k, v]) => `${k.replace('ppt/slides/', '')}:${v.kind}`).join(' '), stats);
// --- no-op export: identical uncompressed bytes for every part
const noop = readZip(writeZip(zip));
console.log('no-op export, parts identical:', noop.every(x => sha(bytes(x)) === before.get(x.name)), `(${noop.length} parts)`);
// --- one op: set text of one node, move it. Patch = splice inside the node's span only.
const s1 = zip.find(x => x.name === 'ppt/slides/slide1.xml'); const xml = bytes(s1).toString('utf8');
const key = Object.keys(nodes).find(k => k.startsWith('ppt/slides/slide1.xml') && xml.slice(nodes[k].start, nodes[k].end).includes('Why decks as code'));
const n = nodes[key]; let el = xml.slice(n.start, n.end);
el = el.replace('<a:t>Why decks as code</a:t>', '<a:t>Why decks as a library</a:t>').replace(/<a:off x="\d+" y="\d+"\/>/, '<a:off x="635000" y="635000"/>');
const patched = xml.slice(0, n.start) + el + xml.slice(n.end);
s1.data = Buffer.from(patched);
writeFileSync('patched.pptx', writeZip(zip));
const after = readZip(readFileSync('patched.pptx'));
const changed = after.filter(x => sha(bytes(x)) !== before.get(x.name)).map(x => x.name);
console.log('after one op, changed parts:', changed, 'of', after.length);
console.log('bytes outside the node span unchanged:', patched.slice(0, n.start) === xml.slice(0, n.start) && patched.slice(n.start + el.length) === xml.slice(n.end));
// independent reader accepts the file
const JSZip = (await import('jszip')).default; const z = await JSZip.loadAsync(readFileSync('patched.pptx'));
console.log('JSZip reads patched file:', Object.keys(z.files).length, 'entries;', (await z.file('ppt/slides/slide1.xml').async('string')).includes('as a library'));
