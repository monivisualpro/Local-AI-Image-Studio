// Tests for the PatchMatch/EM content-aware completion ported from PhotoCraft (see NOTICES.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { complete, bestOffset, synthesize, edt } from '../src/editor/algo/inpaint.ts';

const W = 64, H = 64;
/** Vertical stripes, period 8, 1 channel. */
const stripes = () => { const a = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = (x % 8) < 4 ? 40 : 200; return a; };
const rect = (x0, y0, x1, y1) => { const m = new Uint8Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * W + x] = 1; return m; };
const err = (a, b, m) => { let e = 0, n = 0; for (let i = 0; i < m.length; i++) if (m[i]) { e += Math.abs(a[i] - b[i]); n++; } return e / n; };

test('edt: distance to nearest set pixel', () => {
  const m = new Uint8Array(25); m[12] = 1; const d = edt(m, 5, 5);
  assert.equal(d[12], 0); assert.ok(Math.abs(d[13] - 1) < 1e-4); assert.ok(Math.abs(d[0] - Math.SQRT2 * 2) < 1e-3);
});

test('complete: restores striped texture inside a hole', () => {
  const truth = stripes(), hole = rect(24, 24, 40, 40), img = truth.slice();
  for (let i = 0; i < img.length; i++) if (hole[i]) img[i] = 128;
  const out = complete(W, H, 1, img, hole);
  assert.ok(out);
  // outside the hole nothing changes
  for (let i = 0; i < img.length; i++) if (!hole[i]) assert.equal(out[i], img[i]);
  // inside: far closer to the true stripes than the grey fill, and strongly bimodal (copied texture, not blur)
  assert.ok(err(out, truth, hole) < 40, 'mean error ' + err(out, truth, hole));
  let extreme = 0, n = 0; for (let i = 0; i < out.length; i++) if (hole[i]) { n++; if (out[i] < 70 || out[i] > 170) extreme++; }
  assert.ok(extreme / n > 0.8, 'texture is copied, not averaged');
});

test('complete: thin hole (scratch) gets filled', () => {
  const truth = stripes(), hole = rect(10, 30, 54, 32), img = truth.slice();
  for (let i = 0; i < img.length; i++) if (hole[i]) img[i] = 0;
  const out = complete(W, H, 1, img, hole);
  assert.ok(out); assert.ok(err(out, truth, hole) < 40);
});

test('complete: nothing to copy from returns null; empty hole returns copy', () => {
  const img = new Float32Array(W * H).fill(10), all = new Uint8Array(W * H).fill(1);
  assert.equal(complete(W, H, 1, img, all), null);
  const same = complete(W, H, 1, img, new Uint8Array(W * H));
  assert.deepEqual(Array.from(same), Array.from(img));
});

test('complete: 3 channels fill keeps colour relationship', () => {
  const img = new Float32Array(W * H * 3), hole = rect(20, 20, 30, 30);
  for (let i = 0; i < W * H; i++) { const v = (i % W) % 8 < 4 ? 1 : 0; img[i * 3] = v ? 200 : 20; img[i * 3 + 1] = v ? 100 : 10; img[i * 3 + 2] = v ? 50 : 5; }
  const t = img.slice(); for (let i = 0; i < W * H; i++) if (hole[i]) img[i * 3] = img[i * 3 + 1] = img[i * 3 + 2] = 99;
  const out = complete(W, H, 3, img, hole); assert.ok(out);
  for (let i = 0; i < W * H; i++) if (hole[i]) assert.ok(Math.abs(out[i * 3 + 1] * 2 - out[i * 3]) < 30);
  let e = 0, n = 0; for (let i = 0; i < W * H; i++) if (hole[i]) { e += Math.abs(out[i * 3] - t[i * 3]); n++; }
  assert.ok(e / n < 70);
});

test('bestOffset: finds a displacement that is a multiple of the stripe period', () => {
  const img = stripes(), hole = rect(28, 28, 36, 36), off = bestOffset(W, H, 1, img, hole, 4, 24);
  assert.ok(off); assert.equal(((off[0] % 8) + 8) % 8, 0);
});

test('synthesize: fills hole with copied texture, leaves outside alone', () => {
  const truth = stripes(), hole = rect(20, 20, 44, 44), img = truth.slice();
  for (let i = 0; i < img.length; i++) if (hole[i]) img[i] = 0;
  const out = synthesize(W, H, 1, img, hole, 12, 7);
  for (let i = 0; i < img.length; i++) if (!hole[i]) assert.equal(out[i], img[i]);
  let vals = new Set(); for (let i = 0; i < out.length; i++) if (hole[i]) vals.add(Math.round(out[i]));
  assert.ok([...vals].every(v => v === 40 || v === 200), 'only source values appear: ' + [...vals].join(','));
});
