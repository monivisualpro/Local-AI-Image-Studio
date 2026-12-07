import assert from 'node:assert/strict';
import { regionFromDrag, regionMask, regionPrompt, runnable, MIN_FRACTION } from '../src/services/regions.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('drag in any direction gives the same region, clamped to the picture', () => {
  const a = regionFromDrag(0.2, 0.3, 0.6, 0.7), b = regionFromDrag(0.6, 0.7, 0.2, 0.3); assert.deepEqual({ ...a, id: '' }, { ...b, id: '' }); assert.ok(Math.abs(a.w - 0.4) < 1e-9 && Math.abs(a.h - 0.4) < 1e-9);
  const c = regionFromDrag(-0.5, 0.5, 2, 0.9); assert.equal(c.x, 0); assert.equal(c.w, 1);
});
t('a tiny accidental drag is refused', () => { assert.equal(regionFromDrag(0.5, 0.5, 0.5 + MIN_FRACTION / 2, 0.9), null); assert.equal(regionFromDrag(0.5, 0.5, 0.5, 0.5), null); });
const count = m => { let c = 0; for (const v of m.data) if (v) c++; return c; };
t('rect mask: exactly the rectangle is 255', () => { const m = regionMask({ x: 0.25, y: 0.5, w: 0.5, h: 0.25, shape: 'rect' }, 100, 80); assert.equal(count(m), 50 * 20); assert.equal(m.data[50 * 100 + 50], 255); assert.equal(m.data[59 * 100 + 50], 255); assert.equal(m.data[60 * 100 + 50], 0); assert.equal(m.data[39 * 100 + 50], 0); assert.equal(m.data[10 * 100 + 10], 0); });
t('ellipse mask: centre in, bounding-box corners out, area close to pi/4 of the box', () => {
  const m = regionMask({ x: 0.1, y: 0.1, w: 0.8, h: 0.8, shape: 'ellipse' }, 100, 100); assert.equal(m.data[50 * 100 + 50], 255); assert.equal(m.data[10 * 100 + 10], 0); assert.equal(m.data[89 * 100 + 89], 0);
  const ratio = count(m) / (80 * 80); assert.ok(Math.abs(ratio - Math.PI / 4) < 0.03, 'ratio ' + ratio);
});
t('mask never leaves the picture', () => { const m = regionMask({ x: 0.9, y: 0.9, w: 0.5, h: 0.5, shape: 'rect' }, 50, 50); assert.equal(m.data.length, 2500); assert.ok(count(m) <= 25); });
t('regionPrompt: region first, scene after; empty region gives empty prompt', () => { assert.equal(regionPrompt('a sunny market.', ' a red parrot, '), 'a red parrot, a sunny market'); assert.equal(regionPrompt('', 'a cat'), 'a cat'); assert.equal(regionPrompt('scene', '  '), ''); });
t('only regions with a prompt run, in drawn order', () => { const r = [{ id: 'a', prompt: 'x' }, { id: 'b', prompt: ' ' }, { id: 'c', prompt: 'z' }]; assert.deepEqual(runnable(r).map(x => x.id), ['a', 'c']); });
console.log(n + ' passed');
