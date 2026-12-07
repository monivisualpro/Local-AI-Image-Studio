import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { mmToPx, addBleed, rgbToCmyk, encodeCmykTiff, encodePrintPdf } from '../src/design/print.ts';
import { FORMATS } from '../src/design/formats.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('mmToPx: A4 at 300 dpi is 2480 x 3508', () => { assert.equal(mmToPx(210, 300), 2480); assert.equal(mmToPx(297, 300), 3508); assert.equal(mmToPx(3, 300), 35); });
t('print formats match their paper size at 300 dpi (within 1 px)', () => {
  const pf = FORMATS.filter(f => f.group === 'Print'); assert.equal(pf.length, 4);
  for (const f of pf) { assert.ok(Math.abs(mmToPx(f.trimMm[0], f.dpi) - f.final[0]) <= 1, f.id + ' w'); assert.ok(Math.abs(mmToPx(f.trimMm[1], f.dpi) - f.final[1]) <= 1, f.id + ' h'); }
});
const mk = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3] ?? 255; } return { data: d, width: w, height: h }; };
const px = (im, x, y) => [...im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 4)];
t('addBleed grows by the bleed on every side, keeps the middle and repeats the edge colours outward', () => {
  const src = mk(4, 3, (x, y) => [x * 50, y * 80, 7]), out = addBleed(src, 2);
  assert.equal(out.width, 8); assert.equal(out.height, 7);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) assert.deepEqual(px(out, x + 2, y + 2), px(src, x, y));
  assert.deepEqual(px(out, 0, 0), px(src, 0, 0)); assert.deepEqual(px(out, 7, 6), px(src, 3, 2)); assert.deepEqual(px(out, 0, 4), px(src, 0, 2)); assert.deepEqual(px(out, 5, 0), px(src, 3, 0));
  assert.equal(addBleed(src, 0), src);
});
t('rgbToCmyk: primaries, black, white, grey', () => {
  assert.deepEqual(rgbToCmyk(255, 255, 255), [0, 0, 0, 0]); assert.deepEqual(rgbToCmyk(0, 0, 0), [0, 0, 0, 255]);
  assert.deepEqual(rgbToCmyk(255, 0, 0), [0, 255, 255, 0]); assert.deepEqual(rgbToCmyk(0, 0, 255), [255, 255, 0, 0]);
  const g = rgbToCmyk(128, 128, 128); assert.deepEqual(g.slice(0, 3), [0, 0, 0]); assert.equal(g[3], 127);
});
const tiffTags = (b) => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = dv.getUint16(8, true), o = {}; for (let i = 0; i < n; i++) { const p = 10 + i * 12; o[dv.getUint16(p, true)] = { type: dv.getUint16(p + 2, true), val: dv.getUint32(p + 8, true), v16: dv.getUint16(p + 8, true) }; } return { o, dv }; };
t('CMYK TIFF header, tags and pixel bytes', () => {
  const img = mk(2, 2, (x, y) => (x ? [255, 0, 0] : [255, 255, 255, y ? 0 : 255])), b = encodeCmykTiff(img, 300), { o, dv } = tiffTags(b);
  assert.equal(b[0], 0x49); assert.equal(dv.getUint16(2, true), 42);
  assert.equal(o[256].val, 2); assert.equal(o[257].val, 2); assert.equal(o[262].v16, 5, 'photometric = separated (CMYK)'); assert.equal(o[277].v16, 4); assert.equal(o[332].v16, 1);
  assert.equal(o[279].val, 16); assert.equal(b.length, o[273].val + 16);
  assert.equal(dv.getUint32(o[282].val, true), 300); assert.equal(dv.getUint32(o[283].val, true), 300);
  const d = o[273].val; assert.deepEqual([...b.slice(d, d + 4)], [0, 0, 0, 0], 'white'); assert.deepEqual([...b.slice(d + 4, d + 8)], [0, 255, 255, 0], 'red');
  assert.deepEqual([...b.slice(d + 8, d + 12)], [0, 0, 0, 0], 'fully transparent pixel prints as white');
});
const fakeJpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=', 'base64');
t('print PDF geometry: media/bleed/trim boxes in points', () => {
  const r = encodePrintPdf({ jpeg: new Uint8Array(fakeJpeg), trimW: 2480, trimH: 3508, bleed: 35, dpi: 300, marks: true });
  const pt = v => (v * 72) / 300, slug = (6 / 25.4) * 72;
  assert.ok(Math.abs(r.trimBox[2] - r.trimBox[0] - pt(2480)) < 0.01); assert.ok(Math.abs(r.trimBox[3] - r.trimBox[1] - pt(3508)) < 0.01);
  assert.ok(Math.abs(r.bleedBox[2] - r.bleedBox[0] - pt(2480 + 70)) < 0.01);
  assert.ok(Math.abs(r.trimBox[0] - r.bleedBox[0] - pt(35)) < 0.01, 'trim is inset by the bleed');
  assert.ok(Math.abs(r.mediaBox[2] - (pt(2550) + 2 * slug)) < 0.01);
  assert.ok(Math.abs(r.pageMm[0] - ((2550 * 25.4) / 300 + 12)) < 0.01, 'A4 + 2x3 mm bleed + 2x6 mm marks area: ' + r.pageMm[0]);
  const noMarks = encodePrintPdf({ jpeg: new Uint8Array(fakeJpeg), trimW: 100, trimH: 100, bleed: 10, dpi: 300, marks: false }); assert.equal(noMarks.mediaBox[0], 0); assert.ok(Math.abs(noMarks.bleedBox[0]) < 1e-9);
});
const havePdfinfo = (() => { try { execFileSync('pdfinfo', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();
if (havePdfinfo) t('a real PDF reader opens the file and reports the page and boxes (poppler pdfinfo)', () => {
  // a real 8x8 white JPEG made by Python PIL would be ideal; use the tiny one above scaled by the PDF (dimensions come from the dictionary)
  const r = encodePrintPdf({ jpeg: new Uint8Array(fakeJpeg), trimW: 1748, trimH: 2480, bleed: 35, dpi: 300, marks: true });
  const f = path.join(os.tmpdir(), 'print-test.pdf'); fs.writeFileSync(f, r.bytes);
  const out = execFileSync('pdfinfo', ['-box', f]).toString();
  assert.match(out, /Pages:\s+1/); const w = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(out); assert.ok(Math.abs(Number(w[1]) - r.mediaBox[2]) < 0.1);
  const box = k => new RegExp(k + ':\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)').exec(out).slice(1).map(Number);
  const trim = box('TrimBox'), bleed = box('BleedBox'); assert.ok(Math.abs(trim[0] - r.trimBox[0]) < 0.1 && Math.abs(trim[2] - r.trimBox[2]) < 0.1); assert.ok(Math.abs(bleed[0] - r.bleedBox[0]) < 0.1);
  fs.unlinkSync(f);
}); else console.log('skip: pdfinfo not installed');
console.log(n + ' passed');
