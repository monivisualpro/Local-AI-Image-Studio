/** Perspective crop maths: map a four-corner quadrilateral of the picture onto a straight rectangle. Pure, unit tested. */
export interface P2 { x: number; y: number }

/** Orders four clicked points as top-left, top-right, bottom-right, bottom-left. */
export function orderQuad(pts: P2[]): [P2, P2, P2, P2] {
  const s = [...pts].sort((a, b) => a.y - b.y), top = s.slice(0, 2).sort((a, b) => a.x - b.x), bot = s.slice(2).sort((a, b) => a.x - b.x);
  return [top[0], top[1], bot[1], bot[0]];
}
/** Output size: average of the opposite side lengths, so a slanted page keeps its proportions. */
export function quadSize(q: [P2, P2, P2, P2]): { w: number; h: number } {
  const d = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y);
  return { w: Math.max(8, Math.round((d(q[0], q[1]) + d(q[3], q[2])) / 2)), h: Math.max(8, Math.round((d(q[0], q[3]) + d(q[1], q[2])) / 2)) };
}
/** 3x3 homography (row-major, h33 = 1) mapping the unit-rectangle corners (0,0),(w,0),(w,h),(0,h) to the quad. */
export function homography(w: number, h: number, q: [P2, P2, P2, P2]): number[] {
  const src = [[0, 0], [w, 0], [w, h], [0, h]], A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], { x: X, y: Y } = q[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X]); A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  }
  for (let c = 0; c < 8; c++) {                                  // Gaussian elimination with partial pivoting
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; if (Math.abs(A[c][c]) < 1e-12) throw new Error('The four corners are in a line. Pick the corners of a four-sided area.');
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return [...Array.from({ length: 8 }, (_, i) => A[i][8] / A[i][i]), 1];
}
export const applyH = (H: number[], x: number, y: number): P2 => { const d = H[6] * x + H[7] * y + H[8]; return { x: (H[0] * x + H[1] * y + H[2]) / d, y: (H[3] * x + H[4] * y + H[5]) / d }; };
/** Renders the quad of `src` into a w x h image (bilinear). */
export function warpQuad(src: { data: Uint8ClampedArray; width: number; height: number }, q: [P2, P2, P2, P2], w: number, h: number): Uint8ClampedArray {
  const H = homography(w, h, q), out = new Uint8ClampedArray(w * h * 4), { width: sw, height: sh, data } = src;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = applyH(H, x + 0.5, y + 0.5), fx = p.x - 0.5, fy = p.y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, o = (y * w + x) * 4;
    const at = (xx: number, yy: number, c: number) => data[(Math.min(sh - 1, Math.max(0, yy)) * sw + Math.min(sw - 1, Math.max(0, xx))) * 4 + c];
    for (let c = 0; c < 4; c++) out[o + c] = (at(x0, y0, c) * (1 - tx) + at(x0 + 1, y0, c) * tx) * (1 - ty) + (at(x0, y0 + 1, c) * (1 - tx) + at(x0 + 1, y0 + 1, c) * tx) * ty;
  }
  return out;
}
