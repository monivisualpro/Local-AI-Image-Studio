/** Pure pixel helpers for "Make seamless": a picture tiles without visible joins when the left edge continues into the right edge and the
 *  top into the bottom. The trick: roll the picture by half its size (the old joins become a cross in the middle), let the AI repaint only
 *  that cross, roll back. Nothing here talks to a model. */
export type Rgba = { data: Uint8ClampedArray; width: number; height: number };

/** Wrap-around shift: the pixel at (x, y) moves to ((x+dx) mod w, (y+dy) mod h). */
export function rollRgba(img: Rgba, dx: number, dy: number): Rgba {
  const { width: w, height: h } = img, out = new Uint8ClampedArray(img.data.length);
  const ox = ((dx % w) + w) % w, oy = ((dy % h) + h) % h;
  for (let y = 0; y < h; y++) { const ny = (y + oy) % h; for (let x = 0; x < w; x++) { const nx = (x + ox) % w, s = (y * w + x) * 4, d = (ny * w + nx) * 4; out[d] = img.data[s]; out[d + 1] = img.data[s + 1]; out[d + 2] = img.data[s + 2]; out[d + 3] = img.data[s + 3]; } }
  return { data: out, width: w, height: h };
}
/** White (255) cross through the centre, `band` = total width of each arm as a fraction of the picture side (0.05-0.8). After a half-size roll this covers the old joins. */
export function seamCrossMask(w: number, h: number, band = 0.3): Uint8Array {
  const f = Math.min(0.8, Math.max(0.05, band)), hw = Math.round((w * f) / 2), hh = Math.round((h * f) / 2), cx = w >> 1, cy = h >> 1, m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(x - cx) < hw || Math.abs(y - cy) < hh) m[y * w + x] = 255;
  return m;
}
/** Soft edge: box-blurs the mask (radius px, two passes of a separable box) so the repainted area fades into the untouched picture. */
export function featherMask(m: Uint8Array, w: number, h: number, radius: number): Float32Array {
  const r = Math.max(0, Math.round(radius)); let a = Float32Array.from(m, v => v / 255); if (!r) return a;
  const pass = (src: Float32Array, horiz: boolean) => { const o = new Float32Array(src.length), n = horiz ? w : h, lines = horiz ? h : w;
    for (let l = 0; l < lines; l++) { let sum = 0; const at = (i: number) => src[horiz ? l * w + Math.min(n - 1, Math.max(0, i)) : Math.min(n - 1, Math.max(0, i)) * w + l];
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { o[horiz ? l * w + i : i * w + l] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); } }
    return o; };
  for (let k = 0; k < 2; k++) a = pass(pass(a, true), false); return a;
}
/** Takes the repainted pixels where the mask is, keeps the original elsewhere, fading across the feathered edge. */
export function compositeMasked(orig: Rgba, gen: Rgba, mask: Uint8Array, featherPx: number): Rgba {
  if (orig.width !== gen.width || orig.height !== gen.height) throw new Error('The repainted picture has a different size.');
  const a = featherMask(mask, orig.width, orig.height, featherPx), out = new Uint8ClampedArray(orig.data.length);
  for (let i = 0; i < a.length; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(orig.data[i * 4 + c] * (1 - a[i]) + gen.data[i * 4 + c] * a[i]);
  for (let i = 0; i < a.length; i++) out[i * 4 + 3] = 255;
  return { data: out, width: orig.width, height: orig.height };
}
/** How visible the join is when the picture is repeated: mean absolute difference (0-255) between the last and first column and between the last and first row, compared with the typical neighbour-to-neighbour difference inside the picture. 1 = as smooth as inside the picture, larger = visible seam. */
export function seamScore(img: Rgba): number {
  const { data: d, width: w, height: h } = img; const g = (x: number, y: number) => { const i = (y * w + x) * 4; return (d[i] + d[i + 1] + d[i + 2]) / 3; };
  let edge = 0, inner = 0, ne = 0, ni = 0;
  for (let y = 0; y < h; y++) { edge += Math.abs(g(w - 1, y) - g(0, y)); ne++; }
  for (let x = 0; x < w; x++) { edge += Math.abs(g(x, h - 1) - g(x, 0)); ne++; }
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w - 1; x++) { inner += Math.abs(g(x + 1, y) - g(x, y)); ni++; }
  for (let x = 0; x < w; x += 2) for (let y = 0; y < h - 1; y++) { inner += Math.abs(g(x, y + 1) - g(x, y)); ni++; }
  return (edge / ne) / Math.max(1, inner / ni);
}
