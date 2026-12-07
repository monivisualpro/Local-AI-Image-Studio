/** Pure helpers for Fit Image, Image Processor, Contact Sheet, Layers to Files and Load Files into Stack. */
export const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));
/** Largest size that fits inside maxW x maxH with the same proportions. A 0 limit means "no limit". Pictures are only enlarged when `upscale` is set. */
export function fitSize(w: number, h: number, maxW: number, maxH: number, upscale = false): { w: number; h: number } {
  if (w < 1 || h < 1) return { w: Math.max(1, w), h: Math.max(1, h) };
  let k = Infinity; if (maxW > 0) k = Math.min(k, maxW / w); if (maxH > 0) k = Math.min(k, maxH / h);
  if (!Number.isFinite(k)) k = 1; if (!upscale && k > 1) k = 1;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
/** Where a picture goes inside a cell so it is fully visible and centred (contain). */
export function containIn(iw: number, ih: number, cw: number, ch: number): { x: number; y: number; w: number; h: number } {
  const k = Math.min(cw / Math.max(1, iw), ch / Math.max(1, ih)), w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  return { x: Math.round((cw - w) / 2), y: Math.round((ch - h) / 2), w, h };
}
export interface GridOpts { count: number; cols: number; cellW: number; cellH: number; gap: number; margin: number }
export function gridLayout(o: GridOpts): { w: number; h: number; cells: { x: number; y: number }[] } {
  const n = Math.max(0, o.count), cols = Math.max(1, Math.min(o.cols, Math.max(1, n))), rows = Math.max(1, Math.ceil(n / cols));
  const cells = Array.from({ length: n }, (_, i) => ({ x: o.margin + (i % cols) * (o.cellW + o.gap), y: o.margin + Math.floor(i / cols) * (o.cellH + o.gap) }));
  return { w: o.margin * 2 + cols * o.cellW + (cols - 1) * o.gap, h: o.margin * 2 + rows * o.cellH + (rows - 1) * o.gap, cells };
}
/** "01 - Name.png" style names: safe characters, unique, numbered so the stacking order survives. */
export function numberedNames(names: string[], ext = 'png'): string[] {
  const pad = String(names.length).length, used = new Set<string>();
  return names.map((n, i) => { const base = n.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'Layer'; let f = `${String(i + 1).padStart(pad, '0')} - ${base}`, k = 2; while (used.has(f.toLowerCase())) f = `${String(i + 1).padStart(pad, '0')} - ${base} ${k++}`; used.add(f.toLowerCase()); return `${f}.${ext}`; });
}
/** Output name for a processed file: keeps the original name, swaps the extension, stays unique. */
export function outputNames(files: string[], ext: string): string[] {
  const used = new Set<string>();
  return files.map(f => { const base = (f.replace(/\.[^.\\/]+$/, '').replace(/[^\p{L}\p{N} _.-]+/gu, '_') || 'image'); let n = base, k = 2; while (used.has(n.toLowerCase())) n = `${base}_${k++}`; used.add(n.toLowerCase()); return `${n}.${ext}`; });
}
