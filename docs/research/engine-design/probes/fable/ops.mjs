// One change model for three writers: an op through the API, a native edit of the JSON file, a person in the editor.
import assert from 'node:assert';
const flat = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o)) (v && typeof v === 'object' && !Array.isArray(v)) ? flat(v, p + k + '/', out) : out[p + k] = JSON.stringify(v); return out; };
// diff of two id-keyed documents = list of per-property ops (no array places anywhere)
export function diff(a, b) { const A = flat(a), B = flat(b), ops = [];
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) if (A[k] !== B[k]) ops.push({ path: k, from: A[k], to: B[k] });
  return ops; }
export function apply(doc, ops) { const d = structuredClone(doc);
  for (const { path, to } of ops) { const ks = path.split('/'); let o = d; for (const k of ks.slice(0, -1)) o = o[k] ??= {};
    to === undefined ? delete o[ks.at(-1)] : o[ks.at(-1)] = JSON.parse(to);
    if (to === undefined) for (let i = ks.length - 1; i > 0; i--) { let p = d; for (const k of ks.slice(0, i - 1)) p = p[k]; if (Object.keys(p[ks[i - 1]]).length) break; delete p[ks[i - 1]]; } } return d; }
const invert = ops => ops.map(o => ({ path: o.path, from: o.to, to: o.from }));
// rebase: ops made on `base` land on `head`; an op is refused only if head changed the same property
export function rebase(base, head, ops) { const moved = new Set(diff(base, head).map(o => o.path));
  return { ok: ops.filter(o => !moved.has(o.path)), refused: ops.filter(o => moved.has(o.path)) }; }

const base = { version: 7, slides: { s1: { order: 'a0', blocks: {
  b1: { type: 'text', order: 'a0', x: 96, y: 80, w: 800, h: 120, text: 'Title' },
  b2: { type: 'image', order: 'a1', x: 96, y: 300, w: 400, h: 300 } } } } };
// person drags b2 and retitles in the editor -> head (version 8)
const person = [{ path: 'slides/s1/blocks/b2/x', from: '96', to: '900' }, { path: 'slides/s1/blocks/b1/text', from: '"Title"', to: '"Human title"' }];
const head = apply(base, person);
// agent meanwhile edited the JSON file natively, from the version-7 text: moved b1, added b3, and also rewrote b1.text
const file = structuredClone(base); file.slides.s1.blocks.b1.y = 40; file.slides.s1.blocks.b1.text = 'Agent title';
file.slides.s1.blocks.b3 = { type: 'shape', order: 'a2', x: 0, y: 0, w: 10, h: 10 };
const agentOps = diff(base, file);
const { ok, refused } = rebase(base, head, agentOps);
const merged = apply(head, ok);
assert.equal(merged.slides.s1.blocks.b2.x, 900);          // the person's drag survived
assert.equal(merged.slides.s1.blocks.b1.y, 40);           // the agent's move landed
assert.ok(merged.slides.s1.blocks.b3);                    // the agent's new block landed
assert.equal(merged.slides.s1.blocks.b1.text, 'Human title'); // same property: agent refused, person kept
assert.deepEqual(refused.map(o => o.path), ['slides/s1/blocks/b1/text']);
assert.deepEqual(apply(merged, invert(ok)), head);        // undo of the agent's transaction = inverse ops
console.log('agent file edit ->', agentOps.length, 'ops;', ok.length, 'applied,', refused.length, 'refused:', refused[0].path, '; undo restores head: ok');
