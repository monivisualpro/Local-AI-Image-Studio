import assert from 'node:assert/strict';
import { edgesToLineDrawing, refPrompt } from '../src/services/structureRef.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const W = 32, H = 32;
const square = () => { const a = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) { const i = (y * W + x) * 4; a[i] = a[i + 1] = a[i + 2] = 0; } return a; };
const px = (a, x, y) => a[(y * W + x) * 4];
t('a black square on white becomes dark outline lines on a white sheet', () => {
  const d = edgesToLineDrawing(square(), W, H, 0.15);
  assert.equal(px(d, 2, 2), 255, 'far corner is blank'); assert.equal(px(d, 16, 16), 255, 'flat inside is blank');
  const edgeDark = [7, 8].some(x => px(d, x, 16) === 0) && [23, 24].some(x => px(d, x, 16) === 0); assert.ok(edgeDark, 'left and right edges drawn');
  assert.ok([7, 8].some(y => px(d, 16, y) === 0) && [23, 24].some(y => px(d, 16, y) === 0), 'top and bottom edges drawn');
  assert.ok(d.every((v, i) => i % 4 === 3 ? v === 255 : v === 0 || v === 255), 'only black, white and opaque');
});
t('a flat picture gives a completely blank sheet (no invented lines from noise)', () => { const d = edgesToLineDrawing(new Uint8ClampedArray(W * H * 4).fill(128), W, H); for (let i = 0; i < W * H; i++) assert.equal(d[i * 4], 255); });
t('keep fraction limits how many pixels become lines', () => {
  const a = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const v = ((i * 7919) % 255); a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = v; a[i * 4 + 3] = 255; }
  const dark = d => { let c = 0; for (let i = 0; i < W * H; i++) if (d[i * 4] === 0) c++; return c; };
  const few = dark(edgesToLineDrawing(a, W, H, 0.03)), many = dark(edgesToLineDrawing(a, W, H, 0.3)); assert.ok(few < many, `${few} < ${many}`);
});
t('refPrompt: nothing attached leaves the prompt unchanged', () => { assert.equal(refPrompt('  a cat ', { structure: false, styleCount: 0 }), 'a cat'); });
t('refPrompt: structure only mentions image 1 as the line drawing and ends with the request', () => {
  const p = refPrompt('a castle', { structure: true, styleCount: 0 }); assert.match(p, /Image 1 is a black-on-white line drawing/); assert.ok(p.endsWith('New picture: a castle')); assert.doesNotMatch(p, /visual style/);
});
t('refPrompt: structure + 2 style pictures numbers the style images 2 and 3', () => { const p = refPrompt('x', { structure: true, styleCount: 2 }); assert.match(p, /style of image 2 and image 3/); });
t('refPrompt: style only numbers from image 1; style count is capped', () => { assert.match(refPrompt('x', { structure: false, styleCount: 1 }), /style of image 1:/); assert.match(refPrompt('x', { structure: false, styleCount: 9 }), /image 1, image 2 and image 3:/); });
console.log(n + ' passed');
