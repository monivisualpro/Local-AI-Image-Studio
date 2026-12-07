import assert from 'node:assert/strict';
import { encodeBmp, encodeTiff, decodeTiff, encodePdfFromJpeg, encodeGif } from '../src/editor/formats.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4); return { data: d, width: w, height: h }; };
const photo = img(37, 23, (x, y) => [x * 6, y * 10, (x * y) % 256, x > 30 ? 128 : 255]);

t('BMP: header, size and pixel order (bottom-up BGRA)', () => { const b = encodeBmp(photo); assert.equal(String.fromCharCode(b[0], b[1]), 'BM'); const dv = new DataView(b.buffer); assert.equal(dv.getInt32(18, true), 37); assert.equal(dv.getInt32(22, true), 23); assert.equal(b.length, dv.getUint32(2, true)); const o = dv.getUint32(10, true); const last = o + (22 * 37 + 5) * 4; assert.deepEqual([b[o], b[o + 1], b[o + 2], b[o + 3]], [photo.data[(22 * 37) * 4 + 2], photo.data[(22 * 37) * 4 + 1], photo.data[(22 * 37) * 4], photo.data[(22 * 37) * 4 + 3]]); assert.equal(b[last + 3], photo.data[(0 * 37 + 5) * 4 + 3]); });
t('TIFF: write then read gives the same pixels', () => { const r = decodeTiff(encodeTiff(photo)); assert.equal(r.width, 37); assert.equal(r.height, 23); assert.deepEqual([...r.data], [...photo.data]); });
function tiffBE(w, h, spp, photo, comp, strip) {
  const tags = [[256, 3, w], [257, 3, h], [258, 3, 8], [259, 3, comp], [262, 3, photo], [273, 4, 0], [277, 3, spp], [278, 3, h], [279, 4, strip.length]];
  const bitsExtra = spp > 1 ? spp * 2 : 0, ifd = 8, ifdLen = 2 + tags.length * 12 + 4, bitsOff = ifd + ifdLen, dataOff = bitsOff + bitsExtra;
  const out = new Uint8Array(dataOff + strip.length), dv = new DataView(out.buffer); out.set([0x4d, 0x4d, 0, 42], 0); dv.setUint32(4, ifd); dv.setUint16(ifd, tags.length);
  tags.forEach(([tag, type, val], i) => { const o = ifd + 2 + i * 12; dv.setUint16(o, tag); dv.setUint16(o + 2, type); dv.setUint32(o + 4, tag === 258 ? spp : 1); if (tag === 258) { if (spp > 1) dv.setUint32(o + 8, bitsOff); else dv.setUint16(o + 8, 8); } else if (tag === 273) dv.setUint32(o + 8, dataOff); else if (type === 3) dv.setUint16(o + 8, val); else dv.setUint32(o + 8, val); });
  for (let i = 0; i < spp && spp > 1; i++) dv.setUint16(bitsOff + i * 2, 8); out.set(strip, dataOff); return out;
}
t('TIFF: reads big-endian grey (and white-is-zero) and PackBits RGB', () => {
  const g = decodeTiff(tiffBE(2, 1, 1, 1, 1, [10, 20])); assert.deepEqual([...g.data], [10, 10, 10, 255, 20, 20, 20, 255]);
  const inv = decodeTiff(tiffBE(2, 1, 1, 0, 1, [10, 20])); assert.deepEqual([...inv.data.slice(0, 3)], [245, 245, 245]);
  // 4 pixels RGB: run of 4 x (9,8,7) -> PackBits "-3, 9, 8, 7"? runs are per byte, so use literal + repeat: 12 bytes = 3 repeated triplets via literal
  const lit = [11, 9, 8, 7, 9, 8, 7, 9, 8, 7, 9, 8, 7], rgb = decodeTiff(tiffBE(4, 1, 3, 2, 32773, lit)); assert.deepEqual([...rgb.data.slice(12, 16)], [9, 8, 7, 255]);
  const run = [-11 & 255, 200, 0], runImg = decodeTiff(tiffBE(4, 1, 3, 2, 32773, [(257 - 12) & 255, 200])); assert.ok(runImg.data[0] === 200 && runImg.data[14] === 200, [...runImg.data].join());
});
t('TIFF: rejects unsupported files with a plain message', () => { assert.throws(() => decodeTiff(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), /not a TIFF/); const t16 = encodeTiff(photo); new DataView(t16.buffer).setUint16(10 + 2 * 12 + 8, 16, true); assert.throws(() => decodeTiff(t16), /8-bit/); const lzw = encodeTiff(photo); for (let i = 10; i < 10 + 13 * 12; i += 12) if (lzw[i] === 3 && lzw[i + 1] === 1) lzw[i + 8] = 5; assert.throws(() => decodeTiff(lzw), /compression 5/); });
t('PDF: one page, valid xref offsets, embeds the JPEG bytes', () => {
  const jpg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), pdf = encodePdfFromJpeg(jpg, 200, 100, 96), text = Buffer.from(pdf).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4') && text.trimEnd().endsWith('%%EOF')); const sx = Number(/startxref\n(\d+)/.exec(text)[1]); assert.equal(text.slice(sx, sx + 4), 'xref');
  for (const m of text.slice(sx).matchAll(/(\d{10}) 00000 n/g)) assert.match(text.slice(Number(m[1]), Number(m[1]) + 8), /^\d 0 obj/);
  assert.ok(text.includes('/MediaBox [0 0 150.000 75.000]')); assert.ok(text.includes('/Length 7')); assert.ok(text.includes('\xff\xd8\x01\x02\x03\xff\xd9'));
});
// A small GIF reader so the encoder is checked by decoding its own output.
function decodeGif(b) {
  let p = 6; const w = b[p] | (b[p + 1] << 8), h = b[p + 2] | (b[p + 3] << 8), flags = b[p + 4]; p += 7; const nct = 2 << (flags & 7), pal = []; for (let i = 0; i < nct; i++) pal.push([b[p++], b[p++], b[p++]]);
  let tIdx = -1; while (b[p] === 0x21) { if (b[p + 1] === 0xf9) { if (b[p + 3] & 1) tIdx = b[p + 6]; } p += 2; while (b[p]) p += b[p] + 1; p++; }
  assert.equal(b[p++], 0x2c); p += 8; p++; const minCode = b[p++]; const bytes = []; while (b[p]) { for (let i = 0; i < b[p]; i++) bytes.push(b[p + 1 + i]); p += b[p] + 1; }
  const clear = 1 << minCode, eoi = clear + 1; let dict = [], size = minCode + 1, bitpos = 0, prev = null; const out = [];
  const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict.push([i]); dict.push(null, null); size = minCode + 1; prev = null; };
  reset();
  for (;;) { let code = 0; for (let i = 0; i < size; i++) { code |= ((bytes[(bitpos + i) >> 3] >> ((bitpos + i) & 7)) & 1) << i; } bitpos += size; if (code === clear) { reset(); continue; } if (code === eoi) break;
    let entry; if (code < dict.length) entry = dict[code]; else entry = [...prev, prev[0]]; out.push(...entry); if (prev) dict.push([...prev, entry[0]]); prev = entry; if (dict.length === (1 << size) && size < 12) size++; }
  return { w, h, pal, tIdx, out };
}
t('GIF: decodes back to the same size, with colours close to the original', () => {
  const art = img(60, 40, (x, y) => (x < 30 ? [220, 30, 30, 255] : y < 20 ? [30, 200, 30, 255] : [30, 30, 220, 255])), g = decodeGif(encodeGif(art));
  assert.equal(g.w, 60); assert.equal(g.h, 40); assert.equal(g.out.length, 2400);
  for (const [x, y, c] of [[5, 5, [220, 30, 30]], [40, 5, [30, 200, 30]], [40, 30, [30, 30, 220]]]) { const q = g.pal[g.out[y * 60 + x]]; assert.ok(q.every((v, i) => Math.abs(v - c[i]) < 12), `${q} vs ${c}`); }
});
t('GIF: a busy photo exercises the code-size growth and still round-trips every index', () => {
  const noisy = img(64, 64, (x, y) => [(x * 37 + y * 11) % 256, (x * 5 + y * 71) % 256, (x * y) % 256, 255]), g = decodeGif(encodeGif(noisy)); assert.equal(g.out.length, 4096);
  let worst = 0; for (let p = 0; p < 4096; p++) { const q = g.pal[g.out[p]], o = noisy.data.slice(p * 4, p * 4 + 3); worst = Math.max(worst, Math.abs(q[0] - o[0]) + Math.abs(q[1] - o[1]) + Math.abs(q[2] - o[2])); } assert.ok(worst < 130, String(worst));
});
t('GIF: transparent pixels get the transparent index', () => { const a = img(8, 8, (x, y) => (x < 4 ? [255, 0, 0, 255] : [0, 0, 0, 0])), g = decodeGif(encodeGif(a)); assert.ok(g.tIdx >= 0); assert.equal(g.out[0 * 8 + 6], g.tIdx); assert.notEqual(g.out[0], g.tIdx); });
console.log(`${n} tests passed`);
