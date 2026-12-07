/**
 * Slices: named rectangles on the picture that are exported as separate PNG files (File ▸ Export Slices… → one ZIP).
 * Pure helpers + a small store-only ZIP writer, unit-tested in Node.
 */
export interface Slice { id: string; name: string; x: number; y: number; w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** Rectangle between two drag points, clipped to the picture; null when smaller than 2×2 px. */
export function sliceFromDrag(a: { x: number; y: number }, b: { x: number; y: number }, W: number, H: number): Rect | null {
  const x0 = Math.max(0, Math.round(Math.min(a.x, b.x))), y0 = Math.max(0, Math.round(Math.min(a.y, b.y)));
  const x1 = Math.min(W, Math.round(Math.max(a.x, b.x))), y1 = Math.min(H, Math.round(Math.max(a.y, b.y)));
  return x1 - x0 >= 2 && y1 - y0 >= 2 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
/** Top-most slice under a point. */
export const sliceAt = (slices: Slice[], p: { x: number; y: number }): Slice | null => {
  for (let i = slices.length - 1; i >= 0; i--) { const s = slices[i]; if (p.x >= s.x && p.x < s.x + s.w && p.y >= s.y && p.y < s.y + s.h) return s; }
  return null;
};
/** Moves a rectangle by (dx, dy), keeping it inside the picture. */
export function moveInside(r: Rect, dx: number, dy: number, W: number, H: number): Rect {
  return { ...r, x: Math.max(0, Math.min(W - r.w, Math.round(r.x + dx))), y: Math.max(0, Math.min(H - r.h, Math.round(r.y + dy))) };
}
export const defaultSliceName = (i: number): string => `slice-${String(i + 1).padStart(2, '0')}`;
/** A file-name-safe, unique name for each slice. */
export function sliceFileNames(slices: Slice[]): string[] {
  const used = new Set<string>();
  return slices.map((s, i) => {
    const base = (s.name || defaultSliceName(i)).replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').trim().slice(0, 60) || defaultSliceName(i);
    let n = base, k = 2; while (used.has(n.toLowerCase())) n = `${base}-${k++}`; used.add(n.toLowerCase()); return n + '.png';
  });
}
export function cleanSlices(raw: unknown, W: number, H: number): Slice[] {
  if (!Array.isArray(raw)) return [];
  const out: Slice[] = [];
  for (const r of raw.slice(0, 500)) {
    const o = r as Partial<Slice>; if (![o?.x, o?.y, o?.w, o?.h].every(v => typeof v === 'number' && Number.isFinite(v))) continue;
    const x = Math.max(0, Math.round(o.x!)), y = Math.max(0, Math.round(o.y!)), w = Math.min(W - x, Math.round(o.w!)), h = Math.min(H - y, Math.round(o.h!));
    if (w >= 1 && h >= 1) out.push({ id: typeof o.id === 'string' ? o.id : `s${out.length}`, name: typeof o.name === 'string' ? o.name.slice(0, 60) : defaultSliceName(out.length), x, y, w, h });
  }
  return out;
}

/* ------------------------------------------------------------------ ZIP (stored, no compression) */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(data: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], central: Uint8Array[] = []; let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, f.data);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + size;
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}
