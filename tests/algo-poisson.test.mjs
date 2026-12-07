import assert from 'node:assert/strict';
import { solveMembrane, solveMembraneReference, seamlessClone, membraneFill } from '../src/editor/algo/poisson.ts';
let failed = 0;
const test = (n, f) => { try { f(); console.log('PASS  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };
const disc = (w, h, cx, cy, r) => Uint8Array.from({ length: w * h }, (_, i) => (Math.hypot((i % w) - cx, ((i / w) | 0) - cy) < r ? 1 : 0));

test('membrane reproduces a linear (harmonic) boundary', () => {
  const [w, h] = [80, 60], unknown = disc(w, h, 40, 30, 20);
  const truth = Float32Array.from({ length: w * h }, (_, i) => 0.2 + 0.005 * (i % w) + 0.003 * ((i / w) | 0));
  const v = truth.map((t, i) => (unknown[i] ? 0 : t)); solveMembrane(w, h, unknown, v);
  let err = 0; for (let i = 0; i < v.length; i++) err = Math.max(err, Math.abs(v[i] - truth[i]));
  assert.ok(err < 2e-3, String(err));
});
test('multigrid matches the reference Gauss-Seidel solve; known pixels untouched', () => {
  const [w, h] = [96, 72], unknown = disc(w, h, 45, 36, 28);
  const init = Float32Array.from({ length: w * h }, (_, i) => Math.sin((i % w) * 0.21) * 0.3 + Math.cos(((i / w) | 0) * 0.13) * 0.2 + 0.5);
  const fast = init.slice(); solveMembrane(w, h, unknown, fast);
  const ref = init.slice(); solveMembraneReference(w, h, unknown, ref, 1e-7, 100000);
  let err = 0; for (let i = 0; i < fast.length; i++) err = Math.max(err, Math.abs(fast[i] - ref[i]));
  assert.ok(err < 2e-3, 'max error ' + err);
  for (let i = 0; i < fast.length; i++) if (!unknown[i]) assert.equal(fast[i], init[i]);
});
test('seamless clone takes the destination colour and the source texture', () => {
  const [w, h, ch] = [64, 64, 3], mask = disc(w, h, 32, 32, 20);
  const dst = new Float32Array(w * h * ch); for (let i = 0; i < w * h; i++) dst.set([0.7, 0.3, 0.2], i * 3);
  const src = new Float32Array(w * h * ch); for (let i = 0; i < w * h; i++) { const t = Math.floor((i % w) / 4) % 2 === 0 ? 0.05 : -0.05; src.set([0.1 + t, 0.2 + t, 0.8 + t], i * 3); }
  const out = seamlessClone(w, h, ch, src, dst, mask);
  const inside = []; for (let i = 0; i < w * h; i++) if (mask[i]) inside.push(i);
  for (let c = 0; c < ch; c++) { const m = inside.reduce((s, i) => s + out[i * ch + c], 0) / inside.length; assert.ok(Math.abs(m - dst[c]) < 0.02, `channel ${c} mean ${m}`); }
  let e = 0, n = 0; for (const i of inside) if (mask[i + 1]) { e += Math.abs((out[(i + 1) * ch] - out[i * ch]) - (src[(i + 1) * ch] - src[i * ch])); n++; }
  assert.ok(e / n < 0.01, 'gradient error ' + e / n);
  assert.deepEqual(Array.from(out.slice(0, 3)), Array.from(dst.slice(0, 3)));
});
test('membraneFill: all-known image and empty hole are returned unchanged', () => {
  const img = Float32Array.from({ length: 16 * 16 * 3 }, (_, i) => (i % 7) / 7); const out = membraneFill(16, 16, 3, img, new Uint8Array(256));
  assert.deepEqual(Array.from(out), Array.from(img));
});
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all poisson tests passed');
