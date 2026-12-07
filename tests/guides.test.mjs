import assert from 'node:assert/strict';
import { guideGeometry, outsideSafe, SAFE_MARGIN } from '../src/design/guides.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('off draws nothing', () => assert.deepEqual(guideGeometry('off'), { safe: null, lines: [] }));
t('safe margin is centred and symmetric', () => { const g = guideGeometry('safe').safe; assert.equal(g.x, SAFE_MARGIN); assert.ok(Math.abs(g.x + g.w - (1 - SAFE_MARGIN)) < 1e-12); assert.ok(Math.abs(g.y + g.h - (1 - SAFE_MARGIN)) < 1e-12); });
t('thirds are four lines at 1/3 and 2/3; both has both', () => { const g = guideGeometry('thirds'); assert.equal(g.lines.length, 4); assert.ok(Math.abs(g.lines[0].x1 - 1 / 3) < 1e-12); const b = guideGeometry('both'); assert.ok(b.safe && b.lines.length === 4); });
t('outsideSafe', () => { assert.equal(outsideSafe({ x: 0.1, y: 0.1, w: 0.5, h: 0.2 }), false); assert.equal(outsideSafe({ x: 0.02, y: 0.1, w: 0.3, h: 0.2 }), true); assert.equal(outsideSafe({ x: 0.5, y: 0.8, w: 0.45, h: 0.2 }), true); });
console.log(n + ' passed');
