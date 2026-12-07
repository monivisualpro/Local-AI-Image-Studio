// Colour-managed CMYK with the bundled FOGRA39L profile via lcms-wasm, plus TIFF/PDF files read back by real readers (PIL, poppler).
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib'; import { spawnSync } from 'node:child_process';
import { instantiate } from 'lcms-wasm';
import { inspectCmykProfile, rgbaToCmykIcc } from '../src/design/icc.ts';
import { rgbToCmyk, encodeCmykTiff, encodePrintPdf } from '../src/design/print.ts';
const lcms = await instantiate();
const prof = new Uint8Array(fs.readFileSync(new URL('../src/assets/profiles/FOGRA39L_coated.icc', import.meta.url)));
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
const px = (...c) => new Uint8ClampedArray(c.flat());
await t('profile is read as CMYK and named', () => { const i = inspectCmykProfile(lcms, prof); assert.equal(i.colorSpace, 'CMYK'); assert.match(i.description, /FOGRA39L/); });
await t('garbage bytes are refused with a readable message', () => assert.throws(() => inspectCmykProfile(lcms, new Uint8Array([1, 2, 3, 4, 5])), /not a valid ICC/));
await t('white paper = no ink, black = heavy ink, transparent pixels print as paper', () => {
  const c = rgbaToCmykIcc(lcms, px([255, 255, 255, 255], [0, 0, 0, 255], [10, 200, 10, 0]), prof);
  assert.deepEqual([...c.slice(0, 4)], [0, 0, 0, 0]); assert.ok(c[7] > 200 && c[4] + c[5] + c[6] + c[7] > 500, 'black has lots of ink: ' + [...c.slice(4, 8)]); assert.deepEqual([...c.slice(8, 12)], [0, 0, 0, 0]);
});
await t('result differs from the naive formula (it really uses the profile)', () => {
  const c = rgbaToCmykIcc(lcms, px([0, 255, 0, 255]), prof), nv = rgbToCmyk(0, 255, 0);
  assert.ok(Math.abs(c[0] - nv[0]) > 40, `ICC C=${c[0]} naive C=${nv[0]}`);
});
await t('hues keep their meaning: red = magenta+yellow, green = cyan+yellow, blue = cyan+magenta', () => {
  const c = rgbaToCmykIcc(lcms, px([255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]), prof);
  assert.ok(c[1] > 180 && c[2] > 180 && c[0] < 40); assert.ok(c[4] > 100 && c[6] > 180 && c[5] < 40); assert.ok(c[8] > 180 && c[9] > 150 && c[10] < 40);
});
await t('works across the internal chunk size (1 million pixels)', () => {
  const big = new Uint8ClampedArray(1_000_000 * 4).fill(255); big[(999_999) * 4] = 0; big[(999_999) * 4 + 1] = 0; big[(999_999) * 4 + 2] = 0;
  const c = rgbaToCmykIcc(lcms, big, prof); assert.equal(c.length, 4_000_000); assert.deepEqual([...c.slice(0, 4)], [0, 0, 0, 0]); assert.ok(c[3_999_999] > 200, 'last pixel black');
});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'icc-'));
await t('TIFF: PIL reads it as CMYK, 2x2, with the embedded profile and the exact ink values', () => {
  const rgba = px([255, 255, 255, 255], [0, 255, 0, 255], [0, 0, 0, 255], [255, 0, 0, 255]), cmyk = rgbaToCmykIcc(lcms, rgba, prof);
  const tif = encodeCmykTiff({ data: rgba, width: 2, height: 2 }, 300, { cmyk, icc: prof }); const f = path.join(tmp, 'a.tif'); fs.writeFileSync(f, tif);
  const py = `from PIL import Image,sys\nim=Image.open(sys.argv[1]);print(im.mode,im.size,len(im.info.get('icc_profile',b'')),list(im.getdata())[1],im.info.get('dpi'))`.replace('from PIL import Image,sys', 'import sys\nfrom PIL import Image');
  const r = spawnSync('python3', ['-c', py, f], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith(`CMYK (2, 2) ${prof.length} (${cmyk[4]}, ${cmyk[5]}, ${cmyk[6]}, ${cmyk[7]})`), r.stdout); assert.match(r.stdout, /\(300(\.0)?, 300(\.0)?\)/);
});
await t('TIFF without a profile still works exactly as before (naive path)', () => {
  const tif = encodeCmykTiff({ data: px([255, 255, 255, 255]), width: 1, height: 1 }, 72); const f = path.join(tmp, 'b.tif'); fs.writeFileSync(f, tif);
  const r = spawnSync('python3', ['-c', 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]);print(im.mode,"icc_profile" in im.info)', f], { encoding: 'utf8' }); assert.equal(r.stdout.trim(), 'CMYK False');
});
await t('PDF: poppler opens it, the picture is an ICC-based 4-channel image, boxes intact', () => {
  const W = 40, H = 30, rgba = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { rgba.set([200, 30, 40, 255], i * 4); }
  const cmyk = rgbaToCmykIcc(lcms, rgba, prof), flate = new Uint8Array(zlib.deflateSync(cmyk));
  const r = encodePrintPdf({ jpeg: new Uint8Array(0), cmyk: { flate, icc: prof }, trimW: 30, trimH: 20, bleed: 5, dpi: 300, marks: true });
  const f = path.join(tmp, 'c.pdf'); fs.writeFileSync(f, r.bytes);
  const info = spawnSync('pdfinfo', ['-box', f], { encoding: 'utf8' }); assert.match(info.stdout, /Pages:\s+1/); assert.match(info.stdout, /TrimBox/);
  const im = spawnSync('pdfimages', ['-list', f], { encoding: 'utf8' }); assert.match(im.stdout, /\s40\s+30\s+icc\s+4\s+8/, im.stdout + im.stderr);
  const ppm = path.join(tmp, 'c'); assert.equal(spawnSync('pdftoppm', ['-r', '20', '-png', f, ppm]).status, 0); assert.ok(fs.readdirSync(tmp).some(x => /^c-1\.png$/.test(x)));
});
console.log(n + ' passed');
