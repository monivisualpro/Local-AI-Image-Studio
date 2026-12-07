/**
 * Clone Source model for Clone Stamp and Healing Brush, ported from the upstream project (see NOTICES.md) (https://github.com/storytold/photocraft,
 * Copyright ArtCraft Team and the upstream project contributors, MIT OR Apache-2.0; see NOTICES.md): five source slots, each with a
 * sample point, a paired anchor, W/H scale, rotation (counter-clockwise on screen) and flips. A destination point d reads the
 * source at `source + m · (d − anchor)`; translation-only mappings read whole pixels, everything else is a bilinear
 * resample that interpolates alpha-premultiplied.
 */
export interface Pt { x: number; y: number }
export interface CloneSlot { source: Pt | null; anchor: Pt | null; scale: [number, number]; rotation: number; flipH: boolean; flipV: boolean; linked: boolean }
export interface Mapping { source: Pt; anchor: Pt; m: [number, number, number, number] }
export interface ImgLike { data: Uint8ClampedArray; width: number; height: number }
export type Rgba = [number, number, number, number];

export const CLONE_SLOTS = 5;
export const newSlot = (): CloneSlot => ({ source: null, anchor: null, scale: [100, 100], rotation: 0, flipH: false, flipV: false, linked: false });
export const isIdentity = (s: CloneSlot) => Math.abs(s.scale[0] - 100) < 1e-9 && Math.abs(s.scale[1] - 100) < 1e-9 && Math.abs(((s.rotation % 360) + 360) % 360) < 1e-9 && !s.flipH && !s.flipV;

/** Matrix taking destination offsets to source offsets for a slot's W/H, rotation and flips. */
export function transformMatrix(scale: [number, number], rotationDeg: number, flipH: boolean, flipV: boolean): [number, number, number, number] {
  const sx = Math.max(scale[0] / 100, 1e-3) * (flipH ? -1 : 1), sy = Math.max(scale[1] / 100, 1e-3) * (flipV ? -1 : 1);
  const a = (-rotationDeg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  const f = [c * sx, -s * sy, s * sx, c * sy], det = f[0] * f[3] - f[1] * f[2];
  return [f[3] / det, -f[1] / det, -f[2] / det, f[0] / det];
}

/**
 * The mapping for a stroke starting at `first`. Aligned strokes keep the slot's anchor (the pairing made by its first stroke); non-aligned
 * strokes pair the source with each stroke's own first point. `anchor` is what the slot should remember (null when not aligned).
 */
export function resolveMapping(slot: CloneSlot, aligned: boolean, first: Pt): { map: Mapping; anchor: Pt | null } | null {
  if (!slot.source) return null;
  const anchor = aligned && slot.anchor ? slot.anchor : first;
  return { map: { source: slot.source, anchor, m: transformMatrix(slot.scale, slot.rotation, slot.flipH, slot.flipV) }, anchor: aligned ? anchor : null };
}

export const isTranslation = (m: Mapping) => Math.abs(m.m[0] - 1) < 1e-12 && Math.abs(m.m[1]) < 1e-12 && Math.abs(m.m[2]) < 1e-12 && Math.abs(m.m[3] - 1) < 1e-12;
export const mapPoint = (m: Mapping, x: number, y: number): Pt => { const dx = x - m.anchor.x, dy = y - m.anchor.y; return { x: m.source.x + m.m[0] * dx + m.m[1] * dy, y: m.source.y + m.m[2] * dx + m.m[3] * dy }; };
/** Integer translation of an identity transform: destination − source. */
export const offsetOf = (m: Mapping): Pt => ({ x: Math.round(m.anchor.x - m.source.x), y: Math.round(m.anchor.y - m.source.y) });

/** Bilinear read at continuous position (x, y) (pixel centres at +0.5), alpha-premultiplied; outside the picture is transparent. */
/** `wrap`: the picture repeats in both directions (Wrap / Pattern Preview), so reads past an edge come from the opposite one. */
export function sampleBilinear(img: ImgLike, x: number, y: number, out: Rgba = [0, 0, 0, 0], wrap = false): Rgba {
  const fx = x - 0.5, fy = y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const acc = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    let xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (wrap && img.width > 0 && img.height > 0) { xx = ((xx % img.width) + img.width) % img.width; yy = ((yy % img.height) + img.height) % img.height; }
    if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue;
    const w = ((k & 1) ? tx : 1 - tx) * ((k >> 1) ? ty : 1 - ty), i = (yy * img.width + xx) * 4, a = img.data[i + 3] / 255;
    acc[0] += img.data[i] * a * w; acc[1] += img.data[i + 1] * a * w; acc[2] += img.data[i + 2] * a * w; acc[3] += a * w;
  }
  if (acc[3] > 1e-6) { out[0] = acc[0] / acc[3]; out[1] = acc[1] / acc[3]; out[2] = acc[2] / acc[3]; } else { out[0] = out[1] = out[2] = 0; }
  out[3] = acc[3] * 255; return out;
}

/** Overlay blend of the source over what is under the brush (the upstream project's Clone Source overlay): normal | darken | lighten | difference. */
export function overlayBlend(mode: string, src: Rgba, dst: Rgba): Rgba {
  const f = mode === 'darken' ? Math.min : mode === 'lighten' ? Math.max : mode === 'difference' ? (s: number, d: number) => Math.abs(s - d) : null;
  if (!f) return src;
  const a = Math.min(1, Math.max(0, dst[3] / 255));
  return [src[0] + (f(src[0], dst[0]) - src[0]) * a, src[1] + (f(src[1], dst[1]) - src[1]) * a, src[2] + (f(src[2], dst[2]) - src[2]) * a, src[3]];
}

/** Applies a patch to a slot, keeping the W/H ratio when linked (setting one of width/height scales the other by the same factor). */
export function patchSlot(slot: CloneSlot, p: Partial<{ width: number; height: number; rotation: number; flipH: boolean; flipV: boolean; linked: boolean; offsetX: number; offsetY: number }>): CloneSlot {
  const s: CloneSlot = { ...slot, scale: [...slot.scale] as [number, number] };
  if (p.linked !== undefined) s.linked = p.linked;
  const clampPct = (v: number) => Math.min(1000, Math.max(1, v));
  if (p.width !== undefined) { const w = clampPct(p.width); if (s.linked && s.scale[0] > 0) s.scale[1] = clampPct(s.scale[1] * (w / s.scale[0])); s.scale[0] = w; }
  else if (p.height !== undefined) { const h = clampPct(p.height); if (s.linked && s.scale[1] > 0) s.scale[0] = clampPct(s.scale[0] * (h / s.scale[1])); s.scale[1] = h; }
  if (p.height !== undefined && p.width !== undefined) s.scale[1] = clampPct(p.height);
  if (p.rotation !== undefined) s.rotation = ((p.rotation % 360) + 360) % 360 > 180 ? (((p.rotation % 360) + 360) % 360) - 360 : ((p.rotation % 360) + 360) % 360;
  if (p.flipH !== undefined) s.flipH = p.flipH;
  if (p.flipV !== undefined) s.flipV = p.flipV;
  // Offset X/Y: keep the pairing's anchor and move the source (sample point = anchor + offset)
  if ((p.offsetX !== undefined || p.offsetY !== undefined) && (s.anchor || s.source)) {
    const a = s.anchor ?? s.source!, ox = p.offsetX ?? (s.source ? s.source.x - a.x : 0), oy = p.offsetY ?? (s.source ? s.source.y - a.y : 0);
    s.anchor = { ...a }; s.source = { x: a.x + ox, y: a.y + oy };
  }
  return s;
}
