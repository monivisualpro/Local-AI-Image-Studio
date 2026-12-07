/** Curves for text on a path. Points are fractions of the document width / height, like the other text-layer coordinates. */
export type PathKind = 'arc' | 'circle' | 'wave' | 'pen';
export interface PathBox { x: number; y: number; w: number; size: number }   // layer fractions
const N = 96;

/** Circular arc over the layer's width; bend -100..100 (positive arches upward, negative sags). */
export function arcPoints(b: PathBox, bend: number, W: number, H: number): number[] {
  const x0 = b.x * W, c = b.w * W, y0 = (b.y + b.size) * H, sg = Math.max(-100, Math.min(100, bend)) / 100 * c * 0.5, s = Math.abs(sg);
  const out: number[] = [];
  if (s < 1) { out.push(x0 / W, y0 / H, (x0 + c) / W, y0 / H); return out; }
  const R = (c * c / 4 + s * s) / (2 * s), cx = x0 + c / 2, cy = y0 - s + R;      // arch upward; mirrored below for a sag
  let tA = Math.atan2(y0 - cy, -c / 2); const tB = Math.atan2(y0 - cy, c / 2);
  if (tA > -Math.PI / 2) tA -= 2 * Math.PI;
  for (let i = 0; i <= N; i++) {
    const th = tA + (tB - tA) * (i / N), y = cy + R * Math.sin(th);
    out.push((cx + R * Math.cos(th)) / W, (sg >= 0 ? y : 2 * y0 - y) / H);
  }
  return out;
}
/** A full circle starting at 6 o'clock and running clockwise (so centred text lands on top); the layer width is the diameter and its top sits on the layer's baseline. */
export function circlePoints(b: PathBox, W: number, H: number): number[] {
  const r = (b.w * W) / 2, cx = (b.x + b.w / 2) * W, cy = b.y * H + b.size * H * 0.5 + r;
  const out: number[] = [];
  for (let i = 0; i <= N * 2; i++) { const th = Math.PI / 2 + (i / (N * 2)) * Math.PI * 2; out.push((cx + r * Math.cos(th)) / W, (cy + r * Math.sin(th)) / H); }
  return out;
}
/** A sine wave across the layer width; amp -100..100 scales the height (up to 1.5 × the font size), 1.5 periods. */
export function wavePoints(b: PathBox, amp: number, W: number, H: number, periods = 1.5): number[] {
  const x0 = b.x * W, w = b.w * W, y0 = (b.y + b.size * 1.4) * H, a = (Math.max(-100, Math.min(100, amp)) / 100) * b.size * H * 1.5, out: number[] = [];
  for (let i = 0; i <= N; i++) { const u = i / N; out.push((x0 + w * u) / W, (y0 - a * Math.sin(u * periods * Math.PI * 2)) / H); }
  return out;
}

export interface Placed { x: number; y: number; a: number }
/** Samples a polyline (flat x,y pairs, in pixels) by arc length. */
export function makeSampler(pts: number[]) {
  const n = Math.floor(pts.length / 2), cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]));
  const total = cum[n - 1] || 0;
  const at = (s: number): Placed => {
    const d = Math.max(0, Math.min(total, s)); let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const seg = Math.max(1e-9, cum[hi] - cum[lo]), t = (d - cum[lo]) / seg;
    const dx = pts[hi * 2] - pts[lo * 2], dy = pts[hi * 2 + 1] - pts[lo * 2 + 1];
    return { x: pts[lo * 2] + dx * t, y: pts[lo * 2 + 1] + dy * t, a: Math.atan2(dy, dx) };
  };
  return { total, at };
}
