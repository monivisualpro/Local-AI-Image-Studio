/**
 * Filters added for menu completion (phase 2): blur gallery family, lens/shape/smart blur, sharpen variants,
 * mezzotint, fragment, tiles, extrude, trace contour, picture frame, fibers, lighting, tree, custom kernel, HSB/HSL, lens correction.
 * Same rules as filters2.ts: plain RGBA in and out, alpha kept unless a filter says otherwise, deterministic (seeded).
 * Blur Gallery filters here use position and size sliders; there are no on-canvas pins.
 */
import { cloneImg, gaussianBlur, type Img } from './filters.ts';

const clamp = (v: number, lo = 0, hi = 255) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t: number) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
type RGB = [number, number, number];

function bilinear(img: Img, x: number, y: number, c: number): number {
  const { width: w, height: h, data: d } = img;
  x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  return (d[(y0 * w + x0) * 4 + c] * (1 - fx) + d[(y0 * w + x1) * 4 + c] * fx) * (1 - fy) + (d[(y1 * w + x0) * 4 + c] * (1 - fx) + d[(y1 * w + x1) * 4 + c] * fx) * fy;
}

/* ------------------------------------------------------------ variable blur (blur gallery) */
/** Blurs each pixel by its own radius (px) from `rmap`, by mixing a small stack of blurred copies. */
export function variableBlur(img: Img, rmap: Float32Array, maxR: number): Img {
  const L = 6, stack: Img[] = [img];
  for (let k = 1; k < L; k++) stack.push(gaussianBlur(img, (maxR * k) / (L - 1)));
  const out = cloneImg(img), d = out.data;
  for (let p = 0; p < img.width * img.height; p++) {
    const t = clamp(rmap[p] / Math.max(1e-6, maxR), 0, 1) * (L - 1), k = Math.min(L - 2, Math.floor(t)), f = t - k, i = p * 4;
    for (let c = 0; c < 3; c++) d[i + c] = stack[k].data[i + c] * (1 - f) + stack[k + 1].data[i + c] * f;
  }
  return out;
}
const mapOf = (img: Img, f: (x: number, y: number) => number) => { const m = new Float32Array(img.width * img.height); for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) m[y * img.width + x] = f(x, y); return m; };

/** Field Blur: one focus point (px, py in % of the picture). Blur grows from `centre` at the point to `edge` at the farthest corner. */
export function fieldBlur(img: Img, px: number, py: number, centre: number, edge: number): Img {
  const cx = (px / 100) * img.width, cy = (py / 100) * img.height, far = Math.max(Math.hypot(cx, cy), Math.hypot(img.width - cx, cy), Math.hypot(cx, img.height - cy), Math.hypot(img.width - cx, img.height - cy)) || 1;
  const maxR = Math.max(centre, edge); if (maxR < 1) return cloneImg(img);
  return variableBlur(img, mapOf(img, (x, y) => centre + (edge - centre) * (Math.hypot(x - cx, y - cy) / far)), maxR);
}
/** Iris Blur: an elliptical area stays sharp; outside it blur rises to `blur` over `transition` % of the ellipse size. */
export function irisBlur(img: Img, px: number, py: number, size: number, ratio: number, rot: number, transition: number, blur: number): Img {
  if (blur < 1) return cloneImg(img);
  const cx = (px / 100) * img.width, cy = (py / 100) * img.height, rx = Math.max(1, (size / 100) * Math.min(img.width, img.height) / 2), ry = Math.max(1, rx * clamp(ratio, 10, 100) / 100), a = (rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), tr = Math.max(0.01, transition / 100);
  return variableBlur(img, mapOf(img, (x, y) => { const dx = x - cx, dy = y - cy, u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry; return blur * smooth((Math.hypot(u, v) - 1) / tr); }), blur);
}
/** Tilt-Shift: a band across the picture (centre at `pos` %, `angle` degrees, `band` % of the height) stays sharp. */
export function tiltShift(img: Img, pos: number, angle: number, band: number, transition: number, blur: number): Img {
  if (blur < 1) return cloneImg(img);
  const a = (angle * Math.PI) / 180, nx = -Math.sin(a), ny = Math.cos(a), cx = img.width / 2, cy = (pos / 100) * img.height, half = Math.max(0, (band / 100) * img.height / 2), tr = Math.max(1, (transition / 100) * img.height);
  return variableBlur(img, mapOf(img, (x, y) => blur * smooth((Math.abs((x - cx) * nx + (y - cy) * ny) - half) / tr)), blur);
}
/** Spin Blur: a circle (radius in % of the short side) stays sharp; outside it the picture is spun, more and more towards the edge. */
export function spinBlur(img: Img, px: number, py: number, radius: number, angle: number): Img {
  const { width: w, height: h } = img, cx = (px / 100) * w, cy = (py / 100) * h, r0 = Math.max(1, (radius / 100) * Math.min(w, h) / 2), out = cloneImg(img), far = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy)), N = 16;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), k = smooth((d - r0) / Math.max(1, far - r0)); if (k <= 0.001) continue;
    const span = ((angle * Math.PI) / 180) * k, i = (y * w + x) * 4; let sr = 0, sg = 0, sb = 0;
    for (let s = 0; s < N; s++) { const t = (s / (N - 1) - 0.5) * span, c = Math.cos(t), sn = Math.sin(t), sx = cx + dx * c - dy * sn, sy = cy + dx * sn + dy * c; sr += bilinear(img, sx, sy, 0); sg += bilinear(img, sx, sy, 1); sb += bilinear(img, sx, sy, 2); }
    out.data[i] = sr / N; out.data[i + 1] = sg / N; out.data[i + 2] = sb / N;
  }
  return out;
}
/** Path Blur along a straight path: motion blur at `angle` whose length grows from 0 at one side of the picture to `distance` at the other (taper 100) or stays even (taper 0). */
export function pathBlur(img: Img, angle: number, distance: number, taper: number): Img {
  const { width: w, height: h } = img, a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = -Math.sin(a), out = cloneImg(img), tp = clamp(taper, 0, 100) / 100;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const along = ((x - w / 2) * dx + (y - h / 2) * dy) / (((Math.abs(dx) * w + Math.abs(dy) * h) / 2) || 1) * 0.5 + 0.5, len = Math.max(0, distance * (1 - tp + tp * along)); if (len < 1.5) continue;
    const n = Math.max(2, Math.round(len)), i = (y * w + x) * 4; let sr = 0, sg = 0, sb = 0;
    for (let k = 0; k < n; k++) { const t = k - (n - 1) / 2; sr += bilinear(img, x + dx * t, y + dy * t, 0); sg += bilinear(img, x + dx * t, y + dy * t, 1); sb += bilinear(img, x + dx * t, y + dy * t, 2); }
    out.data[i] = sr / n; out.data[i + 1] = sg / n; out.data[i + 2] = sb / n;
  }
  return out;
}

/* ------------------------------------------------------------ shape / lens / smart blur */
const SHAPES = ['circle', 'square', 'diamond', 'star', 'triangle'] as const;
function shapeKernel(r: number, shape: number): { dx: number; dy: number }[] {
  const k: { dx: number; dy: number }[] = [], s = SHAPES[clamp(Math.round(shape), 0, 4)];
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    let inside = false;
    if (s === 'circle') inside = x * x + y * y <= r * r + 0.5;
    else if (s === 'square') inside = true;
    else if (s === 'diamond') inside = Math.abs(x) + Math.abs(y) <= r;
    else if (s === 'star') inside = Math.abs(x) * Math.abs(y) <= r * 0.6 && Math.abs(x) <= r && Math.abs(y) <= r;     // four-point star
    else inside = y >= -r / 2 && Math.abs(x) <= (r * (y + r / 2)) / (1.5 * r) + 0.01;                                // triangle, apex up
    if (inside) k.push({ dx: x, dy: y });
  }
  return k.length ? k : [{ dx: 0, dy: 0 }];
}
function convolveShape(img: Img, k: { dx: number; dy: number }[], weight?: (r: number, g: number, b: number) => number): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sr = 0, sg = 0, sb = 0, sw = 0;
    for (const { dx, dy } of k) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = (yy * w + xx) * 4, wt = weight ? weight(d[j], d[j + 1], d[j + 2]) : 1; sr += d[j] * wt; sg += d[j + 1] * wt; sb += d[j + 2] * wt; sw += wt; }
    const i = (y * w + x) * 4; if (sw > 0) { out.data[i] = sr / sw; out.data[i + 1] = sg / sw; out.data[i + 2] = sb / sw; }
  }
  return out;
}
/** Shape Blur: every pixel becomes the average of its neighbours inside a shape (0 circle, 1 square, 2 diamond, 3 star, 4 triangle). */
export const shapeBlur = (img: Img, radius: number, shape: number): Img => convolveShape(img, shapeKernel(Math.max(1, Math.round(radius)), shape), undefined);
/** Lens Blur: disc blur where bright spots count more (`highlights` 0..100), like out-of-focus lights. No depth map is used: the whole layer gets the same blur. */
export function lensBlur(img: Img, radius: number, highlights: number, threshold: number): Img {
  const boost = 1 + (highlights / 100) * 12, th = clamp(threshold, 0, 255);
  return convolveShape(img, shapeKernel(Math.max(1, Math.round(radius)), 0), (r, g, b) => (lum(r, g, b) >= th ? boost : 1));
}
/** Smart Blur: blur that stops at edges. mode 0 normal, 1 edge only (white lines on black where the picture changes by more than `threshold`). */
export function smartBlur(img: Img, radius: number, threshold: number, mode: number): Img {
  const r = Math.max(1, Math.round(radius)), { width: w, height: h, data: d } = img, out = cloneImg(img), t2 = 2 * Math.max(1, threshold) ** 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let sr = 0, sg = 0, sb = 0, sw = 0, cnt = 0;
    for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const j = (yy * w + xx) * 4, dd = (d[j] - d[i]) ** 2 + (d[j + 1] - d[i + 1]) ** 2 + (d[j + 2] - d[i + 2]) ** 2, wt = Math.exp(-dd / t2); sr += d[j] * wt; sg += d[j + 1] * wt; sb += d[j + 2] * wt; sw += wt; cnt++; } }
    if (mode === 1) { const e = 1 - sw / cnt, v = 255 * smooth(e * 2.5); out.data[i] = out.data[i + 1] = out.data[i + 2] = v; }     // share of neighbours rejected as too different
    else { out.data[i] = sr / sw; out.data[i + 1] = sg / sw; out.data[i + 2] = sb / sw; }
  }
  return out;
}

/* ------------------------------------------------------------ sharpen */
/** Sharpen Edges: unsharp mask applied only where the picture has edges, so flat areas and noise stay quiet. */
export function sharpenEdges(img: Img, amount = 1): Img {
  const { width: w, height: h, data: d } = img, bl = gaussianBlur(img, 1.5), out = cloneImg(img);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4, g = (xx: number, yy: number) => { const j = (yy * w + xx) * 4; return lum(d[j], d[j + 1], d[j + 2]); };
    const gx = g(x + 1, y) - g(x - 1, y), gy = g(x, y + 1) - g(x, y - 1), m = smooth(Math.hypot(gx, gy) / 60);
    for (let c = 0; c < 3; c++) out.data[i + c] = clamp(d[i + c] + amount * m * (d[i + c] - bl.data[i + c]) * 1.5);
  }
  return out;
}
/** Smart Sharpen: amount % and radius like an unsharp mask, with noise reduction (ignore tiny detail) and fades for shadows and highlights. */
export function smartSharpen(img: Img, amount: number, radius: number, noise: number, shadowFade: number, highlightFade: number): Img {
  const bl = gaussianBlur(img, radius), out = cloneImg(img), a = amount / 100, nz = (noise / 100) * 20;
  for (let i = 0; i < img.data.length; i += 4) {
    const L = lum(img.data[i], img.data[i + 1], img.data[i + 2]), sh = 1 - (shadowFade / 100) * (1 - smooth(L / 96)), hi = 1 - (highlightFade / 100) * smooth((L - 160) / 95);
    for (let c = 0; c < 3; c++) { const dt = img.data[i + c] - bl.data[i + c], keep = nz > 0 ? smooth((Math.abs(dt) - nz * 0.25) / Math.max(1, nz)) : 1; out.data[i + c] = clamp(img.data[i + c] + a * dt * keep * sh * hi); }
  }
  return out;
}

/* ------------------------------------------------------------ pixelate / stylize */
/** Fragment: four copies of the picture, shifted `offset` px in four diagonal directions, averaged. */
export function fragment(img: Img, offset = 4): Img {
  const { width: w, height: h } = img, out = cloneImg(img), o = Math.max(1, Math.round(offset)), sh: [number, number][] = [[-o, -o], [o, -o], [-o, o], [o, o]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) { let s = 0; for (const [dx, dy] of sh) s += img.data[(clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)) * 4 + c]; out.data[i + c] = s / 4; } }
  return out;
}
/** Mezzotint: random black and white dots (type 0 fine, 1 medium, 2 coarse) or per-colour grain (3). Brighter areas get fewer black dots. */
export function mezzotint(img: Img, type: number, seed = 11): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img), cell = type === 0 ? 1 : type === 1 ? 2 : type === 2 ? 4 : 1, r = rng(seed), cw = Math.ceil(w / cell), thr = new Float32Array(cw * Math.ceil(h / cell) * 3);
  for (let i = 0; i < thr.length; i++) thr[i] = r() * 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, t = ((Math.floor(y / cell) * cw) + Math.floor(x / cell)) * 3;
    if (type === 3) { for (let c = 0; c < 3; c++) out.data[i + c] = d[i + c] > thr[t + c] ? 255 : 0; }
    else { const v = lum(d[i], d[i + 1], d[i + 2]) > thr[t] ? 255 : 0; out.data[i] = out.data[i + 1] = out.data[i + 2] = v; }
  }
  return out;
}
/** Tiles: the picture is cut into `n × n` tiles, each pushed a random distance (up to `maxShift` % of a tile). mode 0 fill with background, 1 foreground, 2 inverted picture, 3 original picture. */
export function tiles(img: Img, n: number, maxShift: number, mode: number, fg: RGB, bg: RGB, seed = 4): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img), N = Math.max(2, Math.round(n)), tw = w / N, th = h / N, r = rng(seed);
  for (let i = 0; i < d.length; i += 4) { if (mode === 0) { out.data[i] = bg[0]; out.data[i + 1] = bg[1]; out.data[i + 2] = bg[2]; out.data[i + 3] = 255; } else if (mode === 1) { out.data[i] = fg[0]; out.data[i + 1] = fg[1]; out.data[i + 2] = fg[2]; out.data[i + 3] = 255; } else if (mode === 2) { out.data[i] = 255 - d[i]; out.data[i + 1] = 255 - d[i + 1]; out.data[i + 2] = 255 - d[i + 2]; } }
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    const ox = Math.round((r() * 2 - 1) * (maxShift / 100) * tw), oy = Math.round((r() * 2 - 1) * (maxShift / 100) * th), x0 = Math.round(tx * tw), x1 = Math.round((tx + 1) * tw), y0 = Math.round(ty * th), y1 = Math.round((ty + 1) * th);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const X = x + ox, Y = y + oy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const s = (y * w + x) * 4, t = (Y * w + X) * 4; out.data[t] = d[s]; out.data[t + 1] = d[s + 1]; out.data[t + 2] = d[s + 2]; out.data[t + 3] = d[s + 3]; }
  }
  return out;
}
/** Extrude: the picture becomes `size` px blocks (type 0) or pyramids (type 1) of the cell's average colour, lit from the top left; `depth` 0..100 sets how strong the shading is. */
export function extrude(img: Img, size: number, depth: number, type: number): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img), s = Math.max(2, Math.round(size)), k = depth / 100;
  for (let by = 0; by < h; by += s) for (let bx = 0; bx < w; bx += s) {
    const x1 = Math.min(w, bx + s), y1 = Math.min(h, by + s); let r = 0, g = 0, b = 0, n = 0;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    r /= n; g /= n; b /= n;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) {
      const u = (x - bx) / s, v = (y - by) / s; let shade = 0;                                           // -1 dark .. +1 light
      if (type === 1) { const l = u < v, t2 = u + v < 1; shade = l && t2 ? 0.7 : !l && t2 ? 0.9 : l ? -0.6 : -0.9; }   // four facets: left, top, bottom, right
      else shade = u < 0.12 || v < 0.12 ? 0.8 : u > 0.88 || v > 0.88 ? -0.8 : 0;
      const m = 1 + shade * k * 0.6, i = (y * w + x) * 4; out.data[i] = clamp(r * m); out.data[i + 1] = clamp(g * m); out.data[i + 2] = clamp(b * m);
    }
  }
  return out;
}
/** Trace Contour: thin lines where each colour channel crosses `level`; lines are drawn dark on white, one channel at a time (so a line shows in that channel's complement). */
export function traceContour(img: Img, level: number, upper = false): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img);
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = out.data[i + 1] = out.data[i + 2] = 255; }
  const hit = (a: number, b: number) => (upper ? a >= level !== b >= level && a >= level : a < level !== b < level && a < level) ;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) { const v = d[i + c]; if ((x + 1 < w && hit(v, d[i + 4 + c])) || (y + 1 < h && hit(v, d[i + w * 4 + c]))) out.data[i + c] = 0; } }
  return out;
}

/* ------------------------------------------------------------ render */
/** Picture Frame: a border `width` px thick drawn over the edges. style 0 flat, 1 bevel, 2 double line, 3 inset. Uses the foreground colour (and the background for the double line). */
export function pictureFrame(img: Img, width: number, style: number, fg: RGB, bg: RGB): Img {
  const { width: w, height: h } = img, out = cloneImg(img), fw = Math.max(2, Math.min(Math.round(width), Math.floor(Math.min(w, h) / 2) - 1)), lit = (c: RGB, m: number): RGB => [clamp(c[0] * m), clamp(c[1] * m), clamp(c[2] * m)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (e >= fw) continue;
    let c: RGB = fg;
    if (style === 1 || style === 3) { const top = y < x ? y < w - 1 - x ? 'T' : 'R' : x < h - 1 - y ? 'L' : 'B', up = (top === 'T' || top === 'L') === (style === 1); const near = e < fw * 0.35 || e >= fw * 0.65; c = near ? lit(fg, up ? 1.35 : 0.6) : fg; c = e >= fw * 0.65 && style === 1 ? lit(fg, up ? 1.15 : 0.75) : c; }
    else if (style === 2) c = e < fw / 3 || e >= (2 * fw) / 3 ? fg : bg;
    const i = (y * w + x) * 4; out.data[i] = c[0]; out.data[i + 1] = c[1]; out.data[i + 2] = c[2]; out.data[i + 3] = 255;
  }
  return out;
}
/** Fibers: replaces the layer with a fibre texture (strands run top to bottom) between the foreground and background colours. */
export function fibers(img: Img, variance: number, strength: number, fg: RGB, bg: RGB, seed = 9): Img {
  const { width: w, height: h } = img, out = cloneImg(img), r = rng(seed), f = new Float32Array(w * h), len = Math.max(2, Math.round(2 + strength * 1.2));
  for (let x = 0; x < w; x++) { const cs = 0.5 + r() * 0.5; let v = r(); for (let y = 0; y < h; y++) { v = v * 0.6 + r() * 0.4 * (variance / 16 + 0.2); f[y * w + x] = v * cs + r() * 0.15; } }
  const tmp = new Float32Array(w * h);
  for (let x = 0; x < w; x++) { let s = 0; const win: number[] = []; for (let y = 0; y < h; y++) { win.push(f[y * w + x]); s += f[y * w + x]; if (win.length > len) s -= win.shift()!; tmp[y * w + x] = s / win.length; } }
  let lo = 1e9, hi = -1e9; for (const v of tmp) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || 1;
  for (let p = 0; p < w * h; p++) { const t = clamp(((tmp[p] - lo) / span - 0.5) * (1 + variance / 20) + 0.5, 0, 1), i = p * 4; out.data[i] = fg[0] * (1 - t) + bg[0] * t; out.data[i + 1] = fg[1] * (1 - t) + bg[1] * t; out.data[i + 2] = fg[2] * (1 - t) + bg[2] * t; out.data[i + 3] = 255; }
  return out;
}
/** Lighting Effects: one light (type 0 omni, 1 spot aimed at the picture's middle) at (lx, ly) %, lighting a surface made from the picture's own brightness (`bump` 0..100). */
export function lighting(img: Img, type: number, lx: number, ly: number, radius: number, intensity: number, ambient: number, bump: number): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img), Lx = (lx / 100) * w, Ly = (ly / 100) * h, R = Math.max(1, (radius / 100) * Math.hypot(w, h)), Lz = R * 0.5, k = bump / 100 * 0.08, am = ambient / 100, it = intensity / 100;
  const g = (x: number, y: number) => { const j = (clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)) * 4; return lum(d[j], d[j + 1], d[j + 2]); };
  const ax = w / 2 - Lx, ay = h / 2 - Ly, al = Math.hypot(ax, ay, Lz) || 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let nx = -(g(x + 1, y) - g(x - 1, y)) * k, ny = -(g(x, y + 1) - g(x, y - 1)) * k, nz = 1; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    const dx = Lx - x, dy = Ly - y, dz = Lz, dl = Math.hypot(dx, dy, dz), diff = Math.max(0, (nx * dx + ny * dy + nz * dz) / dl), att = 1 - smooth(Math.hypot(dx, dy) / R);
    let cone = 1; if (type === 1) { const cs = (-dx * ax - dy * ay + Lz * -(-Lz)) / (dl * al); cone = smooth((cs - 0.8) / 0.15); }
    const m = clamp(am + it * diff * att * cone, 0, 3), i = (y * w + x) * 4; out.data[i] = clamp(d[i] * m); out.data[i + 1] = clamp(d[i + 1] * m); out.data[i + 2] = clamp(d[i + 2] * m);
  }
  return out;
}
/** Tree: draws a seeded, branching tree from the bottom middle in the foreground colour, with leaves in the background colour, over the picture. */
export function tree(img: Img, seed: number, depth: number, spread: number, trunk: number, fg: RGB, bg: RGB): Img {
  const { width: w, height: h } = img, out = cloneImg(img), r = rng(seed);
  const disc = (cx: number, cy: number, rad: number, c: RGB) => { const r2 = Math.max(0.5, rad); for (let y = Math.floor(cy - r2); y <= Math.ceil(cy + r2); y++) for (let x = Math.floor(cx - r2); x <= Math.ceil(cx + r2); x++) { if (x < 0 || y < 0 || x >= w || y >= h || (x - cx) ** 2 + (y - cy) ** 2 > r2 * r2) continue; const i = (y * w + x) * 4; out.data[i] = c[0]; out.data[i + 1] = c[1]; out.data[i + 2] = c[2]; out.data[i + 3] = 255; } };
  const seg = (x0: number, y0: number, x1: number, y1: number, t0: number, t1: number) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0))); for (let s = 0; s <= n; s++) { const u = s / n; disc(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, (t0 + (t1 - t0) * u) / 2, fg); } };
  const grow = (x: number, y: number, ang: number, len: number, th: number, lvl: number) => {
    const x1 = x + Math.sin(ang) * len, y1 = y - Math.cos(ang) * len, th1 = th * 0.7; seg(x, y, x1, y1, th, th1);
    if (lvl <= 0) { const n = 3 + Math.floor(r() * 3); for (let i = 0; i < n; i++) disc(x1 + (r() - 0.5) * len * 0.8, y1 + (r() - 0.5) * len * 0.8, Math.max(1.5, len * 0.22), bg); return; }
    const sp = (spread * Math.PI) / 180, n = 2 + (r() < 0.3 ? 1 : 0);
    for (let i = 0; i < n; i++) grow(x1, y1, ang + (i / (n - 1) - 0.5) * 2 * sp + (r() - 0.5) * 0.25, len * (0.68 + r() * 0.12), Math.max(1, th1), lvl - 1);
  };
  const L = Math.min(w, h) * 0.22; grow(w / 2, h - 1, 0, L * 1.1, Math.max(2, trunk), Math.max(2, Math.min(9, Math.round(depth))));
  return out;
}

/* ------------------------------------------------------------ other */
/** Custom: a 5×5 kernel (row by row), divided by `scale`, plus `offset`, applied to each colour channel. */
export function customKernel(img: Img, kernel: number[], scale: number, offset: number): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img), sc = scale || 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) { let s = 0; for (let ky = -2; ky <= 2; ky++) for (let kx = -2; kx <= 2; kx++) s += kernel[(ky + 2) * 5 + kx + 2] * d[(clamp(y + ky, 0, h - 1) * w + clamp(x + kx, 0, w - 1)) * 4 + c]; out.data[i + c] = clamp(s / sc + offset); } }
  return out;
}
/** HSB/HSL: re-reads the colour channels as hue, saturation and brightness (mode 0) or lightness (1); modes 2 and 3 do the opposite. Each channel is stored in 8 bits, so a round trip can be off by a few levels (up to about 4). */
export function hsbHsl(img: Img, mode: number): Img {
  const out = cloneImg(img), d = out.data, hsl = mode === 1 || mode === 3, back = mode >= 2;
  for (let i = 0; i < d.length; i += 4) {
    if (!back) {
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), df = mx - mn; let hh = 0;
      if (df) hh = mx === r ? ((g - b) / df + 6) % 6 : mx === g ? (b - r) / df + 2 : (r - g) / df + 4; hh /= 6;
      const l = (mx + mn) / 2, s = hsl ? (df ? df / (1 - Math.abs(2 * l - 1)) : 0) : (mx ? df / mx : 0);
      d[i] = Math.round(hh * 255); d[i + 1] = Math.round(clamp(s, 0, 1) * 255); d[i + 2] = Math.round((hsl ? l : mx) * 255);
    } else {
      const hh = (d[i] / 255) * 6, s = d[i + 1] / 255, v = d[i + 2] / 255; let r: number, g: number, b: number;
      if (hsl) { const c = (1 - Math.abs(2 * v - 1)) * s, x = c * (1 - Math.abs((hh % 2) - 1)), m = v - c / 2, k = Math.floor(hh) % 6; [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k].map(q => q + m); }
      else { const c = v * s, x = c * (1 - Math.abs((hh % 2) - 1)), m = v - c, k = Math.floor(hh) % 6; [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k].map(q => q + m); }
      d[i] = Math.round(r * 255); d[i + 1] = Math.round(g * 255); d[i + 2] = Math.round(b * 255);
    }
  }
  return out;
}
export interface LensOpts { distortion: number; vignette: number; caRed: number; caBlue: number; vertical: number; horizontal: number; angle: number; scale: number }
/** Lens Correction (manual, no camera database): barrel/pincushion distortion, vignette, red/blue fringe, perspective, straighten angle and scale. All zero (scale 100) leaves the picture untouched. Edges are stretched, not filled. */
export function lensCorrection(img: Img, o: LensOpts): Img {
  const { width: w, height: h, data: d } = img, out = cloneImg(img), cx = (w - 1) / 2, cy = (h - 1) / 2, rn = Math.hypot(cx, cy) || 1, a = (-o.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), k = o.distortion / 100 * 0.5, sc = 100 / Math.max(10, o.scale), v = o.vignette / 100;
  if (!o.distortion && !o.vignette && !o.caRed && !o.caBlue && !o.vertical && !o.horizontal && !o.angle && o.scale === 100) return out;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let u = (x - cx) / rn, t = (y - cy) / rn;
    u *= sc; t *= sc;
    const pv = 1 + (o.vertical / 100) * (t * 0.8), ph = 1 + (o.horizontal / 100) * (u * 0.8); u = u / Math.max(0.2, pv); t = t / Math.max(0.2, ph);
    const ru = u * ca - t * sa, rt = u * sa + t * ca, r2 = ru * ru + rt * rt, f = 1 + k * r2, i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) { const ch = c === 0 ? 1 + o.caRed / 1000 : c === 2 ? 1 + o.caBlue / 1000 : 1; out.data[i + c] = bilinear(img, cx + ru * f * ch * rn, cy + rt * f * ch * rn, c); }
    out.data[i + 3] = bilinear(img, cx + ru * f * rn, cy + rt * f * rn, 3);
    if (v) { const m = 1 + v * 1.2 * (Math.hypot(x - cx, y - cy) / rn) ** 2; for (let c = 0; c < 3; c++) out.data[i + c] = clamp(out.data[i + c] * m); }
  }
  void d; return out;
}

/** Displace: each pixel is moved by the colour of a displacement map. Red moves it sideways, green up/down; 128 means no move, 0 and 255 move it by -scale and +scale. The map is stretched to the picture or repeated (tile). Edges are stretched. */
export function displace(img: Img, map: Img, hScale: number, vScale: number, tile: boolean): Img {
  const { width: w, height: h } = img, out = cloneImg(img);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let mx: number, my: number;
    if (tile) { mx = ((x % map.width) + map.width) % map.width; my = ((y % map.height) + map.height) % map.height; } else { mx = Math.min(map.width - 1, Math.floor((x / w) * map.width)); my = Math.min(map.height - 1, Math.floor((y / h) * map.height)); }
    const m = (my * map.width + mx) * 4, i = (y * w + x) * 4, sx = x + ((map.data[m] - 128) / 128) * hScale, sy = y + ((map.data[m + 1] - 128) / 128) * vScale;
    for (let c = 0; c < 4; c++) out.data[i + c] = bilinear(img, sx, sy, c);
  }
  return out;
}
