import assert from 'node:assert/strict';
import { simulateCvd } from '../src/editor/proofCvd.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const px = (...c) => new Uint8ClampedArray(c.flat());
for (const k of ['protan', 'deutan']) {
  t(`${k}: white, black and greys do not change (within 1 level)`, () => { const o = simulateCvd(px([255, 255, 255, 255], [0, 0, 0, 255], [128, 128, 128, 255]), k); for (let i = 0; i < 12; i += 4) for (let j = 0; j < 3; j++) assert.ok(Math.abs(o[i + j] - [255, 0, 128][i / 4]) <= 1, `${k} ${i} ${j} ${o[i + j]}`); });
  t(`${k}: alpha is kept`, () => assert.equal(simulateCvd(px([200, 40, 40, 33]), k)[3], 33));
}
t('protanopia: pure red loses its redness (R and G collapse to the same value)', () => { const o = simulateCvd(px([255, 0, 0, 255]), 'protan'); assert.ok(o[0] === o[1] && o[0] < 120, [...o.slice(0, 3)]); });
t('deuteranopia: pure green is turned into a similar dull yellow-brown (R equals G)', () => { const o = simulateCvd(px([0, 255, 0, 255]), 'deutan'); assert.equal(o[0], o[1]); assert.ok(o[2] < 60, [...o.slice(0, 3)]); });
t('red and green that look different normally become close for a protanope', () => { const o = simulateCvd(px([200, 60, 40, 255], [60, 160, 40, 255]), 'protan'); const d = Math.abs(o[0] - o[4]) + Math.abs(o[1] - o[5]); assert.ok(d < 140, 'diff ' + d); });
t('blue stays blue for both', () => { for (const k of ['protan', 'deutan']) { const o = simulateCvd(px([0, 0, 255, 255]), k); assert.ok(o[2] > 240 && o[0] < 40, k + [...o]); } });
t('the two simulations differ from each other', () => { const a = simulateCvd(px([200, 60, 40, 255]), 'protan'), b = simulateCvd(px([200, 60, 40, 255]), 'deutan'); assert.notDeepEqual([...a], [...b]); });
console.log(n + ' tests passed');
