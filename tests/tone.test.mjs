import assert from 'node:assert/strict';
import { shadowsHighlights, replaceColor, parseCube, applyCube } from '../src/editor/tone.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
t('shadows lift dark areas more than bright ones; highlights darken bright areas', () => {
  const w = 40, h = 4, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = x < 20 ? 30 : 220, i = (y * w + x) * 4; d.set([v, v, v, 255], i); }
  const o = new Uint8ClampedArray(d); shadowsHighlights(o, w, h, 80, 0, 3); assert.ok(o[4 * 2] > 30 + 20, String(o[8])); assert.ok(Math.abs(o[4 * 38] - 220) < 12);
  const o2 = new Uint8ClampedArray(d); shadowsHighlights(o2, w, h, 0, 80, 3); assert.ok(o2[4 * 38] < 220 - 20); assert.ok(Math.abs(o2[8] - 30) < 6);
  const z = new Uint8ClampedArray(d); shadowsHighlights(z, w, h, 0, 0, 3); assert.ok(z.every((v, i) => Math.abs(v - d[i]) <= 1));
});
t('replace colour moves only the chosen hue', () => {
  const d = new Uint8ClampedArray([200, 40, 40, 255, 40, 200, 40, 255, 128, 128, 128, 255]); replaceColor(d, 0, 30, 120, 0, 0);
  assert.ok(d[1] > d[0] && d[1] > d[2], `red became ${[...d.slice(0, 3)]}`); assert.deepEqual([...d.slice(4, 7)].map(Math.round), [40, 200, 40]); assert.deepEqual([...d.slice(8, 11)], [128, 128, 128]);
});
t('cube parsing rejects bad files with plain messages; identity cube changes nothing; a swap cube swaps', () => {
  assert.throws(() => parseCube('LUT_1D_SIZE 4\n0 0 0'), /1D/); assert.throws(() => parseCube('# nothing'), /LUT_3D_SIZE/); assert.throws(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n1 1 1'), /should hold 8/);
  const rows = (f) => { let s = 'LUT_3D_SIZE 2\n'; for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) s += f(r, g, b).join(' ') + '\n'; return s; };
  const id = parseCube(rows((r, g, b) => [r, g, b])), d = new Uint8ClampedArray([10, 100, 250, 255]); applyCube(d, id); assert.ok(Math.abs(d[0] - 10) <= 1 && Math.abs(d[1] - 100) <= 1 && Math.abs(d[2] - 250) <= 1);
  const sw = parseCube(rows((r, g, b) => [b, g, r])), e = new Uint8ClampedArray([255, 0, 0, 255]); applyCube(e, sw); assert.deepEqual([...e], [0, 0, 255, 255]);
  const half = new Uint8ClampedArray([255, 0, 0, 255]); applyCube(half, sw, 0.5); assert.ok(Math.abs(half[0] - 128) <= 2 && Math.abs(half[2] - 128) <= 2);
});
console.log(`${n} tests passed`);
