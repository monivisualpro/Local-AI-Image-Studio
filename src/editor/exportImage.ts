/** Export As: encodes the composed picture in the chosen format and saves it (desktop save dialog, or a browser download). */
import { sliceFileNames, zipStore } from './slices';
import { encodeBmp, encodeTiffRgba, toBase64 } from './encoders';
import { studio } from '../services/studio';
import type { EditorController } from './controller';

export type ExportFormat = 'png' | 'jpg' | 'webp' | 'bmp' | 'tif';
export const EXPORT_FORMATS: { id: ExportFormat; label: string; alpha: boolean; lossy: boolean; note: string }[] = [
  { id: 'png', label: 'PNG', alpha: true, lossy: false, note: 'Lossless, keeps transparency.' },
  { id: 'jpg', label: 'JPEG', alpha: false, lossy: true, note: 'Smaller files, no transparency (flattened on the background colour).' },
  { id: 'webp', label: 'WebP', alpha: true, lossy: true, note: 'Small files with transparency.' },
  { id: 'bmp', label: 'BMP', alpha: false, lossy: false, note: '24-bit, no transparency (flattened on the background colour).' },
  { id: 'tif', label: 'TIFF', alpha: true, lossy: false, note: 'Uncompressed 8-bit RGBA TIFF (large files).' },
];
export interface ExportOptions { format: ExportFormat; quality: number; scale: number; background: string }

const hexRgb = (h: string): [number, number, number] => { const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const blobTo = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error(`This browser could not encode ${type}.`))), type, q));

/** Encodes the picture. Returns the bytes and the file extension. */
export async function encodeComposite(ctl: EditorController, o: ExportOptions): Promise<{ bytes: Uint8Array; ext: string; width: number; height: number }> {
  const fmt = EXPORT_FORMATS.find(f => f.id === o.format)!;
  let c = ctl.doc.flatten(fmt.alpha);
  const s = Math.max(0.05, Math.min(8, o.scale / 100));
  if (s !== 1 || !fmt.alpha) {
    const w = Math.max(1, Math.round(c.width * s)), h = Math.max(1, Math.round(c.height * s)), t = document.createElement('canvas'); t.width = w; t.height = h; const x = t.getContext('2d')!;
    if (!fmt.alpha) { x.fillStyle = o.background; x.fillRect(0, 0, w, h); }
    x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); c = t;
  }
  let bytes: Uint8Array;
  if (o.format === 'png') bytes = new Uint8Array(await (await blobTo(c, 'image/png')).arrayBuffer());
  else if (o.format === 'jpg') bytes = new Uint8Array(await (await blobTo(c, 'image/jpeg', o.quality / 100)).arrayBuffer());
  else if (o.format === 'webp') bytes = new Uint8Array(await (await blobTo(c, 'image/webp', o.quality / 100)).arrayBuffer());
  else {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    bytes = o.format === 'bmp' ? encodeBmp(d.data, c.width, c.height, hexRgb(o.background)) : encodeTiffRgba(d.data, c.width, c.height, 'Developed by Moni Visual Pro');
  }
  return { bytes, ext: o.format, width: c.width, height: c.height };
}

/** Saves bytes: through the desktop save dialog when available, otherwise as a browser download. Returns the saved path (or null when cancelled). */
export async function saveBytes(bytes: Uint8Array, name: string, ext: string, mime: string): Promise<{ ok: boolean; path?: string | null; error?: string }> {
  if (studio?.editor.exportFile) { const r = await studio.editor.exportFile({ base64: toBase64(bytes), defaultName: name, ext }); return { ok: r.ok, path: r.path, error: r.error }; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: mime })); a.download = `${name}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return { ok: true, path: `${name}.${ext}` };
}
export const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', tif: 'image/tiff', json: 'application/json' };
export async function exportComposite(ctl: EditorController, o: ExportOptions) {
  const r = await encodeComposite(ctl, o); const s = await saveBytes(r.bytes, ctl.doc.name || 'image', r.ext, MIME[r.ext]);
  return { ...s, bytes: r.bytes.length, width: r.width, height: r.height };
}

/** File ▸ Export Slices: each slice is cut from the flattened picture and saved as a PNG inside one ZIP. */
export async function exportSlicesZip(ctl: EditorController): Promise<{ ok: boolean; path?: string | null; count: number; error?: string }> {
  const slices = ctl.doc.slices; if (!slices.length) return { ok: false, count: 0, error: 'There are no slices. Draw some with the Slice tool first.' };
  const flat = ctl.doc.flatten(true), names = sliceFileNames(slices), files: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < slices.length; i++) {
    const s = slices[i], c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
    c.getContext('2d')!.drawImage(flat, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
    files.push({ name: names[i], data: new Uint8Array(await (await blobTo(c, 'image/png')).arrayBuffer()) });
  }
  const r = await saveBytes(zipStore(files), `${ctl.doc.name || 'image'}-slices`, 'zip', 'application/zip');
  return { ok: r.ok, path: r.path, count: files.length, error: r.error };
}

/** Saves several pictures as one ZIP (data sets, layers, batch results). Each canvas becomes a PNG with the given file name. */
export async function exportCanvasesZip(items: { name: string; canvas: HTMLCanvasElement }[], zipName: string): Promise<{ ok: boolean; path?: string | null; count: number; error?: string }> {
  if (!items.length) return { ok: false, count: 0, error: 'There is nothing to export.' };
  const files: { name: string; data: Uint8Array }[] = [];
  for (const it of items) files.push({ name: it.name, data: new Uint8Array(await (await blobTo(it.canvas, 'image/png')).arrayBuffer()) });
  const r = await saveBytes(zipStore(files), zipName, 'zip', 'application/zip');
  return { ok: r.ok, path: r.path, count: files.length, error: r.error };
}

/** Saves already-encoded files as one ZIP. */
export async function exportBlobsZip(items: { name: string; blob: Blob }[], zipName: string): Promise<{ ok: boolean; path?: string | null; count: number; error?: string }> {
  if (!items.length) return { ok: false, count: 0, error: 'There is nothing to export.' };
  const files: { name: string; data: Uint8Array }[] = [];
  for (const it of items) files.push({ name: it.name, data: new Uint8Array(await it.blob.arrayBuffer()) });
  const r = await saveBytes(zipStore(files), zipName, 'zip', 'application/zip');
  return { ok: r.ok, path: r.path, count: files.length, error: r.error };
}

/** Saves text (CSV and similar) as a file. */
export function exportTextFile(text: string, name: string, ext: string, mime: string) { return saveBytes(new TextEncoder().encode(text), name, ext, mime); }

/** Saves pictures in the format each item asks for (PNG, JPG on white, or WebP) as one ZIP. */
export async function exportAssetsZip(items: { name: string; canvas: HTMLCanvasElement; mime: string }[], zipName: string): Promise<{ ok: boolean; path?: string | null; count: number; error?: string }> {
  if (!items.length) return { ok: false, count: 0, error: 'There is nothing to export.' };
  const files: { name: string; data: Uint8Array }[] = [];
  for (const it of items) {
    let c = it.canvas;
    if (it.mime === 'image/jpeg') { c = document.createElement('canvas'); c.width = it.canvas.width; c.height = it.canvas.height; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(it.canvas, 0, 0); }
    files.push({ name: it.name, data: new Uint8Array(await (await blobTo(c, it.mime, 0.92)).arrayBuffer()) });
  }
  const r = await saveBytes(zipStore(files), zipName, 'zip', 'application/zip');
  return { ok: r.ok, path: r.path, count: files.length, error: r.error };
}
