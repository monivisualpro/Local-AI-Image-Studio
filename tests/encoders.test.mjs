// File encoders: BMP, TIFF, 16-bit PNG. Run: node tests/encoders.test.mjs
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { encodeBmp, encodeTiffRgba, encodeTiffGray16, encodePng16Gray, crc32 } from '../src/editor/encoders.ts';

let failed = 0;
const test = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

await test('crc32 of "123456789" is cbf43926', () => assert.equal(crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926'));
await test('BMP header, size and pixel order', () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 0]); const b = encodeBmp(rgba, 2, 2);
  assert.equal(String.fromCharCode(b[0], b[1]), 'BM'); assert.equal(b.length, 54 + 8 * 2);
  // bottom row first: blue then transparent->white; padded to 8 bytes
  assert.deepEqual(Array.from(b.subarray(54, 60)), [255, 0, 0, 255, 255, 255]);
  assert.deepEqual(Array.from(b.subarray(62, 68)), [0, 0, 255, 0, 255, 0]);
});
await test('TIFF RGBA structure and pixel data', () => {
  const rgba = new Uint8ClampedArray([1, 2, 3, 4, 5, 6, 7, 8]); const t = encodeTiffRgba(rgba, 2, 1, 'test');
  const v = new DataView(t.buffer); assert.equal(v.getUint16(0, true), 0x4949); assert.equal(v.getUint16(2, true), 42);
  const n = v.getUint16(8, true); let strip = 0, w = 0, spp = 0;
  for (let i = 0; i < n; i++) { const o = 10 + i * 12, tag = v.getUint16(o, true); if (tag === 273) strip = v.getUint32(o + 8, true); if (tag === 256) w = v.getUint32(o + 8, true); if (tag === 277) spp = v.getUint16(o + 8, true); }
  assert.equal(w, 2); assert.equal(spp, 4); assert.deepEqual(Array.from(t.subarray(strip, strip + 8)), [1, 2, 3, 4, 5, 6, 7, 8]);
});
await test('TIFF 16-bit grey keeps full 16-bit values', () => {
  const t = encodeTiffGray16(new Uint16Array([0, 65535, 12345, 40000]), 2, 2); const v = new DataView(t.buffer);
  const n = v.getUint16(8, true); let strip = 0, bits = 0;
  for (let i = 0; i < n; i++) { const o = 10 + i * 12, tag = v.getUint16(o, true); if (tag === 273) strip = v.getUint32(o + 8, true); if (tag === 258) bits = v.getUint16(o + 8, true); }
  assert.equal(bits, 16); assert.equal(v.getUint16(strip + 2, true), 65535); assert.equal(v.getUint16(strip + 4, true), 12345);
});
await test('16-bit grey PNG decodes with node zlib and keeps 16-bit values + text metadata', async () => {
  const g = new Uint16Array([0, 65535, 257, 40000]), png = await encodePng16Gray(g, 2, 2, async raw => new Uint8Array(zlib.deflateSync(raw)), { Model: 'test-model' });
  assert.deepEqual(Array.from(png.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
  const v = new DataView(png.buffer, png.byteOffset); assert.equal(png[24], 16); assert.equal(png[25], 0);
  let o = 8, idat = null, text = '';
  while (o < png.length) { const len = v.getUint32(o), type = String.fromCharCode(...png.subarray(o + 4, o + 8)), data = png.subarray(o + 8, o + 8 + len); if (type === 'IDAT') idat = data; if (type === 'tEXt') text = new TextDecoder().decode(data); o += 12 + len; }
  const raw = zlib.inflateSync(Buffer.from(idat)); assert.equal(raw.length, 2 * (1 + 4));
  assert.equal((raw[1] << 8) | raw[2], 0); assert.equal((raw[3] << 8) | raw[4], 65535); assert.equal((raw[6] << 8) | raw[7], 257);
  assert.ok(text.startsWith('Model')); assert.ok(text.includes('test-model'));
});
if (failed) { console.log(`\n${failed} failed`); process.exit(1); } else console.log('\nall encoder tests passed');
