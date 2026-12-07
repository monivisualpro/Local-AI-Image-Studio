import assert from 'node:assert/strict';
import { scanline, bandSpan, polyBounds, presetShape } from '../src/design/areaType.ts';
import { wrap, tokenize, resolveDirections } from '../src/design/textLayout.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const sq = [0, 0, 100, 0, 100, 100, 0, 100], tri = presetShape('triangle', 0, 0, 100, 100);
t('scanline and bounds', () => { assert.deepEqual(scanline(sq, 50), [{ x0: 0, x1: 100 }]); assert.deepEqual(polyBounds(tri), { x: 0, y: 0, w: 100, h: 100 }); });
t('a triangle narrows towards its tip', () => {
  const top = bandSpan(tri, 0, 10, 0.5), bottom = bandSpan(tri, 90, 100, 1);
  assert.ok(top.x1 - top.x0 < (bottom.x1 - bottom.x0) / 2); assert.ok(bottom.x1 - bottom.x0 > 85);
  assert.equal(bandSpan(tri, 0, 4, 30), null);
});
t('a U-shape picks the widest stretch and respects both edges of the band', () => {
  const u = [0, 0, 30, 0, 30, 70, 70, 70, 70, 0, 100, 0, 100, 100, 0, 100];
  const s = bandSpan(u, 10, 20, 1); assert.ok(s.x1 - s.x0 <= 30 + 1e-9);
  const b = bandSpan(u, 75, 85, 1); assert.deepEqual([b.x0, b.x1], [0, 100]);
});
t('wrap with per-line widths makes the lines grow down a triangle', () => {
  const toks = resolveDirections(tokenize('aa '.repeat(60)), 'ltr'), meas = s => s.length * 10;
  const out = { overflow: false }, lw = i => 40 + i * 30;
  const lines = wrap(toks, 400, meas, { lineWidth: lw, maxLines: 8, out });
  const w = lines.map(l => l.reduce((a, q) => a + meas(q.text), 0));
  assert.equal(lines.length, 8); assert.ok(out.overflow); w.forEach((x, i) => assert.ok(x <= lw(i) + 1e-9, `${i}:${x}`)); assert.ok(w[7] > w[0]);
});
t('blocked lines stay empty and text that fits sets no overflow', () => {
  const toks = resolveDirections(tokenize('hello world'), 'ltr'), out = { overflow: false };
  const lines = wrap(toks, 400, s => s.length * 10, { lineWidth: () => 400, blocked: i => i < 2, maxLines: 5, out });
  assert.equal(lines.length, 3); assert.deepEqual([lines[0].length, lines[1].length], [0, 0]); assert.equal(out.overflow, false);
});
t('presets stay inside their box', () => {
  for (const k of ['ellipse', 'triangle', 'diamond', 'hexagon', 'rounded']) { const b = polyBounds(presetShape(k, 10, 20, 200, 100)); assert.ok(b.x >= 10 - 1e-9 && b.y >= 20 - 1e-9 && b.x + b.w <= 210 + 1e-9 && b.y + b.h <= 120 + 1e-9, k); }
});
console.log(n + ' passed');
