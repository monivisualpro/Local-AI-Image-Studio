/**
 * File encoders that the browser canvas cannot make: BMP, TIFF (8-bit RGBA, 16-bit grey) and 16-bit grey PNG.
 * Pure (no DOM). PNG needs zlib deflate: pass `deflate` (browser: CompressionStream, tests: node zlib).
 */
const u32 = (v: DataView, o: number, n: number, le = true) => v.setUint32(o, n >>> 0, le);

/** 24-bit BMP. Transparent pixels are composited over `bg` (BMP has no reliable alpha). */
export function encodeBmp(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, bg: [number, number, number] = [255, 255, 255]): Uint8Array {
  const row = Math.ceil((w * 3) / 4) * 4, size = 54 + row * h, out = new Uint8Array(size), v = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d; u32(v, 2, size); u32(v, 10, 54); u32(v, 14, 40); u32(v, 18, w); u32(v, 22, h); v.setUint16(26, 1, true); v.setUint16(28, 24, true); u32(v, 34, row * h); u32(v, 38, 2835); u32(v, 42, 2835);
  for (let y = 0; y < h; y++) {
    let o = 54 + (h - 1 - y) * row;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, a = rgba[i + 3] / 255;
      out[o++] = Math.round(rgba[i + 2] * a + bg[2] * (1 - a)); out[o++] = Math.round(rgba[i + 1] * a + bg[1] * (1 - a)); out[o++] = Math.round(rgba[i] * a + bg[0] * (1 - a));
    }
  }
  return out;
}

interface TiffTag { tag: number; type: number; count: number; value: number | number[] }
function tiff(w: number, h: number, bits: number[], photometric: number, extraAlpha: boolean, pixels: Uint8Array, meta: string): Uint8Array {
  const spp = bits.length, tags: TiffTag[] = [
    { tag: 256, type: 4, count: 1, value: w }, { tag: 257, type: 4, count: 1, value: h }, { tag: 258, type: 3, count: spp, value: bits }, { tag: 259, type: 3, count: 1, value: 1 },
    { tag: 262, type: 3, count: 1, value: photometric }, { tag: 270, type: 2, count: meta.length + 1, value: [] }, { tag: 273, type: 4, count: 1, value: 0 }, { tag: 277, type: 3, count: 1, value: spp },
    { tag: 278, type: 4, count: 1, value: h }, { tag: 279, type: 4, count: 1, value: pixels.length },
  ];
  if (extraAlpha) tags.push({ tag: 338, type: 3, count: 1, value: 2 });
  if (bits[0] === 16) tags.push({ tag: 339, type: 3, count: 1, value: 1 });
  tags.sort((a, b) => a.tag - b.tag);
  const ifdSize = 2 + tags.length * 12 + 4; let extra = 8 + ifdSize;
  const offsets = new Map<number, number>();
  for (const t of tags) { const bytes = (t.type === 3 ? 2 : t.type === 4 ? 4 : 1) * t.count; if (bytes > 4) { offsets.set(t.tag, extra); extra += bytes + (bytes & 1); } }
  const dataOff = extra, out = new Uint8Array(dataOff + pixels.length), v = new DataView(out.buffer);
  out[0] = 0x49; out[1] = 0x49; v.setUint16(2, 42, true); u32(v, 4, 8); v.setUint16(8, tags.length, true);
  tags.forEach((t, i) => {
    const o = 10 + i * 12; v.setUint16(o, t.tag, true); v.setUint16(o + 2, t.type, true); u32(v, o + 4, t.count);
    if (t.tag === 273) { u32(v, o + 8, dataOff); return; }
    const bytes = (t.type === 3 ? 2 : t.type === 4 ? 4 : 1) * t.count;
    if (t.tag === 270) { u32(v, o + 8, offsets.get(270)!); for (let k = 0; k < meta.length; k++) out[offsets.get(270)! + k] = meta.charCodeAt(k) & 127; return; }
    const arr = Array.isArray(t.value) ? t.value : [t.value];
    if (bytes <= 4) { if (t.type === 3) arr.forEach((x, k) => v.setUint16(o + 8 + k * 2, x, true)); else u32(v, o + 8, arr[0]); }
    else { u32(v, o + 8, offsets.get(t.tag)!); arr.forEach((x, k) => v.setUint16(offsets.get(t.tag)! + k * 2, x, true)); }
  });
  u32(v, 10 + tags.length * 12, 0); out.set(pixels, dataOff); return out;
}
/** Uncompressed 8-bit RGBA TIFF (straight alpha). */
export function encodeTiffRgba(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, description = ''): Uint8Array {
  return tiff(w, h, [8, 8, 8, 8], 2, true, new Uint8Array(rgba.buffer, rgba.byteOffset, w * h * 4), description);
}
/** Uncompressed 16-bit greyscale TIFF (real 16-bit data). */
export function encodeTiffGray16(gray: Uint16Array, w: number, h: number, description = ''): Uint8Array {
  const px = new Uint8Array(w * h * 2), v = new DataView(px.buffer); for (let i = 0; i < gray.length; i++) v.setUint16(i * 2, gray[i], true);
  return tiff(w, h, [16], 1, false, px, description);
}

/* ---------------------------------------------------------------- PNG */
let crcTable: Uint32Array | null = null;
export function crc32(buf: Uint8Array): number {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer); v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i); out.set(data, 8); v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length))); return out;
}
/** 16-bit greyscale PNG with optional text chunks (key/value metadata). `deflate` compresses with zlib. */
export async function encodePng16Gray(gray: Uint16Array, w: number, h: number, deflate: (raw: Uint8Array) => Promise<Uint8Array>, text: Record<string, string> = {}): Promise<Uint8Array> {
  const raw = new Uint8Array(h * (1 + w * 2));
  for (let y = 0; y < h; y++) { raw[y * (1 + w * 2)] = 0; for (let x = 0; x < w; x++) { const g = gray[y * w + x], o = y * (1 + w * 2) + 1 + x * 2; raw[o] = g >> 8; raw[o + 1] = g & 255; } }
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer); v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 16; ihdr[9] = 0;
  const parts: Uint8Array[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr)];
  const enc = new TextEncoder();
  for (const [k, val] of Object.entries(text)) { const kb = enc.encode(k.slice(0, 79)), vb = enc.encode(val), t = new Uint8Array(kb.length + 1 + vb.length); t.set(kb); t.set(vb, kb.length + 1); parts.push(chunk('tEXt', t)); }
  parts.push(chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
/** Browser zlib via CompressionStream. */
export async function browserDeflate(raw: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate'), w = cs.writable.getWriter(); void w.write(raw as unknown as BufferSource); void w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}
export const toBase64 = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
