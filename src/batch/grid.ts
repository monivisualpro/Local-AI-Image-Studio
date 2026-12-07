/** Batch results grid: which pictures are shown, in what order, and how big the cells are. Pure helpers (no DOM). */
import type { BatchRow } from './parse.ts';

export const GRID_SIZES = [120, 160, 200, 260, 340] as const;
export const DEFAULT_GRID_SIZE = 2;
/** Slider step (0..4) -> minimum cell width in pixels. Bad values fall back to the default. */
export function cellWidth(step: number): number { const i = Number.isInteger(step) && step >= 0 && step < GRID_SIZES.length ? step : DEFAULT_GRID_SIZE; return GRID_SIZES[i]; }

export type GridFilter = 'all' | 'done' | 'failed';
export function filterRows<T extends Pick<BatchRow, 'status'>>(rows: T[], f: GridFilter): T[] {
  return f === 'done' ? rows.filter(r => r.status === 'done') : f === 'failed' ? rows.filter(r => r.status === 'error') : rows;
}
/**
 * The pictures the viewer can step through: finished rows whose gallery picture still exists, in batch order.
 * `indexOfRow` tells which viewer position belongs to a row (rows without a picture are absent).
 */
export function previewList<I extends { id: string }>(rows: Pick<BatchRow, 'id' | 'status' | 'itemId'>[], gallery: I[]): { list: I[]; indexOfRow: Map<string, number>; missing: number } {
  const byId = new Map(gallery.map(g => [g.id, g] as const)), list: I[] = [], indexOfRow = new Map<string, number>(); let missing = 0;
  for (const r of rows) {
    if (r.status !== 'done' || !r.itemId) continue;
    const it = byId.get(r.itemId); if (!it) { missing++; continue; }
    indexOfRow.set(r.id, list.length); list.push(it);
  }
  return { list, indexOfRow, missing };
}
/** Short text for a cell caption: the poster title if there is one, else the prompt, cut to `max` characters. */
export function caption(r: Pick<BatchRow, 'prompt' | 'title'>, max = 60): string {
  const s = ((r.title || '').trim() || r.prompt.trim()).replace(/\s+/g, ' ');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}
