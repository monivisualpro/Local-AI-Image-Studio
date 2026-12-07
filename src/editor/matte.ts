/** Edge clean-up for cut-outs: remove a black/white matte, defringe. RGBA bytes in place; alpha is never changed. */
export function removeMatte(d: Uint8ClampedArray, matte: [number, number, number]): void {
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]; if (a === 0 || a === 255) continue;
    const k = a / 255;
    for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] - matte[c] * (1 - k)) / k;
  }
}
/** Replaces the colour of semi-transparent edge pixels with the average of the solid pixels within `width` px. */
export function defringe(d: Uint8ClampedArray, w: number, h: number, width: number): void {
  const r = Math.max(1, Math.round(width)), src = new Uint8ClampedArray(d);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = src[i + 3]; if (a === 0 || a >= 250) continue;
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const j = (yy * w + xx) * 4; if (src[j + 3] >= 250) { sr += src[j]; sg += src[j + 1]; sb += src[j + 2]; n++; } } }
    if (n) { d[i] = sr / n; d[i + 1] = sg / n; d[i + 2] = sb / n; }
  }
}
