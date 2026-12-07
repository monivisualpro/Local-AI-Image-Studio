// Tests for the PhotoCraft-model retouch operations (Poisson heal, content-aware / texture / proximity spot heal).
import test from 'node:test';
import assert from 'node:assert/strict';
import { healFromSource, spotHeal } from '../src/editor/algo/retouchOps.ts';

const W = 80, H = 60;
const make = (fn) => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = fn(x, y), i = (y * W + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255; } return { data: d, width: W, height: H }; };
const cov = (x0, y0, x1, y1) => { const m = new Uint8ClampedArray(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * W + x] = 255; return m; };
const px = (img, x, y) => { const i = (y * W + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
const stripes = (x, y) => (x % 8) < 4 ? [40, 90, 150] : [200, 190, 180];

test('healFromSource keeps source texture but takes the destination tone', () => {
  // left half bright texture, right half darker texture of the same pattern
  const base = (x, y) => { const t = (x + y) % 4 < 2 ? 12 : -12; const b = x < 40 ? 180 : 100; return [b + t, b + t, b + t]; };
  const img = make(base), snap = { data: new Uint8ClampedArray(img.data), width: W, height: H };
  const r = healFromSource(img, cov(50, 20, 60, 30), snap, -30, 0, 1);   // source: the bright area at x 20..30
  assert.ok(r);
  // texture (alternating) is kept inside the healed block, mean colour is the dark surroundings (~100), not bright (~180)
  let m = 0, n = 0, lo = 255, hi = 0; for (let y = 22; y < 28; y++) for (let x = 52; x < 58; x++) { const v = px(img, x, y)[0]; m += v; n++; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  m /= n; assert.ok(Math.abs(m - 100) < 20, 'mean ' + m); assert.ok(hi - lo >= 15, 'texture kept ' + (hi - lo));
  // outside the coverage nothing changed
  assert.deepEqual(px(img, 49, 25), px(snap, 49, 25)); assert.deepEqual(px(img, 60, 25), px(snap, 60, 25));
});

test('healFromSource: zero strength and empty coverage change nothing; source off-image is skipped', () => {
  const img = make(stripes), snap = { data: new Uint8ClampedArray(img.data), width: W, height: H };
  assert.equal(healFromSource(img, new Uint8ClampedArray(W * H), snap, 8, 0), null);
  healFromSource(img, cov(10, 10, 20, 20), snap, 8, 0, 0); assert.deepEqual(Array.from(img.data), Array.from(snap.data));
  assert.equal(healFromSource(img, cov(10, 10, 20, 20), snap, 1000, 0), null);
});

test('spotHeal (content-aware) removes a blemish from striped texture', () => {
  const img = make(stripes), truth = new Uint8ClampedArray(img.data);
  for (let y = 25; y < 33; y++) for (let x = 36; x < 46; x++) { const i = (y * W + x) * 4; img.data[i] = 255; img.data[i + 1] = 0; img.data[i + 2] = 0; }
  const r = spotHeal(img, cov(36, 25, 46, 33), 'content'); assert.ok(r);
  let e = 0, n = 0; for (let y = 25; y < 33; y++) for (let x = 36; x < 46; x++) { const i = (y * W + x) * 4; e += Math.abs(img.data[i] - truth[i]) + Math.abs(img.data[i + 1] - truth[i + 1]); n++; }
  assert.ok(e / n < 60, 'mean abs error ' + e / n);
  assert.deepEqual(px(img, 10, 10), [40, 90, 150].map((v, k) => truth[(10 * W + 10) * 4 + k]));   // untouched elsewhere
});

test('spotHeal modes texture and proximity both produce a clean fill', () => {
  for (const mode of ['texture', 'proximity']) {
    const img = make(stripes), truth = new Uint8ClampedArray(img.data);
    for (let y = 25; y < 35; y++) for (let x = 30; x < 42; x++) { const i = (y * W + x) * 4; img.data[i] = 255; img.data[i + 1] = 0; img.data[i + 2] = 255; }
    const r = spotHeal(img, cov(30, 25, 42, 35), mode); assert.ok(r, mode);
    let red = 0; for (let y = 25; y < 35; y++) for (let x = 30; x < 42; x++) { const i = (y * W + x) * 4; if (img.data[i + 1] < 20 && img.data[i] > 200) red++; }
    assert.equal(red, 0, mode + ' leaves no magenta');
    void truth;
  }
});

test('spotHeal on an empty mask returns null', () => { assert.equal(spotHeal(make(stripes), new Uint8ClampedArray(W * H), 'content'), null); });
