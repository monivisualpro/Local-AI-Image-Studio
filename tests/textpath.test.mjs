import assert from 'node:assert/strict';
import { arcPoints, circlePoints, wavePoints, makeSampler } from '../src/design/textPath.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const W = 1000, H = 500, box = { x: 0.1, y: 0.4, w: 0.8, size: 0.1 };
const px = a => a.map((v, i) => v * (i % 2 ? H : W));
t('a flat arc is a straight line across the layer width', () => { const p = px(arcPoints(box, 0, W, H)); assert.equal(p.length, 4); assert.ok(Math.abs(p[0] - 100) < 1e-6 && Math.abs(p[2] - 900) < 1e-6 && Math.abs(p[1] - p[3]) < 1e-6); });
t('positive bend arches upward, negative sags, endpoints stay put', () => {
  const up = px(arcPoints(box, 60, W, H)), dn = px(arcPoints(box, -60, W, H)); const y0 = (0.4 + 0.1) * H;
  const top = a => Math.min(...a.filter((_, i) => i % 2)), bot = a => Math.max(...a.filter((_, i) => i % 2));
  assert.ok(top(up) < y0 - 40); assert.ok(bot(dn) > y0 + 40);
  assert.ok(Math.abs(up[0] - 100) < 1 && Math.abs(up[up.length - 2] - 900) < 1 && Math.abs(up[1] - y0) < 1 && Math.abs(up[up.length - 1] - y0) < 1);
  assert.ok(Math.abs(dn[0] - 100) < 1 && Math.abs(dn[dn.length - 2] - 900) < 1 && Math.abs(dn[1] - y0) < 1);
});
t('a strong bend goes past a half circle and still starts and ends on the chord', () => { const p = px(arcPoints(box, 100, W, H)), y0 = 0.5 * H; assert.ok(Math.abs(p[0] - 100) < 1 && Math.abs(p[1] - y0) < 1 && Math.abs(p[p.length - 2] - 900) < 1 && Math.abs(p[p.length - 1] - y0) < 1); });
t('circle is closed and starts at the bottom', () => { const p = px(circlePoints(box, W, H)); assert.ok(Math.abs(p[0] - 500) < 1 && p[1] > H * 0.5); assert.ok(Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) < 1); });
t('wave crosses its centre line and keeps its width', () => { const p = px(wavePoints(box, 80, W, H)); const ys = p.filter((_, i) => i % 2); assert.ok(Math.max(...ys) - Math.min(...ys) > 20); assert.ok(Math.abs(p[p.length - 2] - 900) < 1); });
t('sampler walks the polyline by arc length with the right angle', () => { const s = makeSampler([0, 0, 100, 0, 100, 100]); assert.equal(s.total, 200); const a = s.at(50), b = s.at(150); assert.ok(Math.abs(a.x - 50) < 1e-6 && Math.abs(a.a) < 1e-6); assert.ok(Math.abs(b.y - 50) < 1e-6 && Math.abs(b.a - Math.PI / 2) < 1e-6); assert.equal(s.at(999).y, 100); });
console.log(n, 'tests passed');
