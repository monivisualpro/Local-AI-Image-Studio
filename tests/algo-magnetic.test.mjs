import test from 'node:test';
import assert from 'node:assert/strict';
import { Tracer, simplify, length } from '../src/editor/algo/magnetic.ts';

const W = 120, H = 120, CX = 60, CY = 60, R = 30;
const disc = () => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.hypot(x + 0.5 - CX, y + 0.5 - CY) < R ? 20 : 235; d.set([v, v, v, 255], (y * W + x) * 4); } return d; };
const S = { width: 10, contrast: 0.1 };

test('snap moves a point near the edge onto it; flat areas keep the point', () => {
  const t = new Tracer(disc(), W, H), p = t.snap([CX + R + 4, CY], S);
  assert.ok(Math.abs(Math.hypot(p[0] - CX, p[1] - CY) - R) < 1.2, JSON.stringify(p));
  const flat = t.snap([5, 5], S); assert.deepEqual(flat, [5, 5]);
});
test('trace follows the circle edge although the pointer path is a few pixels off', () => {
  const t = new Tracer(disc(), W, H), guide = [];
  for (let a = 0; a <= 1.5 * Math.PI; a += 0.05) guide.push([CX + (R + 4) * Math.cos(a), CY + (R + 4) * Math.sin(a)]);
  const from = t.snap(guide[0], S), to = t.snap(guide[guide.length - 1], S);
  // the pointer starts where the first fastening point landed (snapping may slide it along the edge)
  const ang = q => (Math.atan2(q[1] - CY, q[0] - CX) + 2 * Math.PI) % (2 * Math.PI), a0 = ang(from);
  const rel = q => (ang(q) - a0 + 2 * Math.PI) % (2 * Math.PI), g2 = guide.filter(q => rel(q) <= rel(to) + 0.01 && rel(q) < 5), path = t.trace(from, to, g2, S);
  assert.deepEqual(path[0], from); assert.deepEqual(path[path.length - 1], to);
  let worst = 0; for (const q of path) worst = Math.max(worst, Math.abs(Math.hypot(q[0] - CX, q[1] - CY) - R));
  assert.ok(worst < 1.5, 'worst distance from the true edge ' + worst);
  assert.ok(length(path) > 2 * Math.PI * R * 0.7);
});
test('without an edge the border stays on the pointer path', () => {
  const flat = new Uint8ClampedArray(W * H * 4).fill(128); for (let i = 3; i < flat.length; i += 4) flat[i] = 255;
  const t = new Tracer(flat, W, H), guide = [[10, 10], [60, 40], [100, 10]], path = t.trace([10, 10], [100, 10], guide, S);
  assert.ok(path.length >= 3); const mid = path.reduce((m, q) => (q[1] > m[1] ? q : m), path[0]);
  assert.ok(mid[1] > 30 && mid[1] < 45, 'peak y ' + mid[1]);
});
test('it does not jump to an edge the pointer never went near', () => {
  const t = new Tracer(disc(), W, H), path = t.trace([5, 5], [5, 100], [[5, 5], [5, 100]], { width: 4, contrast: 0.1 });
  for (const q of path) assert.ok(q[0] < 12, 'x ' + q[0]);
});
test('degenerate input: NaN points and empty image', () => {
  assert.deepEqual(new Tracer(disc(), W, H).trace([NaN, 0], [1, 1], [], S), []); assert.equal(new Tracer(new Uint8ClampedArray(0), 0, 0).snap([1, 1], S), null);
  assert.equal(simplify([[0, 0], [1, 0.1], [2, 0]], 0.5).length, 2);
});
