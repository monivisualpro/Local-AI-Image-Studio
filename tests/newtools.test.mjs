// Pattern stamp, liquify warp and perspective-crop maths. Run: node tests/newtools.test.mjs
import assert from 'node:assert/strict';
import * as R from '../src/editor/retouch.ts';
import { orderQuad, quadSize, homography, applyH, warpQuad } from '../src/editor/perspective.ts';
import * as V from '../src/editor/vertical.ts';
import { TOOL_DEFS } from '../src/editor/toolRegistry.ts';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y), i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] ?? 255; } return { data: d, width: w, height: h }; };

test('every built-in pattern builds an opaque tile; same id gives the same tile', () => {
  for (const p of R.BUILTIN_PATTERNS) { const a = R.makePattern(p.id), b = R.makePattern(p.id); assert.equal(a.data.length, a.w * a.h * 4); assert.deepEqual(a.data, b.data); for (let i = 3; i < a.data.length; i += 4) assert.equal(a.data[i], 255); }
});
test('pattern dab paints tiled pixels aligned to the layer, only inside the brush', () => {
  const im = img(64, 64, () => [0, 0, 0, 0]), pat = R.makePattern('checker');
  R.patternDab(im, pat, 32, 32, 10, 1, 1);
  const at = (x, y) => im.data[(y * 64 + x) * 4 + 3];
  assert.equal(at(32, 32), 255); assert.equal(at(2, 2), 0);
  const i = (32 * 64 + 32) * 4, j = ((32 % pat.h) * pat.w + (32 % pat.w)) * 4;
  assert.equal(im.data[i], pat.data[j]);
});
test('pattern dab respects the selection weight', () => {
  const im = img(32, 32, () => [0, 0, 0, 0]);
  R.patternDab(im, R.makePattern('stripes'), 16, 16, 12, 1, 1, (x) => (x < 16 ? 0 : 1));
  assert.equal(im.data[(16 * 32 + 10) * 4 + 3], 0); assert.ok(im.data[(16 * 32 + 20) * 4 + 3] > 0);
});
test('liquify push drags pixels along the stroke; outside the brush is untouched', () => {
  const im = img(40, 40, (x) => (x < 20 ? [255, 0, 0] : [0, 0, 255]));
  R.warpDab(im, 20, 20, 10, 1, 1, 'push', 4, 0);
  const px = (x, y) => im.data[(y * 40 + x) * 4];
  assert.ok(px(22, 20) > 100, 'red moved right across the old edge');
  assert.equal(px(2, 2), 255); assert.equal(px(38, 38), 0);
});
test('liquify bloat and pucker are opposite; twirl keeps alpha opaque', () => {
  const mk = () => img(40, 40, (x, y) => (Math.hypot(x - 20, y - 20) < 5 ? [255, 255, 255] : [0, 0, 0]));
  const bl = mk(), pu = mk(); R.warpDab(bl, 20, 20, 15, 1, 1, 'bloat'); R.warpDab(pu, 20, 20, 15, 1, 1, 'pucker');
  const white = im => { let n = 0; for (let i = 0; i < im.data.length; i += 4) if (im.data[i] > 127) n++; return n; };
  assert.ok(white(bl) > white(mk()), 'bloat grows'); assert.ok(white(pu) < white(mk()), 'pucker shrinks');
  const tw = mk(); R.warpDab(tw, 20, 20, 15, 1, 1, 'twirl'); for (let i = 3; i < tw.data.length; i += 4) assert.equal(tw.data[i], 255);
});
test('orderQuad sorts clicks into TL, TR, BR, BL', () => {
  const q = orderQuad([{ x: 90, y: 80 }, { x: 10, y: 10 }, { x: 10, y: 90 }, { x: 95, y: 12 }]);
  assert.deepEqual(q.map(p => [p.x, p.y]), [[10, 10], [95, 12], [90, 80], [10, 90]]);
});
test('homography maps the rectangle corners exactly onto the quad', () => {
  const q = [{ x: 12, y: 8 }, { x: 95, y: 20 }, { x: 88, y: 79 }, { x: 5, y: 70 }], H = homography(60, 40, q);
  [[0, 0], [60, 0], [60, 40], [0, 40]].forEach(([x, y], i) => { const p = applyH(H, x, y); assert.ok(Math.hypot(p.x - q[i].x, p.y - q[i].y) < 1e-6); });
});
test('warpQuad straightens a slanted rectangle back to flat colours', () => {
  const src = img(100, 100, (x, y) => (x > 20 && x < 80 && y > 20 && y < 80 ? [200, 30, 30] : [0, 0, 0]));
  const q = [{ x: 22, y: 22 }, { x: 78, y: 22 }, { x: 78, y: 78 }, { x: 22, y: 78 }], { w, h } = quadSize(q);
  const out = warpQuad(src, q, w, h);
  for (const [x, y] of [[2, 2], [w - 3, 2], [w / 2 | 0, h / 2 | 0], [2, h - 3]]) assert.ok(out[(y * w + x) * 4] > 190, `corner ${x},${y}`);
});
test('collinear corners give a clear error instead of garbage', () => {
  assert.throws(() => homography(10, 10, [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }, { x: 20, y: 20 }]), /line/);
});
test('registry: the four new tools are implemented, no unavailable tools remain', () => {
  for (const id of ['patternstamp', 'liquify', 'pcrop', 'typemask']) assert.equal(TOOL_DEFS.find(t => t.id === id)?.status, 'implemented', id);
  assert.deepEqual(TOOL_DEFS.filter(t => t.status === 'unavailable').map(t => t.id), []);
});
test('blur dab smooths a hard edge; sharpen dab increases edge contrast; both respect the selection weight', () => {
  const mk = () => img(40, 40, (x) => (x < 20 ? [60, 60, 60, 255] : [200, 200, 200, 255]));
  const at = (im, x, y) => im.data[(y * im.width + x) * 4];
  const b = mk(); R.blurDab(b, 20, 20, 15, 1, 1);
  assert.ok(at(b, 19, 20) > 60 && at(b, 20, 20) < 200, 'edge softened');
  const s = mk(); R.sharpenDab(s, 20, 20, 15, 1, 1);
  assert.ok(at(s, 19, 20) < 60 && at(s, 20, 20) > 200, 'edge overshoots (sharper)');
  const m = mk(); R.blurDab(m, 20, 20, 15, 1, 1, () => 0);
  assert.deepEqual(Array.from(m.data), Array.from(mk().data), 'zero weight changes nothing');
});
test('registry: Blur and Sharpen are real tools', () => {
  for (const id of ['blur', 'sharpen']) assert.equal(TOOL_DEFS.find(t => t.id === id)?.status, 'implemented', id);
});
test('art history dab: repaints from the source colours as daubs (not an exact restore); deterministic; size-mismatch is ignored', () => {
  const cur = img(60, 60, () => [0, 0, 0, 255]), src = img(60, 60, (x) => (x < 30 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  R.artHistoryDab(cur, src, 15, 30, 20, 0.5, 1);
  const red = []; for (let i = 0; i < cur.data.length; i += 4) if (cur.data[i] > 100) red.push(i);
  assert.ok(red.length > 20, 'some pixels took the source red');
  assert.ok(Array.from({ length: 60 * 60 }, (_, k) => cur.data[k * 4]).filter(v => v === 0).length > 1000, 'it is a scatter, not a full restore');
  const cur2 = img(60, 60, () => [0, 0, 0, 255]); R.artHistoryDab(cur2, src, 15, 30, 20, 0.5, 1);
  assert.deepEqual(Array.from(cur2.data), Array.from(cur.data), 'same input, same result');
  const small = img(10, 10, () => [9, 9, 9, 255]); R.artHistoryDab(small, src, 5, 5, 4, 1, 1); assert.equal(small.data[0], 9);
});
test('mixer dab: paint on the brush colours the picture, and the brush picks up what it touches', () => {
  const im = img(40, 40, () => [0, 0, 255, 255]), wet = { r: 255, g: 0, b: 0, a: 255 };
  R.mixerDab(im, 20, 20, 10, 1, wet, 0.5, 0.5);
  const i = (20 * 40 + 20) * 4; assert.ok(im.data[i] > 100 && im.data[i + 2] > 100 && im.data[i] < 200, 'centre is a red/blue mix');
  assert.ok(wet.b > 50 && wet.r < 255, 'brush picked up blue');
  const before = Array.from(im.data); R.mixerDab(im, 20, 20, 10, 1, { r: 0, g: 255, b: 0, a: 255 }, 1, 0, () => 0); assert.deepEqual(Array.from(im.data), before);
});
test('registry: Art history brush and Mixer brush are real tools', () => {
  for (const id of ['arthistory', 'mixer']) assert.equal(TOOL_DEFS.find(t => t.id === id)?.status, 'implemented', id);
});
test('vertical type: one character per line, one column per text line, columns march to the left', () => {
  const cols = V.verticalColumns('AB\nC D');
  assert.deepEqual(cols.map(c => c.text), ['A\nB', 'C\n \nD']);
  assert.equal(V.columnLeft(500, 0, 40), 500); assert.equal(V.columnLeft(500, 2, 40), 420);
  assert.ok(V.columnWidth(64) > 64);
  for (const id of ['vtext', 'vtypemask']) assert.equal(TOOL_DEFS.find(t => t.id === id)?.status, 'implemented', id);
});
test('content-aware move: object moves, hole is refilled from the surroundings; extend keeps the original', () => {
  const W = 60, mk = () => img(W, W, (x, y) => (x >= 10 && x < 20 && y >= 10 && y < 20 ? [255, 0, 0, 255] : [0, 120, 0, 255]));
  const mask = { w: W, h: W, data: new Uint8ClampedArray(W * W) }; for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) mask.data[y * W + x] = 255;
  const at = (im, x, y) => Array.from(im.data.slice((y * W + x) * 4, (y * W + x) * 4 + 3));
  const a = mk(); const m2 = R.contentAwareMove(a, mask, 30, 25, false);
  assert.deepEqual(at(a, 45, 40), [255, 0, 0], 'red object arrived');
  assert.ok(at(a, 15, 15)[0] < 60, 'hole no longer red (filled from the green around it)');
  assert.equal(m2[40 * W + 45], 255, 'mask follows the object'); assert.equal(m2[15 * W + 15], 0);
  const b = mk(); R.contentAwareMove(b, mask, 30, 25, true);
  assert.deepEqual(at(b, 15, 15), [255, 0, 0], 'extend leaves the original'); assert.deepEqual(at(b, 45, 40), [255, 0, 0]);
  const c = mk(); R.contentAwareMove(c, mask, 100, 100, true); assert.deepEqual(at(c, 15, 15), [255, 0, 0], 'moving fully off-canvas is safe');
  assert.equal(TOOL_DEFS.find(t => t.id === 'camove')?.status, 'implemented');
});
if (failed) { console.log(`\n${failed} failed`); process.exit(1); } else console.log('\nall new-tool tests passed');
