/** Warp Text: envelope-style distortions of a rendered text layer. The warp is stored on the text layer (style, bend, distortions) and re-applied each time the text is drawn, so the text stays editable. Pure, Node-testable. */
export const WARP_STYLES = [
  ['arc', 'Arc'], ['arc-lower', 'Arc Lower'], ['arc-upper', 'Arc Upper'], ['bulge', 'Bulge'], ['flag', 'Flag'], ['wave', 'Wave'], ['rise', 'Rise'], ['fisheye', 'Fisheye'], ['twist', 'Twist'],
] as const;
export type WarpStyle = (typeof WARP_STYLES)[number][0];
export interface TextWarp { style: WarpStyle | 'none'; bend: number; h: number; v: number }   // bend, h and v are -100..100 (%)
export const isWarpStyle = (s: unknown): s is WarpStyle => WARP_STYLES.some(w => w[0] === s);
export const NO_WARP: TextWarp = { style: 'none', bend: 0, h: 0, v: 0 };
export function cleanWarp(w: unknown): TextWarp | undefined {
  if (!w || typeof w !== 'object') return undefined; const o = w as Record<string, unknown>; if (!isWarpStyle(o.style)) return undefined;
  const n = (v: unknown) => Math.max(-100, Math.min(100, typeof v === 'number' && Number.isFinite(v) ? v : 0));
  return { style: o.style, bend: n(o.bend), h: n(o.h), v: n(o.v) };
}
export interface Img { data: Uint8ClampedArray; width: number; height: number }
/** Bounding box of the visible pixels, or null when the picture is empty. */
export function contentBox(img: Img): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}
/** Source position (su, sv) in -1..1 box coordinates for a destination (u, v). */
export function sourceOf(w: TextWarp, u: number, v: number): [number, number] {
  const b = w.bend / 100, hd = w.h / 100, vd = w.v / 100; let su = u, sv = v;
  switch (w.style) {
    case 'arc': sv = v + b * (1 - u * u); break;
    case 'arc-lower': sv = v + b * (1 - u * u) * (1 + v) / 2; break;
    case 'arc-upper': sv = v + b * (1 - u * u) * (1 - v) / 2; break;
    case 'bulge': sv = v / Math.max(0.2, 1 + b * (1 - u * u)); break;
    case 'flag': sv = v + b * 0.5 * Math.sin(Math.PI * (u + 1)); break;
    case 'wave': sv = v + b * 0.6 * Math.sin(Math.PI * (u + 1) * 1.5) * (1 - 0.3 * Math.abs(u)); break;
    case 'rise': sv = v / Math.max(0.2, 1 + b * 0.6 * u); break;
    case 'fisheye': { const r2 = Math.min(1, u * u + v * v), k = Math.max(0.2, 1 + b * (1 - r2)); su = u / k; sv = v / k; break; }
    case 'twist': { const r = Math.min(1, Math.hypot(u, v)), a = -b * Math.PI * 0.6 * (1 - r), c = Math.cos(a), s = Math.sin(a); su = u * c - v * s; sv = u * s + v * c; break; }
    default: break;
  }
  if (hd) su += hd * 0.5 * sv;                     // horizontal distortion: shear
  if (vd) sv = sv / Math.max(0.2, 1 + vd * 0.5 * u);   // vertical distortion: height changes along the width
  return [su, sv];
}
/** Warps the picture. The box of the visible pixels is the warp envelope; everything outside the box is left empty. */
export function warpText(img: Img, w: TextWarp): Img {
  const out: Img = { data: new Uint8ClampedArray(img.data.length), width: img.width, height: img.height };
  if (w.style === 'none' || (w.bend === 0 && w.h === 0 && w.v === 0)) { out.data.set(img.data); return out; }
  const box = contentBox(img); if (!box) return out;
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, W = img.width, H = img.height, d = img.data;
  const pad = Math.ceil(Math.max(bw, bh) * 0.6), X0 = Math.max(0, box.x0 - pad), X1 = Math.min(W, box.x1 + pad), Y0 = Math.max(0, box.y0 - pad), Y1 = Math.min(H, box.y1 + pad);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
    const u = (x + 0.5 - cx) / (bw / 2), v = (y + 0.5 - cy) / (bh / 2), [su, sv] = sourceOf(w, u, v);
    if (su < -1 || su > 1 || sv < -1 || sv > 1) continue;
    const fx = su * (bw / 2) + cx - 0.5, fy = sv * (bh / 2) + cy - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    let r = 0, g = 0, b2 = 0, a = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const xx = x0 + i, yy = y0 + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const wt = (i ? tx : 1 - tx) * (j ? ty : 1 - ty), k = (yy * W + xx) * 4, al = d[k + 3] * wt; r += d[k] * al; g += d[k + 1] * al; b2 += d[k + 2] * al; a += al;
    }
    const o = (y * W + x) * 4; if (a > 0) { out.data[o] = r / a; out.data[o + 1] = g / a; out.data[o + 2] = b2 / a; out.data[o + 3] = a; }
  }
  return out;
}
