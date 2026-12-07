/** Ruler units. Pictures have no stored resolution, so physical units use the "pixels per inch" set in Preferences. */
export const RULER_UNITS = ['px', 'in', 'cm', 'mm', 'pt'] as const;
export type RulerUnit = (typeof RULER_UNITS)[number];
export const UNIT_NAMES: [RulerUnit, string][] = [['px', 'Pixels'], ['in', 'Inches'], ['cm', 'Centimetres'], ['mm', 'Millimetres'], ['pt', 'Points']];
export const cleanUnit = (v: unknown): RulerUnit => (RULER_UNITS as readonly string[]).includes(v as string) ? (v as RulerUnit) : 'px';
/** How many picture pixels one unit covers. */
export function pxPerUnit(unit: RulerUnit, ppi: number): number {
  const p = Number.isFinite(ppi) && ppi > 0 ? ppi : 300;
  return unit === 'px' ? 1 : unit === 'in' ? p : unit === 'cm' ? p / 2.54 : unit === 'mm' ? p / 25.4 : p / 72;
}
/** A round label spacing (1, 2, 5 times a power of ten, in the unit) that is at least `minScreenPx` apart on screen. */
export function unitStep(screenPxPerUnit: number, minScreenPx = 60): number {
  const raw = minScreenPx / screenPxPerUnit, p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}
/** Ruler label with only the decimals the step needs. */
export function unitLabel(value: number, step: number): string {
  const d = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
  const v = Math.abs(value) < 1e-9 ? 0 : value;
  return v.toFixed(d);
}
/** Zoom at which one inch of the picture covers one inch on a 96 dpi screen (View > Print Size). */
export const printSizeZoom = (ppi: number, screenDpi = 96): number => screenDpi / (Number.isFinite(ppi) && ppi > 0 ? ppi : 300);
export function cleanPpi(v: unknown): number { return typeof v === 'number' && Number.isFinite(v) ? Math.min(2400, Math.max(1, Math.round(v))) : 300; }
