import assert from 'node:assert';
import { maskFromLowRes, prepareSam } from '../src/editor/segmentation.ts';
// A square blob in the 256x256 logit grid (model frame is 1024x1024, picture occupies the top-left after scaling).
for (const [W, H] of [[1000, 600], [600, 1000], [900, 900]]) {
  const { scale } = prepareSam({ data: new Uint8ClampedArray(W * H * 4), width: W, height: H });
  const low = new Float32Array(65536).fill(-5), x0 = 100, y0 = 30, x1 = 160, y1 = 70;            // in picture pixels
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const px = (x + 0.5) * 4 / scale, py = (y + 0.5) * 4 / scale; if (px >= x0 && px <= x1 && py >= y0 && py <= y1) low[y * 256 + x] = 5; }
  const m = maskFromLowRes(low, scale, W, H); let a = 1e9, b = 1e9, c = -1, d = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.data[y * W + x]) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }
  const tol = 6 / scale + 2;
  assert.ok(Math.abs(a - x0) <= tol && Math.abs(c - x1) <= tol && Math.abs(b - y0) <= tol && Math.abs(d - y1) <= tol, `${W}x${H}: got ${a},${b},${c},${d} want ${x0},${y0},${x1},${y1}`);
  assert.strictEqual(m.w, W); assert.strictEqual(m.h, H);
  console.log(`PASS  SAM mask keeps position and size on ${W}x${H}`);
}
console.log('all SAM mapping tests passed');
