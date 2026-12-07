import test from 'node:test';
import assert from 'node:assert/strict';
import { boxMean, gaussianBlur, morph, refineBuffer, refineMask, decontaminate, shiftAmount, halo, spread, DEFAULT_REFINE } from '../src/editor/algo/matting.ts';

const W = 96, H = 40;
/** Foreground (left) to background (right) across a Gaussian-blurred edge at x = 48 (true alpha returned). */
function blurredEdge(sigma) {
  const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
  const a = [0.9, 0.8, 0.2], b = [0.1, 0.2, 0.6], alpha = new Float32Array(W * H), px = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const al = 0.5 * (1 - erf((x + 0.5 - 48) / (sigma * Math.SQRT2))); alpha[y * W + x] = al; for (let c = 0; c < 3; c++) px[(y * W + x) * 3 + c] = a[c] * al + b[c] * (1 - al); }
  return { img: { w: W, h: H, px }, alpha };
}
const binary = () => Float32Array.from({ length: W * H }, (_, i) => ((i % W) < 48 ? 1 : 0));
const err = (m, t) => { let e = 0; for (let i = 0; i < m.length; i++) e += Math.abs(m[i] - t[i]); return e / m.length; };
const P = over => ({ ...DEFAULT_REFINE, ...over });

test('boxMean averages a clipped window', () => {
  const src = Float32Array.from({ length: 25 }, (_, i) => i), m = boxMean(src, 5, 5, 1);
  assert.ok(Math.abs(m[12] - 12) < 1e-5);                       // centre: symmetric window of a linear ramp
  assert.ok(Math.abs(m[0] - (0 + 1 + 5 + 6) / 4) < 1e-5);       // corner: clipped to 2x2
});
test('gaussian blur keeps the mean and flattens a spike', () => {
  const s = new Float32Array(21 * 21); s[10 * 21 + 10] = 1; const b = gaussianBlur(s, 21, 21, 2);
  assert.ok(Math.abs(b.reduce((a, c) => a + c, 0) - 1) < 1e-3); assert.ok(b[10 * 21 + 10] < 0.1);
});
test('morph grows and shrinks by about r pixels', () => {
  const s = new Float32Array(41 * 41); for (let y = 15; y < 26; y++) for (let x = 15; x < 26; x++) s[y * 41 + x] = 1;
  const g = morph(s, 41, 41, 4, true), e = morph(s, 41, 41, 2, false);
  assert.equal(g[20 * 41 + 11], 1); assert.equal(g[20 * 41 + 10], 0);       // 4 px to the left of x = 15
  assert.equal(e[20 * 41 + 17], 1); assert.equal(e[20 * 41 + 16], 0);       // eroded 2 px
});
test('guided-filter refinement moves a hard mask toward the true soft alpha', () => {
  const { img, alpha } = blurredEdge(3), m = binary(), base = err(m, alpha);
  const r = refineBuffer(img, m, W, H, P({ radius: 8 }));
  assert.ok(err(r, alpha) < base * 0.5, `before ${base.toFixed(4)} after ${err(r, alpha).toFixed(4)}`);
  const smart = refineBuffer(img, m, W, H, P({ radius: 8, smartRadius: true })); assert.ok(err(smart, alpha) < base);
  // far from the edge nothing changes
  assert.equal(r[20 * W + 5], 1); assert.equal(r[20 * W + 90], 0);
});
test('radius 0 and no other settings leaves the mask alone', () => {
  const { img } = blurredEdge(3), m = binary(); assert.deepEqual(Array.from(refineBuffer(img, m, W, H, P({}))), Array.from(m));
});
test('feather softens, contrast sharpens, shift edge moves the border', () => {
  const m = binary(), f = refineBuffer(null, m, W, H, P({ feather: 8 }));
  assert.ok(f[20 * W + 47] < 1 && f[20 * W + 48] > 0 && f[20 * W + 47] > f[20 * W + 52]);
  const c = refineBuffer(null, f, W, H, P({ contrast: 100 })); assert.ok(c[20 * W + 46] > f[20 * W + 46] && c[20 * W + 50] < f[20 * W + 50]);
  const grow = refineBuffer(null, m, W, H, P({ shiftEdge: 100 })), shrink = refineBuffer(null, m, W, H, P({ shiftEdge: -100 }));
  assert.equal(shiftAmount(P({ shiftEdge: 100 })), 4);
  assert.equal(grow[20 * W + 51], 1); assert.equal(grow[20 * W + 52], 0); assert.equal(shrink[20 * W + 43], 1); assert.equal(shrink[20 * W + 44], 0);
  const half = refineBuffer(null, m, W, H, P({ shiftEdge: 12.5 })); assert.ok(half[20 * W + 47] === 1 && Math.abs(half[20 * W + 48] - 0.5) < 1e-6 && half[20 * W + 49] === 0, 'fractional shift blends: ' + half[20 * W + 48]);
});
test('refineMask on a crop matches refining the whole picture', () => {
  const { img } = blurredEdge(2), p = P({ radius: 6, smooth: 30, feather: 3, shiftEdge: 25 });
  const m = new Float32Array(W * H); for (let y = 8; y < 32; y++) for (let x = 20; x < 60; x++) m[y * W + x] = 1;
  const full = refineBuffer(img, m, W, H, p), crop = refineMask(img, m, W, H, p);
  let e = 0; for (let i = 0; i < full.length; i++) e = Math.max(e, Math.abs(full[i] - crop[i]));
  assert.ok(e < 0.02, 'max diff ' + e);
  assert.ok(halo(p) >= spread(p) - 2);
  assert.deepEqual(Array.from(refineMask(img, new Float32Array(W * H), W, H, p)), Array.from(new Float32Array(W * H)));   // empty mask stays empty
});
test('decontaminate pulls fringe colour toward the selected interior', () => {
  const w = 40, h = 10, rgba = new Uint8ClampedArray(w * h * 4), alpha = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; alpha[i] = x < 18 ? 1 : x < 22 ? 0.5 - (x - 18) * 0.12 : 0; rgba.set(x < 18 ? [200, 40, 40, 255] : [30, 200, 30, 255], i * 4); }   // red subject, green background spill in the fringe
  const before = rgba[20 * 0 + 19 * 4 + 1], n = decontaminate(rgba, alpha, w, h, 4, 100);
  assert.ok(n > 0); assert.ok(rgba[19 * 4 + 1] < before, 'green spill reduced'); assert.equal(rgba[5 * 4], 200);   // interior untouched
  assert.equal(decontaminate(rgba, alpha, w, h, 4, 0), 0);
});
