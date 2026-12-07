import assert from 'node:assert';
import zlib from 'node:zlib';
import { planInput, toTensor, resizeMap, makeDepthMap, normalize, boxBlur, guidedSmooth, applyDepthEdit, NEUTRAL_EDIT, toGray8, toGray16, depthHistogram, falseColor, depthBlur, depthFog, depthGrade, depthMask, depthMetadata, depthMetadataFields } from '../src/editor/depth.ts';
import { encodePng16Gray, encodeTiffGray16 } from '../src/editor/encoders.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('PASS ', name); };

t('planInput: longest side 518, both sides multiples of 14, aspect kept', () => {
  assert.deepStrictEqual(planInput(1000, 500), { w: 518, h: 266 });
  const p = planInput(333, 777); assert.ok(p.w % 14 === 0 && p.h % 14 === 0 && p.h === 518);
  assert.ok(planInput(1, 1).w >= 14);
});
t('toTensor: ImageNet normalisation, NCHW order', () => {
  const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
  const o = toTensor(px, 2, 1);
  assert.ok(Math.abs(o[0] - (1 - 0.485) / 0.229) < 1e-5);          // R of pixel 0
  assert.ok(Math.abs(o[1] - (0 - 0.485) / 0.229) < 1e-5);          // R of pixel 1
  assert.ok(Math.abs(o[2] - (0 - 0.456) / 0.224) < 1e-5);          // G of pixel 0
  assert.ok(Math.abs(o[3] - (1 - 0.456) / 0.224) < 1e-5);          // G of pixel 1
});
t('resizeMap keeps constants and corners, and doubles size', () => {
  const r = resizeMap(new Float32Array([0, 1, 2, 3]), 2, 2, 4, 4); assert.strictEqual(r.length, 16);
  assert.ok(r[0] === 0 && r[15] === 3); assert.ok(resizeMap(new Float32Array(9).fill(5), 3, 3, 7, 5).every(v => Math.abs(v - 5) < 1e-6));
});
t('normalize: raw untouched, 1 = nearest, flat map is zeros, NaN rejected', () => {
  const raw = new Float32Array([2, 4, 6, 10]), m = makeDepthMap(raw, 2, 2), nn = normalize(m);
  assert.deepStrictEqual(Array.from(nn), [0, 0.25, 0.5, 1]); assert.deepStrictEqual(Array.from(m.raw), [2, 4, 6, 10]);
  assert.ok(normalize(makeDepthMap(new Float32Array(4).fill(3), 2, 2)).every(v => v === 0));
  assert.throws(() => makeDepthMap(new Float32Array([1, NaN]), 2, 1), /invalid numbers/);
});
t('boxBlur conserves a constant and smooths a spike', () => {
  assert.ok(boxBlur(new Float32Array(25).fill(0.4), 5, 5, 2).every(v => Math.abs(v - 0.4) < 1e-6));
  const s = new Float32Array(25); s[12] = 1; const b = boxBlur(s, 5, 5, 1); assert.ok(b[12] < 1 && b[12] > 0 && b[11] > 0);
});
t('guidedSmooth smooths noise but keeps a depth step that matches a photo edge', () => {
  const w = 20, h = 4, d = new Float32Array(w * h), px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { d[y * w + x] = (x < 10 ? 0.2 : 0.8) + (((x + y) % 2) ? 0.04 : -0.04); const v = x < 10 ? 30 : 220; px.set([v, v, v, 255], (y * w + x) * 4); }
  const o = guidedSmooth(d, px, w, h, 3);
  assert.ok(Math.abs(o[5] - o[6]) < 0.03, 'noise reduced'); assert.ok(o[w * 1 + 12] - o[w * 1 + 7] > 0.5, 'step kept');
});
t('applyDepthEdit: neutral is identity; invert, black/white points, gamma, contrast', () => {
  const d = new Float32Array([0, 0.25, 0.5, 1]);
  assert.deepStrictEqual(Array.from(applyDepthEdit(d, 4, 1, NEUTRAL_EDIT)), Array.from(d));
  assert.deepStrictEqual(Array.from(applyDepthEdit(d, 4, 1, { ...NEUTRAL_EDIT, invert: true })), [1, 0.75, 0.5, 0]);
  const lv = applyDepthEdit(d, 4, 1, { ...NEUTRAL_EDIT, black: 0.25, white: 0.5 }); assert.deepStrictEqual([lv[0], lv[1], lv[2], lv[3]], [0, 0, 1, 1]);
  assert.ok(applyDepthEdit(d, 4, 1, { ...NEUTRAL_EDIT, gamma: 2 })[1] > 0.25);
  assert.ok(applyDepthEdit(d, 4, 1, { ...NEUTRAL_EDIT, contrast: 1 })[1] < 0.25);
  assert.strictEqual(d[1], 0.25, 'input not mutated');
});
t('gray conversions and histogram', () => {
  assert.deepStrictEqual(Array.from(toGray8(new Float32Array([0, 0.5, 1, 2]))), [0, 128, 255, 255]);
  assert.deepStrictEqual(Array.from(toGray16(new Float32Array([0, 0.5, 1]))), [0, 32768, 65535]);
  const h = depthHistogram(new Float32Array([0, 0, 1])); assert.ok(h[0] === 2 && h[255] === 1);
});
t('falseColor: far and near differ, alpha opaque', () => {
  const c = falseColor(new Float32Array([0, 1])); assert.notDeepStrictEqual(Array.from(c.slice(0, 3)), Array.from(c.slice(4, 7))); assert.ok(c[3] === 255 && c[7] === 255);
});
t('depthBlur: in-focus pixels untouched, far pixels blurred, background mode leaves foreground sharp', () => {
  const w = 16, h = 16, px = new Uint8ClampedArray(w * h * 4), d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (x + y) % 2 ? 255 : 0, i = y * w + x; px.set([v, v, v, 255], i * 4); d[i] = x < 8 ? 1 : 0; }
  const out = depthBlur(px, w, h, d, { focus: 1, range: 0.1, maxRadius: 3, mode: 'depth' });
  assert.strictEqual(out[(4 * w + 2) * 4], px[(4 * w + 2) * 4], 'focus area untouched');
  const far = out[(4 * w + 12) * 4]; assert.ok(far > 60 && far < 200, 'far area blurred: ' + far);
  const inv = new Float32Array(d.map(v => 1 - v)), bg = depthBlur(px, w, h, inv, { focus: 0, range: 0.1, maxRadius: 3, mode: 'background' });
  assert.ok(bg[(4 * w + 12) * 4] === px[(4 * w + 12) * 4], 'near side sharp in background mode');
});
t('depthFog and depthGrade act by depth', () => {
  const px = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]), d = new Float32Array([1, 0]);
  const f = depthFog(px, d, [255, 255, 255], 1); assert.strictEqual(f[0], 100); assert.strictEqual(f[4], 255);
  const g = depthGrade(px, d, [255, 128, 128], [128, 128, 255], 1); assert.ok(g[0] > g[4] && g[6] > g[2]);
});
t('depthMask selects a depth range with feather', () => {
  const m = depthMask(new Float32Array([0.1, 0.5, 0.9]), 3, 1, 0.4, 0.6, 0.1); assert.strictEqual(m.data[1], 255); assert.strictEqual(m.data[0], 0); assert.strictEqual(m.data[2], 0);
});
{ const name = '16-bit exports keep full precision and carry honest metadata';
  const g = toGray16(new Float32Array([0, 1 / 3, 2 / 3, 1])), meta = depthMetadata({ model: 'Depth Anything V2 Small', sha256: 'ab', date: '2026-01-01', normalization: 'min-max', edits: 'none' });
  assert.ok(/RELATIVE/.test(meta) && /not metric/.test(meta));
  const f = depthMetadataFields({ model: 'Depth Anything V2 Small', sha256: 'ab', date: '2026-01-01', normalization: 'min-max', edits: 'none' });
  const png = await encodePng16Gray(g, 2, 2, async raw => new Uint8Array(zlib.deflateSync(raw)), f);
  assert.ok(Buffer.from(png).includes('not metric')); assert.ok(Buffer.from(png).includes('Checkpoint SHA-256'));
  const tif = encodeTiffGray16(g, 2, 2, meta); assert.ok(tif.length > 8 + g.length * 2); n++; console.log('PASS ', name); }
console.log(`all ${n} depth tests passed`);
