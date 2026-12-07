/** Match Color (colour transfer in CIE Lab, mean/spread matching) and HDR Toning (single-picture tone compression). Plain RGBA in and out, alpha untouched. */
import { cloneImg, gaussianBlur, type Img } from './filters.ts';

const clamp = (v: number, lo = 0, hi = 255) => (v < lo ? lo : v > hi ? hi : v);
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const gam = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const fi = (t: number) => { const t3 = t * t * t; return t3 > 216 / 24389 ? t3 : (116 * t - 16) / (24389 / 27); };
const XN = 0.95047, ZN = 1.08883;
export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / XN, y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B, z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / ZN;
  const fx = f(x), fy = f(y), fz = f(z); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200, x = fi(fx) * XN, y = fi(fy), z = fi(fz) * ZN;
  const R = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z, G = -0.969266 * x + 1.8760108 * y + 0.041556 * z, B = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  return [clamp(gam(Math.max(0, R))), clamp(gam(Math.max(0, G))), clamp(gam(Math.max(0, B)))];
}
export interface LabStats { n: number; mean: [number, number, number]; std: [number, number, number] }
/** Mean and spread of L, a, b over pixels that are not transparent. */
export function labStats(img: Img): LabStats {
  const s = [0, 0, 0], q = [0, 0, 0]; let n = 0;
  for (let i = 0; i < img.data.length; i += 4) { if (!img.data[i + 3]) continue; const l = rgbToLab(img.data[i], img.data[i + 1], img.data[i + 2]); for (let c = 0; c < 3; c++) { s[c] += l[c]; q[c] += l[c] * l[c]; } n++; }
  if (!n) return { n: 0, mean: [0, 0, 0], std: [0, 0, 0] };
  const mean = s.map(v => v / n) as [number, number, number]; return { n, mean, std: q.map((v, c) => Math.sqrt(Math.max(0, v / n - mean[c] * mean[c]))) as [number, number, number] };
}
export interface MatchOpts { luminance: number; intensity: number; fade: number; neutralize: boolean }
/** Match Color: the target's colours are moved to the source's average and spread. luminance and intensity are % (100 = full match, up to 200 pushes further); fade is % of the original kept; neutralize removes the target's overall colour cast instead of copying the source's. */
export function matchColor(target: Img, source: Img, o: MatchOpts): Img {
  const t = labStats(target), s = labStats(source), out = cloneImg(target); if (!t.n || !s.n) return out;
  const lumK = o.luminance / 100, intK = o.intensity / 100, fade = clamp(o.fade, 0, 100) / 100;
  const ratio = (c: number) => (t.std[c] > 1e-6 ? s.std[c] / t.std[c] : 1), srcMean = (c: number) => (o.neutralize && c > 0 ? 0 : s.mean[c]);
  for (let i = 0; i < out.data.length; i += 4) {
    if (!target.data[i + 3]) continue;
    const l = rgbToLab(target.data[i], target.data[i + 1], target.data[i + 2]), m: number[] = [0, 0, 0];
    for (let c = 0; c < 3; c++) { const matched = (l[c] - t.mean[c]) * ratio(c) + srcMean(c), k = c === 0 ? lumK : intK; m[c] = l[c] + (matched - l[c]) * k; }
    m[0] = clamp(m[0], 0, 100);
    const rgb = labToRgb(m[0], m[1], m[2]);
    for (let c = 0; c < 3; c++) out.data[i + c] = clamp(target.data[i + c] * fade + rgb[c] * (1 - fade));
  }
  return out;
}
export interface HdrOpts { radius: number; strength: number; detail: number; exposure: number; gamma: number; saturation: number }
/** HDR Toning on one picture: the large-scale brightness is compressed (`strength` %), fine detail is kept or boosted (`detail` %), then exposure (stops), gamma and saturation (%) are applied. All neutral (0, 100, 0, 1, 100) returns the picture unchanged. */
export function hdrTone(img: Img, o: HdrOpts): Img {
  const out = cloneImg(img), n = img.width * img.height;
  if (o.strength === 0 && o.detail === 100 && o.exposure === 0 && o.gamma === 1 && o.saturation === 100) return out;
  const Y = new Float32Array(n), logI = { data: new Uint8ClampedArray(n * 4), width: img.width, height: img.height };
  for (let p = 0; p < n; p++) { const i = p * 4, y = Math.max(1e-4, 0.2126 * lin(img.data[i]) + 0.7152 * lin(img.data[i + 1]) + 0.0722 * lin(img.data[i + 2])); Y[p] = y; const v = clamp(((Math.log2(y) + 13.3) / 13.3) * 255); logI.data[i] = logI.data[i + 1] = logI.data[i + 2] = v; logI.data[i + 3] = 255; }
  const base = gaussianBlur(logI, Math.max(1, o.radius)), comp = 1 - clamp(o.strength, 0, 100) / 100 * 0.75, det = o.detail / 100, ev = Math.pow(2, o.exposure), mid = Math.log2(0.18);
  for (let p = 0; p < n; p++) {
    const i = p * 4, lg = Math.log2(Y[p]), bs = (base.data[i] / 255) * 13.3 - 13.3, d = lg - bs, nl = mid + (bs - mid) * comp + d * det, ny = Math.pow(2, nl) * ev, k = ny / Y[p];
    for (let c = 0; c < 3; c++) {
      const L = lin(img.data[i + c]), sat = Y[p] + (L - Y[p]) * (o.saturation / 100), v = Math.min(1, Math.max(0, sat * k));
      out.data[i + c] = clamp(gam(Math.pow(v, 1 / Math.max(0.1, o.gamma))));
    }
  }
  return out;
}
