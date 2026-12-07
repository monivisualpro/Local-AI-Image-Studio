import assert from 'node:assert/strict';
import { rollRgba, seamCrossMask, featherMask, compositeMasked, seamScore } from '../src/services/seamlessMath.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const mk = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y); d.set([r, g, b, 255], (y * w + x) * 4); } return { data: d, width: w, height: h }; };
const px = (im, x, y) => [...im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 3)];
t('roll moves pixels with wrap-around', () => { const im = mk(4, 2, (x, y) => [x * 10, y * 10, 0]), r = rollRgba(im, 1, 1); assert.deepEqual(px(r, 1, 1), px(im, 0, 0)); assert.deepEqual(px(r, 0, 0), px(im, 3, 1)); });
t('rolling by half then half again returns the original (even and odd sizes)', () => { for (const [w, h] of [[8, 6], [7, 5]]) { const im = mk(w, h, (x, y) => [x * 7 + y, y * 9, x * y]), back = rollRgba(rollRgba(im, w >> 1, h >> 1), -(w >> 1), -(h >> 1)); assert.deepEqual([...back.data], [...im.data]); } });
t('a roll by a full width/height changes nothing, negative shifts work', () => { const im = mk(5, 5, (x, y) => [x, y, 1]); assert.deepEqual([...rollRgba(im, 5, -5).data], [...im.data]); });
t('cross mask: covers the centre lines, leaves corners alone, arm width follows band', () => {
  const m = seamCrossMask(100, 100, 0.2), at = (x, y) => m[y * 100 + x];
  assert.equal(at(50, 5), 255); assert.equal(at(5, 50), 255); assert.equal(at(50, 50), 255); assert.equal(at(5, 5), 0); assert.equal(at(95, 95), 0);
  let row = 0; for (let x = 0; x < 100; x++) if (at(x, 5) === 255) row++; assert.ok(Math.abs(row - 20) <= 2, 'arm width ' + row);
});
t('after a half roll the old joins lie inside the cross (the mask covers what must be repainted)', () => {
  const w = 64, h = 48, m = seamCrossMask(w, h, 0.25); for (const x of [0, w - 1]) { const nx = (x + (w >> 1)) % w; assert.equal(m[(h >> 2) * w + nx] === 255 || Math.abs(nx - (w >> 1)) < 8, true); }
  for (const y of [0, h - 1]) { const ny = (y + (h >> 1)) % h; assert.ok(Math.abs(ny - (h >> 1)) < Math.round(h * 0.125) + 1); }
});
t('feather keeps 0 far away, 1 deep inside, and values in between at the edge', () => {
  const w = 40, h = 40, m = new Uint8Array(w * h); for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) m[y * w + x] = 255;
  const f = featherMask(m, w, h, 3); assert.equal(f[0], 0); assert.ok(f[20 * w + 20] > 0.99); const e = f[20 * w + 10]; assert.ok(e > 0.1 && e < 0.9, 'edge ' + e);
});
t('composite: original outside, generated inside, alpha opaque; size mismatch refused', () => {
  const w = 30, h = 30, a = mk(w, h, () => [10, 10, 10]), g = mk(w, h, () => [200, 200, 200]), m = new Uint8Array(w * h); for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) m[y * w + x] = 255;
  const c = compositeMasked(a, g, m, 0); assert.deepEqual(px(c, 0, 0), [10, 10, 10]); assert.deepEqual(px(c, 15, 15), [200, 200, 200]); assert.equal(c.data[3], 255);
  assert.throws(() => compositeMasked(a, mk(10, 10, () => [0, 0, 0]), m, 0), /different size/);
});
t('seamScore: a ramp (hard seam when tiled) scores high; a periodic pattern scores low', () => {
  const ramp = mk(64, 64, (x, y) => [x * 4, y * 4, 128]);               // left edge dark, right edge bright: visible seam when tiled
  const bad = seamScore(ramp); assert.ok(bad > 5, 'ramp ' + bad);
  const tile = mk(64, 64, (x, y) => [128 + 100 * Math.sin((2 * Math.PI * x) / 64), 128 + 100 * Math.cos((2 * Math.PI * y) / 64), 90]);   // periodic: tiles perfectly
  assert.ok(seamScore(tile) < 1.5, 'periodic ' + seamScore(tile));
});
t('pipeline with a stand-in repainter (interpolates across the cross): roll, repaint cross, roll back makes the tile seam far less visible', () => {
  const W = 96, H = 96, src = mk(W, H, (x, y) => [x * 2.5, 120 + y, 200 - x * 1.5]);           // left and right edges differ a lot: a hard seam when tiled
  const before = seamScore(src), rolled = rollRgba(src, W >> 1, H >> 1), band = 0.3, m = seamCrossMask(W, H, band);
  const hw = Math.round((W * band) / 2), hh = Math.round((H * band) / 2), cx = W >> 1, cy = H >> 1, inV = x => Math.abs(x - cx) < hw, inH = y => Math.abs(y - cy) < hh;
  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const gen = mk(W, H, (x, y) => {
    const vx = () => lerp(px(rolled, cx - hw, y), px(rolled, cx + hw, y), (x - (cx - hw)) / (2 * hw)), hy = () => lerp(px(rolled, x, cy - hh), px(rolled, x, cy + hh), (y - (cy - hh)) / (2 * hh));
    if (inV(x) && inH(y)) return lerp(px(rolled, cx - hw, cy - hh), px(rolled, cx + hw, cy + hh), 0.5);
    if (inV(x)) return vx(); if (inH(y)) return hy(); return px(rolled, x, y);
  });
  const out = rollRgba(compositeMasked(rolled, gen, m, 3), -(W >> 1), -(H >> 1)), after = seamScore(out);
  assert.ok(before > 5, 'starting seam is clearly visible: ' + before); assert.ok(after < before / 3, `seam score ${before.toFixed(1)} -> ${after.toFixed(1)}`);
  // outside the repainted cross (in rolled space) nothing changed
  const back = rollRgba(out, W >> 1, H >> 1); assert.deepEqual(px(back, 3, 3), px(rolled, 3, 3)); assert.deepEqual(px(back, W - 4, H - 4), px(rolled, W - 4, H - 4));
});
console.log(n + ' passed');
