/** Writers and a reader for formats the browser cannot make itself: BMP, TIFF (read and write), GIF (single frame) and PDF (one JPEG page). */
export interface Rgba { data: Uint8ClampedArray; width: number; height: number }
const u16 = (v: number) => [v & 255, (v >> 8) & 255], u32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];

/** 32-bit BMP with alpha (BITMAPV4HEADER), bottom-up. */
export function encodeBmp(img: Rgba): Uint8Array {
  const { width: w, height: h, data: d } = img, size = w * h * 4, head = 14 + 108, out = new Uint8Array(head + size), dv = new DataView(out.buffer);
  out[0] = 0x42; out[1] = 0x4d; dv.setUint32(2, head + size, true); dv.setUint32(10, head, true);
  dv.setUint32(14, 108, true); dv.setInt32(18, w, true); dv.setInt32(22, h, true); dv.setUint16(26, 1, true); dv.setUint16(28, 32, true); dv.setUint32(30, 3, true); dv.setUint32(34, size, true);
  dv.setUint32(38, 2835, true); dv.setUint32(42, 2835, true); dv.setUint32(54, 0x00ff0000, true); dv.setUint32(58, 0x0000ff00, true); dv.setUint32(62, 0x000000ff, true); dv.setUint32(66, 0xff000000, true); dv.setUint32(70, 0x73524742, true);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((h - 1 - y) * w + x) * 4, o = head + (y * w + x) * 4; out[o] = d[s + 2]; out[o + 1] = d[s + 1]; out[o + 2] = d[s]; out[o + 3] = d[s + 3]; }
  return out;
}

/** Baseline little-endian TIFF, 8-bit RGBA, uncompressed, one strip, unassociated alpha. */
export function encodeTiff(img: Rgba): Uint8Array {
  const { width: w, height: h, data: d } = img, pix = new Uint8Array(d.buffer, d.byteOffset, d.length);
  const entries: [number, number, number, number][] = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, 0], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 0], [277, 3, 1, 4], [278, 4, 1, h], [279, 4, 1, pix.length], [282, 5, 1, 0], [283, 5, 1, 0], [296, 3, 1, 2], [338, 3, 1, 2]];
  const ifdLen = 2 + entries.length * 12 + 4, extra = 8 + 8 + 8, bitsOff = 8 + ifdLen, resOff = bitsOff + 8, dataOff = bitsOff + extra;
  const out = new Uint8Array(dataOff + pix.length), dv = new DataView(out.buffer);
  out[0] = 0x49; out[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, 8, true); dv.setUint16(8, entries.length, true);
  entries.forEach(([tag, type, count, val], i) => {
    const o = 10 + i * 12; dv.setUint16(o, tag, true); dv.setUint16(o + 2, type, true); dv.setUint32(o + 4, count, true);
    if (tag === 258) dv.setUint32(o + 8, bitsOff, true); else if (tag === 273) dv.setUint32(o + 8, dataOff, true); else if (tag === 282) dv.setUint32(o + 8, resOff, true); else if (tag === 283) dv.setUint32(o + 8, resOff + 8, true);
    else if (type === 3) dv.setUint16(o + 8, val, true); else dv.setUint32(o + 8, val, true);
  });
  dv.setUint32(10 + entries.length * 12, 0, true);
  for (let i = 0; i < 4; i++) dv.setUint16(bitsOff + i * 2, 8, true);
  dv.setUint32(resOff, 72, true); dv.setUint32(resOff + 4, 1, true); dv.setUint32(resOff + 8, 72, true); dv.setUint32(resOff + 12, 1, true);
  out.set(pix, dataOff); return out;
}

/** Reads baseline TIFF: 8-bit grey, RGB or RGBA (also grey+alpha), uncompressed or PackBits, chunky layout, either byte order. */
export function decodeTiff(buf: Uint8Array): Rgba {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), le = buf[0] === 0x49 && buf[1] === 0x49;
  if (!(le || (buf[0] === 0x4d && buf[1] === 0x4d)) || dv.getUint16(2, le) !== 42) throw new Error('This is not a TIFF file.');
  const ifd = dv.getUint32(4, le), n = dv.getUint16(ifd, le), tags = new Map<number, number[]>();
  const typeSize = (t: number) => ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 } as Record<number, number>)[t] ?? 1;
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12, tag = dv.getUint16(o, le), type = dv.getUint16(o + 2, le), count = dv.getUint32(o + 4, le), sz = typeSize(type) * count, at = sz <= 4 ? o + 8 : dv.getUint32(o + 8, le), vals: number[] = [];
    for (let k = 0; k < Math.min(count, 4096); k++) vals.push(type === 3 ? dv.getUint16(at + k * 2, le) : type === 4 ? dv.getUint32(at + k * 4, le) : buf[at + k]);
    tags.set(tag, vals);
  }
  const g = (t: number, d = 0) => tags.get(t)?.[0] ?? d;
  const w = g(256), h = g(257), comp = g(259, 1), photo = g(262), spp = g(277, 1), planar = g(284, 1), bits = tags.get(258) ?? [8];
  if (!w || !h) throw new Error('This TIFF has no size.');
  if (bits.some(b => b !== 8)) throw new Error('Only 8-bit TIFF files can be opened (this one uses ' + bits[0] + ' bits).');
  if (planar !== 1) throw new Error('Planar TIFF files are not supported.');
  if (comp !== 1 && comp !== 32773) throw new Error(`TIFF compression ${comp} is not supported (only none and PackBits).`);
  if (photo !== 0 && photo !== 1 && photo !== 2) throw new Error('Only grey and RGB TIFF files can be opened.');
  const offs = tags.get(273) ?? [], cnts = tags.get(279) ?? [], rps = g(278, h), raw = new Uint8Array(w * h * spp); let pos = 0;
  for (let s = 0; s < offs.length; s++) {
    let chunk = buf.subarray(offs[s], offs[s] + (cnts[s] ?? buf.length - offs[s]));
    if (comp === 32773) { const rows = Math.min(rps, h - s * rps), want = rows * w * spp, out = new Uint8Array(want); let i = 0, o = 0; while (i < chunk.length && o < want) { const c = (chunk[i++] << 24) >> 24; if (c >= 0) { for (let k = 0; k <= c && o < want; k++) out[o++] = chunk[i++]; } else if (c !== -128) { const v = chunk[i++]; for (let k = 0; k < 1 - c && o < want; k++) out[o++] = v; } } chunk = out; }
    raw.set(chunk.subarray(0, Math.min(chunk.length, raw.length - pos)), pos); pos += chunk.length;
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const s = p * spp, o = p * 4;
    if (spp >= 3) { out[o] = raw[s]; out[o + 1] = raw[s + 1]; out[o + 2] = raw[s + 2]; out[o + 3] = spp >= 4 ? raw[s + 3] : 255; }
    else { const v = photo === 0 ? 255 - raw[s] : raw[s]; out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = spp === 2 ? raw[s + 1] : 255; }
  }
  return { data: out, width: w, height: h };
}

/** A one-page PDF whose page is exactly the picture (JPEG bytes embedded with DCTDecode). */
export function encodePdfFromJpeg(jpeg: Uint8Array, w: number, h: number, dpi = 96): Uint8Array {
  const pw = (w * 72) / dpi, ph = (h * 72) / dpi, enc = new TextEncoder(), parts: Uint8Array[] = [], offs: number[] = []; let len = 0;
  const push = (b: Uint8Array | string) => { const x = typeof b === 'string' ? enc.encode(b) : b; parts.push(x); len += x.length; };
  const obj = (n: number, body: string) => { offs[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(3)} ${ph.toFixed(3)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offs[4] = len; push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`); push(jpeg); push('\nendstream\nendobj\n');
  const content = `q ${pw.toFixed(3)} 0 0 ${ph.toFixed(3)} 0 0 cm /Im0 Do Q`; obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = len; let x = `xref\n0 6\n0000000000 65535 f \n`; for (let i = 1; i <= 5; i++) x += `${String(offs[i]).padStart(10, '0')} 00000 n \n`;
  push(x + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}

/* ------------------------------------------------------------------ GIF */
/** Median-cut palette of up to 255 colours (+1 transparent) and an index per pixel. Pixels with alpha < 128 become transparent. */
export function quantize(img: Rgba, maxColors = 255): { palette: number[][]; indices: Uint8Array; transparent: boolean } {
  const { data: d, width: w, height: h } = img, idx = new Uint8Array(w * h), px: number[] = []; let transparent = false;
  for (let p = 0; p < w * h; p++) if (d[p * 4 + 3] >= 128) px.push(p); else transparent = true;
  const q = (v: number) => v >> 3, key = (p: number) => (q(d[p * 4]) << 10) | (q(d[p * 4 + 1]) << 5) | q(d[p * 4 + 2]), counts = new Map<number, number>();
  for (const p of px) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1);
  type Box = { keys: number[] }; const rgb = (k: number) => [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4];
  let boxes: Box[] = [{ keys: [...counts.keys()] }]; const range = (b: Box) => { const lo = [255, 255, 255], hi = [0, 0, 0]; for (const k of b.keys) { const c = rgb(k); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i]); hi[i] = Math.max(hi[i], c[i]); } } return hi.map((v, i) => v - lo[i]); };
  while (boxes.length < maxColors) {
    let best = -1, bs = 0, ch = 0; boxes.forEach((b, i) => { if (b.keys.length < 2) return; const r = range(b), m = Math.max(...r); if (m > bs) { bs = m; best = i; ch = r.indexOf(m); } });
    if (best < 0) break; const b = boxes[best], sorted = [...b.keys].sort((a, c) => rgb(a)[ch] - rgb(c)[ch]); let tot = 0; for (const k of sorted) tot += counts.get(k)!;
    let acc = 0, cut = 1; for (let i = 0; i < sorted.length - 1; i++) { acc += counts.get(sorted[i])!; cut = i + 1; if (acc >= tot / 2) break; }
    boxes.splice(best, 1, { keys: sorted.slice(0, cut) }, { keys: sorted.slice(cut) });
  }
  const palette: number[][] = [], map = new Map<number, number>();
  boxes.forEach((b, i) => { let r = 0, g = 0, bl = 0, n = 0; for (const k of b.keys) { const c = rgb(k), m = counts.get(k)!; r += c[0] * m; g += c[1] * m; bl += c[2] * m; n += m; map.set(k, i); } palette.push([Math.round(r / n), Math.round(g / n), Math.round(bl / n)]); });
  if (!palette.length) palette.push([0, 0, 0]);
  const tIndex = transparent ? palette.length : -1; if (transparent) palette.push([0, 0, 0]);
  for (let p = 0; p < w * h; p++) idx[p] = d[p * 4 + 3] >= 128 ? map.get(key(p))! : tIndex;
  void boxes; return { palette, indices: idx, transparent };
}
export function encodeGif(img: Rgba): Uint8Array {
  const { width: w, height: h } = img, { palette, indices, transparent } = quantize(img);
  let bits = 1; while ((1 << bits) < palette.length) bits++; const size = 1 << bits;
  const out: number[] = [...new TextEncoder().encode('GIF89a'), ...u16(w), ...u16(h), 0x80 | ((bits - 1) << 4) | (bits - 1), 0, 0];
  for (let i = 0; i < size; i++) out.push(...(palette[i] ?? [0, 0, 0]));
  if (transparent) out.push(0x21, 0xf9, 4, 1, 0, 0, palette.length - 1, 0);
  out.push(0x2c, ...u16(0), ...u16(0), ...u16(w), ...u16(h), 0);
  const minCode = Math.max(2, bits); out.push(minCode);
  const clear = 1 << minCode, eoi = clear + 1, bytes: number[] = []; let cur = 0, nbits = 0, codeSize = minCode + 1, next = eoi + 1, dict = new Map<number, number>();
  const emit = (c: number) => { cur |= c << nbits; nbits += codeSize; while (nbits >= 8) { bytes.push(cur & 255); cur >>>= 8; nbits -= 8; } };
  emit(clear); let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i], k = prefix * 4096 + c, hit = dict.get(k);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix); if (next < 4096) { dict.set(k, next++); if (next - 1 === (1 << codeSize) && codeSize < 12) codeSize++; } else { emit(clear); dict = new Map(); codeSize = minCode + 1; next = eoi + 1; }
    prefix = c;
  }
  emit(prefix); emit(eoi); if (nbits > 0) bytes.push(cur & 255);
  for (let i = 0; i < bytes.length; i += 255) { const n = Math.min(255, bytes.length - i); out.push(n, ...bytes.slice(i, i + n)); }
  out.push(0, 0x3b); return Uint8Array.from(out);
}
