/** Crop and Straighten Photos: finds separate photos on a scanned page (a flat background with several pictures on it) and measures each one's position, size and tilt. Pure, Node-testable. */
export interface Img { data: Uint8ClampedArray; width: number; height: number }
export interface PhotoBox { cx: number; cy: number; w: number; h: number; angle: number; area: number }

/** Background colour = median of the border pixels (a scan lid is one colour). */
export function backgroundColor(img: Img): [number, number, number] {
  const { width: W, height: H, data } = img, r: number[] = [], g: number[] = [], b: number[] = [];
  const add = (x: number, y: number) => { const i = (y * W + x) * 4; r.push(data[i]); g.push(data[i + 1]); b.push(data[i + 2]); };
  for (let x = 0; x < W; x++) { add(x, 0); add(x, H - 1); } for (let y = 1; y < H - 1; y++) { add(0, y); add(W - 1, y); }
  const med = (a: number[]) => { a.sort((p, q) => p - q); return a[a.length >> 1] ?? 255; };
  return [med(r), med(g), med(b)];
}
/** Pixels that differ from the background by more than `tol` (max channel difference), after a small closing so photo texture does not leave holes. */
export function foreground(img: Img, tol = 24): Uint8Array {
  const { width: W, height: H, data } = img, [br, bg, bb] = backgroundColor(img), m = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) { const i = p * 4; m[p] = data[i + 3] > 8 && Math.max(Math.abs(data[i] - br), Math.abs(data[i + 1] - bg), Math.abs(data[i + 2] - bb)) > tol ? 1 : 0; }
  const dil = (s: Uint8Array, v: number) => { const o = new Uint8Array(s.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let hit = false; for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && s[yy * W + xx] === v) { hit = true; break; } } o[y * W + x] = hit ? v : (v ? 0 : 1); } return o; };
  return dil(dil(m, 1), 0);   // dilate then erode the foreground (closing); dil(.., 0) grows the background = erodes the foreground
}
export function detectPhotos(img: Img, opts: { tol?: number; minArea?: number } = {}): PhotoBox[] {
  const { width: W, height: H } = img, m = foreground(img, opts.tol ?? 24), seen = new Uint8Array(W * H), out: PhotoBox[] = [], minArea = opts.minArea ?? Math.max(64, W * H * 0.01);
  const stack: number[] = [];
  for (let s = 0; s < W * H; s++) {
    if (!m[s] || seen[s]) continue;
    const pts: number[] = []; stack.push(s); seen[s] = 1;
    while (stack.length) { const p = stack.pop()!; pts.push(p); const x = p % W, y = (p - x) / W; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const q = yy * W + xx; if (m[q] && !seen[q]) { seen[q] = 1; stack.push(q); } } }
    if (pts.length < minArea) continue;
    out.push(boxOf(pts, W));
  }
  return out.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
}
/** Minimum-area rectangle of a pixel set: tries angles in 0.5 degree steps between -45 and 45 and keeps the one with the smallest box. */
function boxOf(pts: number[], W: number): PhotoBox {
  let best: PhotoBox | null = null;
  const xs = pts.map(p => p % W), ys = pts.map(p => Math.floor(p / W));
  for (let a = -45; a < 45; a += 0.5) {
    const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < xs.length; i++) { const u = xs[i] * c + ys[i] * s, v = -xs[i] * s + ys[i] * c; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1; if (!best || w * h < best.w * best.h) { const mu = (x0 + x1) / 2, mv = (y0 + y1) / 2; best = { cx: mu * c - mv * s, cy: mu * s + mv * c, w, h, angle: a, area: pts.length }; }
  }
  return best!;
}
