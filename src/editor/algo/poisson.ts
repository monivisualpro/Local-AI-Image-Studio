/**
 * Gradient-domain ("Poisson") blending: the core of the Healing Brush and Spot Healing.
 *
 * TypeScript port of `crates/algo/src/poisson.rs` from the upstream project (see NOTICES.md) (https://github.com/storytold/photocraft),
 * Copyright (c) 2026 ArtCraft Team and the upstream project contributors, MIT OR Apache-2.0. See NOTICES.md.
 * Method: P. Pérez, M. Gangnet, A. Blake, "Poisson Image Editing", SIGGRAPH 2003. The membrane (harmonic)
 * interpolant of the boundary mismatch is solved by cascadic multigrid + SOR; the healed pixels keep the
 * source's texture and take the destination's colour and lighting.
 * Buffers: interleaved w×h×ch floats (any scale); masks are Uint8Array (non-zero = true).
 */

const TOL = 2e-5;
const FINE_ITERS = 30;
const FINE_OMEGA = 1.7;

/** Solves Δv = 0 on the `unknown` pixels from the known pixels of `v` (in place). */
export function solveMembrane(w: number, h: number, unknown: Uint8Array, v: Float32Array): void {
  if (unknown.length !== w * h || v.length !== w * h) throw new Error('solveMembrane: size mismatch');
  solveRec(w, h, unknown, v, 0);
}

function solveRec(w: number, h: number, unknown: Uint8Array, v: Float32Array, depth: number): void {
  let nUnknown = 0, knownN = 0, knownSum = 0;
  for (let i = 0; i < unknown.length; i++) { if (unknown[i]) nUnknown++; else { knownN++; knownSum += v[i]; } }
  if (nUnknown === 0 || knownN === 0) return;
  if (w >= 8 && h >= 8 && nUnknown > 64 && depth < 16) {
    const cw = Math.ceil(w / 2), ch = Math.ceil(h / 2);
    const cu = new Uint8Array(cw * ch).fill(1), cv = new Float32Array(cw * ch);
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      let s = 0, n = 0;
      for (let k = 0; k < 4; k++) {
        const x = cx * 2 + (k & 1), y = cy * 2 + (k >> 1);
        if (x < w && y < h && !unknown[y * w + x]) { s += v[y * w + x]; n++; }
      }
      if (n > 0) { cu[cy * cw + cx] = 0; cv[cy * cw + cx] = s / n; }
    }
    solveRec(cw, ch, cu, cv, depth + 1);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(ch - 1, Math.max(0, (y + 0.5) / 2 - 0.5)), y0 = Math.floor(fy), y1 = Math.min(y0 + 1, ch - 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        if (!unknown[y * w + x]) continue;
        const fx = Math.min(cw - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), x0 = Math.floor(fx), x1 = Math.min(x0 + 1, cw - 1), tx = fx - x0;
        const a = cv[y0 * cw + x0] + (cv[y0 * cw + x1] - cv[y0 * cw + x0]) * tx;
        const b = cv[y1 * cw + x0] + (cv[y1 * cw + x1] - cv[y1 * cw + x0]) * tx;
        v[y * w + x] = a + (b - a) * ty;
      }
    }
    sor(w, h, unknown, v, FINE_ITERS, FINE_OMEGA);
  } else {
    const mean = knownSum / knownN;
    for (let i = 0; i < unknown.length; i++) if (unknown[i]) v[i] = mean;
    sor(w, h, unknown, v, 2000, 1.85);
  }
}

function sor(w: number, h: number, unknown: Uint8Array, v: Float32Array, maxIter: number, omega: number): void {
  const idx: number[] = [], mask: number[] = [];
  for (let i = 0; i < w * h; i++) if (unknown[i]) {
    const x = i % w, y = (i / w) | 0;
    idx.push(i); mask.push((x > 0 ? 1 : 0) | (x + 1 < w ? 2 : 0) | (y > 0 ? 4 : 0) | (y + 1 < h ? 8 : 0));
  }
  for (let it = 0; it < maxIter; it++) {
    let maxD = 0;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k], m = mask[k];
      let s = 0, n = 0;
      if (m & 1) { s += v[i - 1]; n++; }
      if (m & 2) { s += v[i + 1]; n++; }
      if (m & 4) { s += v[i - w]; n++; }
      if (m & 8) { s += v[i + w]; n++; }
      if (n === 0) continue;
      const d = omega * (s / n - v[i]);
      v[i] += d;
      const ad = d < 0 ? -d : d; if (ad > maxD) maxD = ad;
    }
    if (maxD < TOL) break;
  }
}

/** Plain Gauss–Seidel from a zero start (reference solver for tests). */
export function solveMembraneReference(w: number, h: number, unknown: Uint8Array, v: Float32Array, tol: number, maxIter: number): void {
  for (let i = 0; i < v.length; i++) if (unknown[i]) v[i] = 0;
  for (let it = 0; it < maxIter; it++) {
    let maxD = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!unknown[i]) continue;
      let s = 0, n = 0;
      if (x > 0) { s += v[i - 1]; n++; } if (x + 1 < w) { s += v[i + 1]; n++; } if (y > 0) { s += v[i - w]; n++; } if (y + 1 < h) { s += v[i + w]; n++; }
      if (n) { const nv = s / n; maxD = Math.max(maxD, Math.abs(nv - v[i])); v[i] = nv; }
    }
    if (maxD < tol) break;
  }
}

/**
 * Seamless cloning (Pérez et al., guidance field ∇src): `dst` outside `mask`; inside, `src` plus the membrane that
 * removes the boundary mismatch. Leave a one-pixel unmasked margin for a fully Dirichlet problem.
 */
export function seamlessClone(w: number, h: number, ch: number, src: Float32Array, dst: Float32Array, mask: Uint8Array): Float32Array {
  const out = new Float32Array(w * h * ch);
  for (let c = 0; c < ch; c++) {
    const hv = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) hv[i] = mask[i] ? 0 : dst[i * ch + c] - src[i * ch + c];
    solveMembrane(w, h, mask, hv);
    for (let i = 0; i < w * h; i++) out[i * ch + c] = mask[i] ? src[i * ch + c] + hv[i] : dst[i * ch + c];
  }
  return out;
}

/** Harmonic interpolation of the known pixels into `hole` (no source texture). */
export function membraneFill(w: number, h: number, ch: number, img: Float32Array, hole: Uint8Array): Float32Array {
  const out = new Float32Array(w * h * ch);
  for (let c = 0; c < ch; c++) {
    const v = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) v[i] = hole[i] ? 0 : img[i * ch + c];
    solveMembrane(w, h, hole, v);
    for (let i = 0; i < w * h; i++) out[i * ch + c] = v[i];
  }
  return out;
}
