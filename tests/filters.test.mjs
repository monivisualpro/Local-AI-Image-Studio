import assert from 'node:assert';
import { runFilter, addNoise, pixelate, findEdges, sepia, solarize, vignette, twirl, ripple, FILTER_LABEL } from '../src/editor/filters.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('PASS ', name); };
const flat = (w, h, v) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i += 4) d.set([v, v, v, 255], i); return { data: d, width: w, height: h }; };
t('every filter kind has a label and runs', () => { for (const k of Object.keys(FILTER_LABEL)) { const o = runFilter(k, flat(8, 8, 120), 30); assert.strictEqual(o.data.length, 8 * 8 * 4); } });
t('noise is repeatable, changes pixels, keeps alpha and skips transparent pixels', () => {
  const a = flat(16, 16, 128); a.data[3] = 0; const x = addNoise(a, 50), y = addNoise(a, 50);
  assert.deepStrictEqual(Array.from(x.data), Array.from(y.data)); assert.ok(x.data.some((v, i) => i % 4 === 0 && v !== 128)); assert.strictEqual(x.data[3], 0); assert.strictEqual(x.data[0], 128);
});
t('pixelate averages each cell', () => { const i = flat(4, 2, 0); i.data.set([100, 100, 100, 255], 0); i.data.set([200, 200, 200, 255], 4); const o = pixelate(i, 2); assert.strictEqual(o.data[0], o.data[4]); assert.ok(Math.abs(o.data[0] - 75) <= 1); });
t('find edges: flat is white, a step is dark at the edge', () => {
  assert.ok(findEdges(flat(6, 6, 90), 50).data.every((v, i) => i % 4 === 3 || v === 255));
  const s = flat(6, 1, 0); for (let x = 3; x < 6; x++) s.data.set([255, 255, 255, 255], x * 4); const o = findEdges(s, 50); assert.ok(o.data[2 * 4] < 100 && o.data[0] === 255);
});
t('sepia 100 warms, 0 leaves unchanged; solarize inverts above threshold; vignette darkens corners only', () => {
  const g = flat(4, 4, 128); assert.ok(sepia(g, 100).data[0] > sepia(g, 100).data[2]); assert.deepStrictEqual(Array.from(sepia(g, 0).data), Array.from(g.data));
  assert.strictEqual(solarize(flat(2, 2, 200), 50).data[0], 55); assert.strictEqual(solarize(flat(2, 2, 50), 50).data[0], 50);
  const v = vignette(flat(21, 21, 200), 100); assert.strictEqual(v.data[(10 * 21 + 10) * 4], 200); assert.ok(v.data[0] < 150);
});
t('ripple and twirl move colour but never alpha, and twirl leaves the corners alone', () => {
  const i = flat(20, 20, 0); for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) i.data.set([x * 12, 0, 0, x < 3 ? 0 : 255], (y * 20 + x) * 4);
  for (const f of [ripple, twirl]) { const o = f(i, 80); for (let p = 3; p < o.data.length; p += 4) assert.strictEqual(o.data[p], i.data[p]); assert.ok(o.data.some((v, k) => v !== i.data[k])); }
  assert.strictEqual(twirl(i, 100).data[0], i.data[0]);
});
console.log(`all ${n} filter tests passed`);
