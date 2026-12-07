/** Print helpers: paper sizes, bleed, crop marks, a basic CMYK conversion and the two file writers (PDF with TrimBox/BleedBox, CMYK TIFF).
 *  Everything is pure (plain byte arrays) so it can be unit tested. Colour: `rgbToCmyk` below is the simple "take out black" formula with no profile (used only when the user picks "No profile"); the default path is
 *  colour-managed conversion with an ICC press profile (icc.ts), embedded in the TIFF and PDF. Even so, a proof from the printer is still the only real colour check. */
export const MM_PER_INCH = 25.4;
export const mmToPx = (mm: number, dpi: number) => Math.round((mm / MM_PER_INCH) * dpi);
export interface Rgba { data: Uint8ClampedArray; width: number; height: number }

/** Copies the picture into a bigger canvas-sized buffer, repeating the outermost pixels outward so the bleed has real colour (not white). */
export function addBleed(img: Rgba, b: number): Rgba {
  if (b <= 0) return img;
  const { width: w, height: h, data: s } = img, W = w + 2 * b, H = h + 2 * b, out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(h - 1, Math.max(0, y - b));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(w - 1, Math.max(0, x - b)), i = (sy * w + sx) * 4, o = (y * W + x) * 4;
      out[o] = s[i]; out[o + 1] = s[i + 1]; out[o + 2] = s[i + 2]; out[o + 3] = s[i + 3];
    }
  }
  return { data: out, width: W, height: H };
}

/** Naive CMYK (0..255 per channel). No colour profile - see the note at the top. */
export function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const k = 255 - Math.max(r, g, b);
  if (k >= 255) return [0, 0, 0, 255];
  const d = 255 - k;
  return [Math.round(((255 - r - k) / d) * 255), Math.round(((255 - g - k) / d) * 255), Math.round(((255 - b - k) / d) * 255), k];
}

/** Uncompressed baseline TIFF, 8-bit CMYK (PhotometricInterpretation 5), little endian, with the resolution set. Transparent pixels print as white. */
export function encodeCmykTiff(img: Rgba, dpi: number, opt: { cmyk?: Uint8Array; icc?: Uint8Array } = {}): Uint8Array {
  const { width: w, height: h, data: d } = img;
  const entries: [number, number, number, number][] = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, 0], [259, 3, 1, 1], [262, 3, 1, 5], [273, 4, 1, 0], [277, 3, 1, 4], [278, 4, 1, h], [279, 4, 1, w * h * 4], [282, 5, 1, 0], [283, 5, 1, 0], [296, 3, 1, 2], [332, 3, 1, 1], ...(opt.icc ? [[34675, 7, opt.icc.length, 0] as [number, number, number, number]] : [])];
  entries.sort((a, b) => a[0] - b[0]);   // TIFF wants tags in ascending order
  const ifdLen = 2 + entries.length * 12 + 4, bitsOff = 8 + ifdLen, resOff = bitsOff + 8, iccOff = resOff + 16, dataOff = iccOff + (opt.icc ? opt.icc.length + (opt.icc.length & 1) : 0);
  const out = new Uint8Array(dataOff + w * h * 4), dv = new DataView(out.buffer);
  out[0] = 0x49; out[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, 8, true); dv.setUint16(8, entries.length, true);
  entries.forEach(([tag, type, count, val], i) => {
    const o = 10 + i * 12; dv.setUint16(o, tag, true); dv.setUint16(o + 2, type, true); dv.setUint32(o + 4, count, true);
    if (tag === 258) dv.setUint32(o + 8, bitsOff, true);
    else if (tag === 273) dv.setUint32(o + 8, dataOff, true);
    else if (tag === 282) dv.setUint32(o + 8, resOff, true);
    else if (tag === 283) dv.setUint32(o + 8, resOff + 8, true);
    else if (tag === 34675) dv.setUint32(o + 8, iccOff, true);
    else if (type === 3) dv.setUint16(o + 8, val, true);
    else dv.setUint32(o + 8, val, true);
  });
  dv.setUint32(10 + entries.length * 12, 0, true);
  for (let i = 0; i < 4; i++) dv.setUint16(bitsOff + i * 2, 8, true);
  dv.setUint32(resOff, Math.round(dpi), true); dv.setUint32(resOff + 4, 1, true); dv.setUint32(resOff + 8, Math.round(dpi), true); dv.setUint32(resOff + 12, 1, true);
  if (opt.icc) out.set(opt.icc, iccOff);
  if (opt.cmyk) { if (opt.cmyk.length !== w * h * 4) throw new Error('CMYK data does not match the picture size.'); out.set(opt.cmyk, dataOff); return out; }
  for (let p = 0, o = dataOff; p < w * h; p++, o += 4) {
    const a = d[p * 4 + 3] / 255, r = d[p * 4] * a + 255 * (1 - a), g = d[p * 4 + 1] * a + 255 * (1 - a), b = d[p * 4 + 2] * a + 255 * (1 - a);
    const c = rgbToCmyk(Math.round(r), Math.round(g), Math.round(b)); out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = c[3];
  }
  return out;
}

export interface PrintPdfOpts { jpeg: Uint8Array; cmyk?: { flate: Uint8Array; icc: Uint8Array };   // cmyk: zlib-compressed 8-bit CMYK pixels + the ICC profile they were converted with (replaces the RGB JPEG)
  trimW: number; trimH: number; bleed: number; dpi: number; marks: boolean; slugMm?: number }
/** One-page PDF: the JPEG (trim + bleed on every side) centred on a page with extra margin for crop marks. TrimBox = final cut size, BleedBox = picture. Units in px at `dpi`. */
export function encodePrintPdf(o: PrintPdfOpts): { bytes: Uint8Array; pageMm: [number, number]; trimBox: number[]; bleedBox: number[]; mediaBox: number[] } {
  const pt = (px: number) => (px * 72) / o.dpi, slugPt = o.marks ? ((o.slugMm ?? 6) / MM_PER_INCH) * 72 : 0;
  const imgW = o.trimW + 2 * o.bleed, imgH = o.trimH + 2 * o.bleed, bleedPt = pt(o.bleed);
  const pw = pt(imgW) + 2 * slugPt, ph = pt(imgH) + 2 * slugPt;
  const bleedBox = [slugPt, slugPt, slugPt + pt(imgW), slugPt + pt(imgH)], trimBox = [slugPt + bleedPt, slugPt + bleedPt, slugPt + bleedPt + pt(o.trimW), slugPt + bleedPt + pt(o.trimH)], mediaBox = [0, 0, pw, ph];
  const f = (a: number[]) => a.map(v => v.toFixed(3)).join(' ');
  let content = `q ${pt(imgW).toFixed(3)} 0 0 ${pt(imgH).toFixed(3)} ${slugPt.toFixed(3)} ${slugPt.toFixed(3)} cm /Im0 Do Q\n`;
  if (o.marks) {
    const gap = pt(Math.max(o.bleed, 1)) + 1, len = Math.max(8, slugPt - gap - 1), [x0, y0, x1, y1] = trimBox;
    const L = (a: number, b: number, c: number, d: number) => `${a.toFixed(3)} ${b.toFixed(3)} m ${c.toFixed(3)} ${d.toFixed(3)} l S\n`;
    content += 'q 0.25 w 0 0 0 1 K\n';       // registration-black hairlines, CMYK black
    for (const x of [x0, x1]) { content += L(x, y0 - gap, x, y0 - gap - len) + L(x, y1 + gap, x, y1 + gap + len); }
    for (const y of [y0, y1]) { content += L(x0 - gap, y, x0 - gap - len, y) + L(x1 + gap, y, x1 + gap + len, y); }
    content += 'Q\n';
  }
  const enc = new TextEncoder(), parts: Uint8Array[] = [], offs: number[] = []; let len = 0;
  const push = (b: Uint8Array | string) => { const x = typeof b === 'string' ? enc.encode(b) : b; parts.push(x); len += x.length; };
  const obj = (n: number, body: string) => { offs[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [${f(mediaBox)}] /BleedBox [${f(bleedBox)}] /TrimBox [${f(trimBox)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offs[4] = len;
  if (o.cmyk) {
    push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace [/ICCBased 6 0 R] /BitsPerComponent 8 /Filter /FlateDecode /Length ${o.cmyk.flate.length} >>\nstream\n`); push(o.cmyk.flate); push('\nendstream\nendobj\n');
  } else {
    push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${o.jpeg.length} >>\nstream\n`); push(o.jpeg); push('\nendstream\nendobj\n');
  }
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}endstream`);
  if (o.cmyk) { offs[6] = len; push(`6 0 obj\n<< /N 4 /Alternate /DeviceCMYK /Length ${o.cmyk.icc.length} >>\nstream\n`); push(o.cmyk.icc); push('\nendstream\nendobj\n'); }
  const nObj = o.cmyk ? 6 : 5;
  const xref = len; let x = `xref\n0 ${nObj + 1}\n0000000000 65535 f \n`; for (let i = 1; i <= nObj; i++) x += `${String(offs[i]).padStart(10, '0')} 00000 n \n`;
  push(x + `trailer\n<< /Size ${nObj + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const bytes = new Uint8Array(len); let p = 0; for (const q of parts) { bytes.set(q, p); p += q.length; }
  return { bytes, pageMm: [(pw / 72) * MM_PER_INCH, (ph / 72) * MM_PER_INCH], trimBox, bleedBox, mediaBox };
}
