/** Measurement scale, log and scale-bar maths. Pure, Node-testable. */
export interface MeasureScale { pixels: number; value: number; unit: string }
export interface LogRow { n: number; kind: 'ruler' | 'count'; label: string; length?: number; angle?: number; dx?: number; dy?: number; count?: number; unit: string; scaled: boolean }
export const cleanUnit = (u: unknown) => String(u ?? '').replace(/[^\p{L}\p{N}µ°"' ./-]/gu, '').trim().slice(0, 12) || 'px';
export function sanitizeScale(raw: unknown): MeasureScale | null {
  if (!raw || typeof raw !== 'object') return null; const o = raw as Record<string, unknown>, pixels = Number(o.pixels), value = Number(o.value);
  return pixels > 0 && value > 0 && Number.isFinite(pixels) && Number.isFinite(value) ? { pixels, value, unit: cleanUnit(o.unit) } : null;
}
/** Pixels to logical units (just pixels when no scale is set). */
export const toUnits = (px: number, s: MeasureScale | null) => (s ? (px * s.value) / s.pixels : px);
export const unitName = (s: MeasureScale | null) => (s ? s.unit : 'px');
export const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(2)).replace(/\.?0+$/, '');
export function rulerRow(n: number, m: { len: number; angle: number; dx: number; dy: number }, s: MeasureScale | null, label = 'Ruler'): LogRow {
  return { n, kind: 'ruler', label, length: toUnits(m.len, s), angle: m.angle, dx: toUnits(Math.abs(m.dx), s), dy: toUnits(Math.abs(m.dy), s), unit: unitName(s), scaled: Boolean(s) };
}
export const countRow = (n: number, count: number, label = 'Count'): LogRow => ({ n, kind: 'count', label, count, unit: '', scaled: false });
const q = (v: unknown) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
export const LOG_COLUMNS = ['Number', 'Kind', 'Label', 'Length', 'Angle', 'Width', 'Height', 'Count', 'Unit'] as const;
export type LogColumn = (typeof LOG_COLUMNS)[number];
/** Keeps only known column names, once each, in the standard order. An empty or invalid choice means every column. */
export function cleanColumns(raw: unknown): LogColumn[] { const set = new Set(Array.isArray(raw) ? raw : []); const out = LOG_COLUMNS.filter(c => set.has(c)); return out.length ? out : [...LOG_COLUMNS]; }
export function logCsv(rows: LogRow[], columns: unknown = LOG_COLUMNS): string {
  const cols = cleanColumns(columns), f = (v: number | undefined) => (v !== undefined ? fmt(v) : '');
  const cell = (r: LogRow, c: LogColumn) => ({ Number: r.n, Kind: r.kind, Label: r.label, Length: f(r.length), Angle: f(r.angle), Width: f(r.dx), Height: f(r.dy), Count: r.count ?? '', Unit: r.unit })[c];
  return [cols.join(','), ...rows.map(r => cols.map(c => q(cell(r, c))).join(','))].join('\r\n') + '\r\n';
}
/** A scale bar of `units` long: its length in pixels, or an explanation when it would not fit. */
export function barPixels(units: number, s: MeasureScale | null, docW: number): { px: number } | { error: string } {
  if (!s) return { error: 'Set the measurement scale first (Image > Analysis > Set Measurement Scale).' };
  const px = Math.round((units * s.pixels) / s.value); if (!(px >= 4)) return { error: 'That bar would be smaller than 4 pixels.' }; if (px > docW) return { error: `That bar is ${px} px long, longer than the picture (${docW} px).` };
  return { px };
}
export const sanitizeLog = (raw: unknown): LogRow[] => Array.isArray(raw) ? raw.slice(0, 2000).filter((r): r is LogRow => Boolean(r) && typeof r === 'object' && (r.kind === 'ruler' || r.kind === 'count') && Number.isFinite(r.n)).map(r => ({ n: r.n, kind: r.kind, label: String(r.label ?? '').slice(0, 60), length: Number.isFinite(r.length) ? r.length : undefined, angle: Number.isFinite(r.angle) ? r.angle : undefined, dx: Number.isFinite(r.dx) ? r.dx : undefined, dy: Number.isFinite(r.dy) ? r.dy : undefined, count: Number.isFinite(r.count) ? r.count : undefined, unit: cleanUnit(r.unit), scaled: Boolean(r.scaled) })) : [];
/** Formatter for readouts: pixels converted with the scale, followed by its unit. */
export const unitFormatter = (s: MeasureScale | null) => (px: number) => `${fmt(toUnits(px, s))} ${unitName(s)}`;
