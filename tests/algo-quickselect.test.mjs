// Quick Selection (graph cut) port: footprint, small objects, size/weak-edge behaviour, subtract-ready output, max-flow correctness.
import assert from 'node:assert/strict';
import { Graph } from '../src/editor/algo/maxflow.ts';
import { quickSelect, strokeMask, workingStep } from '../src/editor/algo/segment.ts';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
function scene(w, h, bg, fg, rect) { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const inside = x >= rect[0] && x < rect[2] && y >= rect[1] && y < rect[3], c = inside ? fg : bg, i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; } return d; }
const count = (r, rect) => { let inR = 0, tot = 0; for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (r.mask[y * r.w + x] > 127) { tot++; const X = x + r.x0, Y = y + r.y0; if (X >= rect[0] && X < rect[2] && Y >= rect[1] && Y < rect[3]) inR++; } return { inR, tot }; };
const at = (r, x, y) => r.mask[(y - r.y0) * r.w + (x - r.x0)] > 127;

t('max-flow matches a hand-solved network', () => {
  // s->a 4, s->b 2, a->b 1, a->t 2, b->t 3  => max flow 5 (cut after s: min(4+2, ...)=5)
  const g = new Graph(2); g.addTweights(0, 4, 2); g.addTweights(1, 2, 3); g.addEdge(0, 1, 1, 0);
  g.maxflow(); assert.equal(g.flow, 5);
  assert.ok(g.inSource(0) && !g.inSource(1));
});
t('max-flow on a random grid equals an independent Edmonds-Karp', () => {
  let s = 7; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let trial = 0; trial < 20; trial++) {
    const N = 12, caps = Array.from({ length: N + 2 }, () => new Array(N + 2).fill(0)), S = N, T = N + 1, g = new Graph(N);
    for (let i = 0; i < N; i++) { const a = Math.floor(rnd() * 5), b = Math.floor(rnd() * 5); caps[S][i] += a; caps[i][T] += b; g.addTweights(i, a, b); }
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (rnd() < 0.3) { const c = Math.floor(rnd() * 6), d = Math.floor(rnd() * 6); caps[i][j] += c; caps[j][i] += d; g.addEdge(i, j, c, d); }
    let flow = 0; for (;;) { const prev = new Array(N + 2).fill(-1); prev[S] = S; const q = [S]; while (q.length && prev[T] < 0) { const u = q.shift(); for (let v = 0; v < N + 2; v++) if (prev[v] < 0 && caps[u][v] > 0) { prev[v] = u; q.push(v); } } if (prev[T] < 0) break; let b = Infinity; for (let v = T; v !== S; v = prev[v]) b = Math.min(b, caps[prev[v]][v]); for (let v = T; v !== S; v = prev[v]) { caps[prev[v]][v] -= b; caps[v][prev[v]] += b; } flow += b; }
    g.maxflow(); assert.equal(g.flow, flow, `trial ${trial}`);
  }
});
t('working step: whole document up to 512x512, half above', () => { assert.equal(workingStep(512, 512), 1); assert.equal(workingStep(513, 512), 2); });
t('stroke mask covers the brush disc and every point', () => { const m = strokeMask([[10.2, 10.7]], 3, 30, 30); assert.equal(m[10 * 30 + 10], 1); assert.equal(m[10 * 30 + 20], 0); });
t('a click selects a whole small object', () => {
  const rect = [60, 60, 120, 120], d = scene(200, 200, [20, 40, 200], [220, 30, 30], rect), r = quickSelect(d, 200, 200, [[90, 90]], 30);
  const c = count(r, rect); assert.equal(c.inR, 60 * 60); assert.ok(c.tot - c.inR < 40, `leak ${c.tot - c.inR}`);
});
t('the footprint is selected even over a flat area', () => {
  const d = scene(480, 480, [90, 90, 90], [90, 90, 90], [0, 0, 0, 0]), r = quickSelect(d, 480, 480, [[240, 240]], 30);
  assert.ok(at(r, 240, 240) && at(r, 230, 240) && at(r, 250, 240)); assert.ok(!at(r, 290, 240));
  const c = count(r, [0, 0, 480, 480]); assert.ok(c.tot > 600 && c.tot < 1200, `disc area ${c.tot}`);
});
t('an object far bigger than the brush is not swallowed by one click', () => {
  const rect = [20, 20, 380, 380], d = scene(400, 400, [20, 40, 200], [220, 30, 30], rect), r = quickSelect(d, 400, 400, [[200, 200]], 30);
  assert.ok(count(r, rect).tot < 360 * 360 * 0.6);
});
t('a drag across a big object selects more than a click', () => {
  const rect = [20, 20, 380, 380], d = scene(400, 400, [20, 40, 200], [220, 30, 30], rect), a = quickSelect(d, 400, 400, [[200, 200]], 30), b = quickSelect(d, 400, 400, [[60, 60], [340, 60], [340, 340], [60, 340], [60, 60]], 30);
  assert.ok(count(b, rect).tot > count(a, rect).tot * 2);
});
t('a weak edge stops a smaller object than a strong one', () => {
  const rect = [50, 50, 150, 150], weak = scene(200, 200, [100, 100, 100], [115, 115, 115], rect), strong = scene(200, 200, [100, 100, 100], [220, 220, 220], rect);
  assert.ok(count(quickSelect(strong, 200, 200, [[100, 100]], 30), rect).inR >= count(quickSelect(weak, 200, 200, [[100, 100]], 30), rect).inR);
});
t('empty input and off-canvas strokes give null', () => {
  const d = scene(50, 50, [0, 0, 0], [0, 0, 0], [0, 0, 0, 0]);
  assert.equal(quickSelect(d, 50, 50, [], 10), null); assert.equal(quickSelect(d, 50, 50, [[-500, -500]], 10), null);
});
t('documents over 512x512 are cut at half resolution and still select the object', () => {
  const rect = [200, 200, 300, 300], d = scene(700, 700, [20, 40, 200], [220, 30, 30], rect), r = quickSelect(d, 700, 700, [[250, 250]], 40);
  const c = count(r, rect); assert.ok(c.inR > 100 * 100 * 0.95, `inside ${c.inR}`); assert.ok(c.tot - c.inR < 400, `leak ${c.tot - c.inR}`);
});
console.log(`${n} tests passed`);
