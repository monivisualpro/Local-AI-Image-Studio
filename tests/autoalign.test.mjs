import assert from 'node:assert/strict';
import * as A from '../src/editor/autoAlign.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const W = 160, H = 120, field = new Float32Array((W + 80) * (H + 80)).map(() => rnd() * 255);
// smooth the noise a little so a coarse search has something to follow
const sm = new Float32Array(field.length); for (let y = 1; y < H + 79; y++) for (let x = 1; x < W + 79; x++) { const w2 = W + 80; sm[y * w2 + x] = (field[y * w2 + x] * 4 + field[y * w2 + x - 1] + field[y * w2 + x + 1] + field[(y - 1) * w2 + x] + field[(y + 1) * w2 + x]) / 8; }
const view = (ox, oy) => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = sm[(y + 40 + oy) * (W + 80) + x + 40 + ox], i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } return { data: d, width: W, height: H }; };
t('finds a known shift (the picture moved right 7, down -5)', () => {
  const ref = view(0, 0), moved = view(-7, 5);          // content of `moved` sits 7 px to the right and 5 up
  const r = A.estimateShift(ref, moved, 30); assert.deepEqual([r.dx, r.dy], [-7, 5]);   // moving the picture by (-7,5) makes it line up again
});
t('identical pictures need no shift, larger shifts still found', () => {
  assert.deepEqual(Object.values(A.estimateShift(view(0, 0), view(0, 0))).slice(0, 2), [0, 0]);
  const r = A.estimateShift(view(0, 0), view(-25, 18), 40); assert.deepEqual([r.dx, r.dy], [-25, 18]);
});
t('pictures of different size are refused', () => assert.throws(() => A.estimateShift(view(0, 0), { data: new Uint8ClampedArray(16), width: 2, height: 2 })));
const sharpHalf = (leftSharp) => { const w = 60, h = 40, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sharp = leftSharp ? x < 30 : x >= 30, v = sharp ? ((x + y) % 2 ? 255 : 0) : 128, i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } return { data: d, width: w, height: h }; };
t('focus masks pick the sharp layer on each side and partition the picture', () => {
  const m = A.focusMasks([sharpHalf(true), sharpHalf(false)], 2), w = 60;
  assert.equal(m[0][20 * w + 10], 255); assert.equal(m[1][20 * w + 10], 0); assert.equal(m[1][20 * w + 50], 255); assert.equal(m[0][20 * w + 50], 0);
  for (let p = 0; p < m[0].length; p++) assert.equal(m[0][p] + m[1][p], 255);
});
t('focus masks: no layers gives nothing, one layer gets everything', () => { assert.deepEqual(A.focusMasks([]), []); assert.ok(A.focusMasks([sharpHalf(true)])[0].every(v => v === 255)); });
console.log(n + ' tests passed');
