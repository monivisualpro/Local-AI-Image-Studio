import assert from 'node:assert/strict';
import { defaultBrush, rasterDab, dualLevel, wetEdgeAlpha, cloneBrush } from '../src/editor/algo/brushEngine.ts';
import { extrasToJson, extrasFromJson, defaultExtras } from '../src/editor/algo/brushExtras.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const dab = (cx, cy, r) => ({ cx, cy, radius: r, alpha: 1, angle: 0, roundness: 1, flipX: false, flipY: false, opacity: 1, color: [0, 0, 0, 1], depth: 1, index: 0 });
const sum = tile => tile.cov.reduce((a, b) => a + b, 0);
t('wet edge curve: 0 stays 0, centre thinned, ring lifted, amount 0 = identity', () => {
  assert.equal(wetEdgeAlpha(0, 1), 0); assert.ok(wetEdgeAlpha(1, 1) < 0.4); assert.ok(wetEdgeAlpha(0.5, 1) > 0.7); assert.equal(wetEdgeAlpha(0.37, 0), 0.37);
  for (let a = 0; a <= 1; a += 0.05) { const v = wetEdgeAlpha(a, 0.7); assert.ok(v >= 0 && v <= 1); }
});
t('dual brush off leaves the dab untouched', () => { const b = defaultBrush(), a = rasterDab(dab(50, 50, 20), b), c = rasterDab(dab(50, 50, 20), { ...b, dual: { ...b.dual, enabled: false } }); assert.deepEqual([...a.cov], [...c.cov]); });
t('dual brush only removes paint (multiply) and leaves holes', () => {
  const b = defaultBrush(), plain = rasterDab(dab(50, 50, 20), b); b.dual.enabled = true; const d = rasterDab(dab(50, 50, 20), b);
  assert.ok(sum(d) < sum(plain) * 0.9, 'paint should be reduced'); assert.ok(sum(d) > 0);
  let holes = 0; for (let i = 0; i < d.cov.length; i++) { assert.ok(d.cov[i] <= plain.cov[i] + 1e-6); if (plain.cov[i] > 0.9 && d.cov[i] < 0.05) holes++; } assert.ok(holes > 20, 'holes ' + holes);
});
t('dual field is position based: overlapping dabs give identical coverage at the same pixel', () => {
  const b = defaultBrush(), p1 = rasterDab(dab(50, 50, 20), b), p2 = rasterDab(dab(56, 50, 20), b); b.dual.enabled = true; const a = rasterDab(dab(50, 50, 20), b), c = rasterDab(dab(56, 50, 20), b);
  let compared = 0, varied = 0;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    const gx = a.x0 + x, gy = a.y0 + y, cx = gx - c.x0, cy = gy - c.y0; if (cx < 0 || cy < 0 || cx >= c.w || cy >= c.h) continue;
    if (p1.cov[y * a.w + x] > 0.999 && p2.cov[cy * c.w + cx] > 0.999) { compared++; assert.ok(Math.abs(a.cov[y * a.w + x] - c.cov[cy * c.w + cx]) < 2e-3); if (a.cov[y * a.w + x] < 0.5) varied++; }
  }
  assert.ok(compared > 100 && varied > 5, `compared ${compared}, holes ${varied}`);
});
t('dual brush is deterministic and the seed changes the pattern', () => {
  const b = defaultBrush(); b.dual.enabled = true; const a = rasterDab(dab(50, 50, 20), b), a2 = rasterDab(dab(50, 50, 20), b); assert.deepEqual([...a.cov], [...a2.cov]);
  const b2 = cloneBrush(b); b2.seed = 77; assert.notDeepEqual([...rasterDab(dab(50, 50, 20), b2).cov], [...a.cov]);
});
t('dual brush modes differ and depth 0 is a no-op', () => {
  const b = defaultBrush(); b.dual.enabled = true; const plain = rasterDab(dab(50, 50, 20), defaultBrush());
  b.dual.depth = 0; assert.deepEqual([...rasterDab(dab(50, 50, 20), b).cov], [...plain.cov]);
  b.dual.depth = 1; const m = sum(rasterDab(dab(50, 50, 20), b)); b.dual.mode = 'hardMix'; assert.notEqual(sum(rasterDab(dab(50, 50, 20), b)), m);
});
t('settings JSON round trip keeps dual and wet edges; bad values fall back', () => {
  const e = defaultExtras(); e.dual.enabled = true; e.dual.tip = 'star'; e.dual.count = 3; e.wetEdges = { enabled: true, amount: 0.4 };
  const r = extrasFromJson(JSON.parse(JSON.stringify(extrasToJson(e)))); assert.deepEqual(r.dual, e.dual); assert.deepEqual(r.wetEdges, e.wetEdges);
  const bad = extrasFromJson({ dual: { tip: 'nope', size: 99, count: 50, mode: 'x' }, wetEdges: { amount: -4 } }); assert.equal(bad.dual.tip, 'spatter'); assert.equal(bad.dual.size, 2); assert.equal(bad.dual.count, 4); assert.equal(bad.dual.mode, 'multiply'); assert.equal(bad.wetEdges.amount, 0);
  const old = extrasFromJson({ tip: 'chalk' }); assert.equal(old.dual.enabled, false); assert.equal(old.wetEdges.enabled, false);
});
console.log(n + ' passed');
import { tipFromPixels, setCustomTip, hasCustomTip, tipBitmap } from '../src/editor/algo/brushEngine.ts';
{
  const t2 = (name, f) => { f(); console.log('ok', name); };
  t2('custom tip: dark+opaque paints, light/transparent does not, centred in a square', () => {
    const w = 8, h = 4, d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { d.set(i % w < 4 ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4); }
    const g = tipFromPixels(d, w, h); assert.equal(g.w, 8); assert.equal(g.h, 8);
    assert.ok(g.data[4 * 8 + 1] > 0.99, 'dark left half paints'); assert.ok(g.data[4 * 8 + 6] < 0.01, 'white right half does not'); assert.equal(g.data[0], 0, 'padding is empty');
  });
  t2('custom tip drives the dab; without one the round tip is used', () => {
    setCustomTip(null); assert.equal(hasCustomTip(), false); const b = defaultBrush(); b.tip = 'custom'; const roundish = rasterDab(dab(50, 50, 20), b);
    const d = new Uint8ClampedArray(16 * 16 * 4); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) d.set(x < 8 ? [0, 0, 0, 255] : [0, 0, 0, 0], (y * 16 + x) * 4);
    setCustomTip(tipFromPixels(d, 16, 16)); assert.ok(tipBitmap('custom')); const c = rasterDab(dab(50, 50, 20), b);
    const at = (t, x, y) => t.cov[(y - t.y0) * t.w + (x - t.x0)];
    assert.ok(at(c, 40, 50) > 0.9 && at(c, 60, 50) < 0.05, 'left half painted, right half empty'); assert.ok(at(roundish, 60, 50) > 0.5); setCustomTip(null);
  });
}
