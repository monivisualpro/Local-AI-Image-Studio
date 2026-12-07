// Refine Edge Brush: Add picks up strands the band misses; Restore brings the original edge back; strokes paint in order.
import assert from 'node:assert/strict';
import { edgeBrush, refineMask, DEFAULT_REFINE } from '../src/editor/algo/matting.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const W = 120, H = 60, fg = [0.9, 0.7, 0.2], bg = [0.1, 0.3, 0.8];
const strand = x => x < 40 || (x >= 60 && x < 84 && x % 4 === 0);
const img = { w: W, h: H, px: new Float32Array(W * H * 3) }; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img.px.set(strand(x) ? fg : bg, (y * W + x) * 3);
const mask = new Float32Array(W * H); for (let i = 0; i < W * H; i++) mask[i] = i % W < 40 ? 1 : 0;
const at = (m, x, y) => m[y * W + x]; const P = { ...DEFAULT_REFINE, radius: 4 };
t('without a brush the band stops short of the strands', () => assert.ok(at(refineMask(img, mask, W, H, P), 64, 30) < 0.01));
t('Add over the strands selects them and leaves the gaps out', () => {
  const b = edgeBrush([{ points: [[70, 10], [70, 50]], size: 30, add: true }], W, H), r = refineMask(img, mask, W, H, P, b);
  assert.ok(at(r, 64, 30) > 0.9 && at(r, 72, 30) > 0.9, `strand ${at(r, 64, 30)}`); assert.ok(at(r, 66, 30) < 0.1, `gap ${at(r, 66, 30)}`);
  assert.ok(at(r, 20, 30) > 0.99 && at(r, 110, 30) < 0.01, 'unpainted areas keep the refined selection');
});
t('Restore brings the original hard edge back on a blurred picture', () => {
  const blur = { w: W, h: H, px: new Float32Array(W * H * 3) }; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = Math.min(1, Math.max(0, (x - 36) / 8)); blur.px.set([0, 1, 2].map(c => fg[c] * (1 - k) + bg[c] * k), (y * W + x) * 3); }
  const soft = { ...DEFAULT_REFINE, radius: 4, feather: 0 }, plain = refineMask(blur, mask, W, H, soft);
  assert.ok(at(plain, 41, 30) > 0.1, 'the band softens the edge');
  const rb = edgeBrush([{ points: [[40, 0], [40, 60]], size: 20, add: false }], W, H), restored = refineMask(blur, mask, W, H, soft, rb);
  assert.ok(at(restored, 41, 30) < 0.01 && at(restored, 38, 30) > 0.99, `restored ${at(restored, 41, 30)}`);
});
t('strokes paint in order: a later Restore cancels an earlier Add; clipped to the canvas; bad input ignored', () => {
  const a = edgeBrush([{ points: [[10, 25], [90, 25]], size: 10, add: true }], 100, 50); assert.ok(a.v[25 * 100 + 50] > 0.99 && a.v[40 * 100 + 50] === 0); assert.equal(a.window, 10);
  const b = edgeBrush([{ points: [[10, 25], [90, 25]], size: 10, add: true }, { points: [[50, 25]], size: 20, add: false }], 100, 50); assert.ok(b.v[25 * 100 + 50] < -0.99 && b.v[25 * 100 + 20] > 0.99);
  const c = edgeBrush([{ points: [[-500, -500], [-400, -400]], size: 10, add: true }], 100, 50); assert.equal(c, null);
  assert.equal(edgeBrush([{ points: [[NaN, 1]], size: 10, add: true }, { points: [], size: 5, add: true }, { points: [[5, 5]], size: Infinity, add: true }], 50, 50), null);
  assert.equal(edgeBrush([], 10, 10), null);
});
console.log(`${n} tests passed`);
