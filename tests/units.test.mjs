import assert from 'node:assert/strict';
import { pxPerUnit, unitStep, unitLabel, printSizeZoom, cleanUnit, cleanPpi } from '../src/editor/units.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
t('pixels per unit', () => { assert.equal(pxPerUnit('px', 300), 1); assert.equal(pxPerUnit('in', 300), 300); assert.equal(pxPerUnit('cm', 254), 100); assert.equal(pxPerUnit('mm', 254), 10); assert.equal(pxPerUnit('pt', 72), 1); assert.equal(pxPerUnit('in', NaN), 300); });
t('step is round and at least 60 screen px', () => { for (const s of [0.5, 3, 40, 118, 900]) { const st = unitStep(s); assert.ok(st * s >= 60 - 1e-9, `${s}`); assert.ok([1, 2, 5].includes(+(st / Math.pow(10, Math.floor(Math.log10(st)))).toFixed(6)) || +(st / Math.pow(10, Math.floor(Math.log10(st)))).toFixed(6) === 1); } });
t('labels use only needed decimals', () => { assert.equal(unitLabel(5, 5), '5'); assert.equal(unitLabel(0.2, 0.2), '0.2'); assert.equal(unitLabel(0.05, 0.05), '0.05'); assert.equal(unitLabel(1.5, 0.5), '1.5'); assert.equal(unitLabel(-1e-12, 1), '0'); });
t('print size zoom', () => { assert.equal(printSizeZoom(96), 1); assert.equal(printSizeZoom(300), 0.32); assert.equal(printSizeZoom(0), 0.32); });
t('cleaners', () => { assert.equal(cleanUnit('km'), 'px'); assert.equal(cleanUnit('cm'), 'cm'); assert.equal(cleanPpi(0), 1); assert.equal(cleanPpi(99999), 2400); assert.equal(cleanPpi('x'), 300); assert.equal(cleanPpi(72.4), 72); });
console.log(n + ' tests passed');
