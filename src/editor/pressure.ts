/**
 * Pen pressure: reading a Pointer Event from a graphics tablet (or touch screen) and turning the raw 0..1 pressure into the
 * value the brush uses. Pure functions, so they can be tested without a tablet.
 * The browser reports pressure for any pen that the operating system exposes through Windows Ink / macOS / Linux libinput
 * (Wacom, Huion, XP-Pen, Apple Pencil, Surface Pen...). Drivers that bypass the OS (old Wacom "WinTab only" mode) report
 * a constant 0.5 - the Pen Test Pad shows this.
 */
export interface PenSample {
  /** 'pen' | 'touch' | 'mouse' as reported by the browser. */
  kind: string;
  /** True for a pen or touch device that reports pressure. */
  pressureCapable: boolean;
  /** Raw pressure straight from the device, 0..1 (mouse: 0.5 while pressed, 0 otherwise). */
  raw: number;
  /** Pressure after the curve, 0..1. A mouse always gives 1 so mouse strokes are unchanged. */
  value: number;
  tiltX: number; tiltY: number; twist: number;
  /** Pen eraser end is touching (Pointer Events button 5 / buttons bit 32). */
  eraserEnd: boolean;
  /** Barrel button (bit 2). */
  barrel: boolean;
}
export interface PenCurve { /** gamma in percent: 100 = straight, below 100 = softer (more ink with light pressure), above = firmer. */ gamma: number; /** pressure percent below which strokes still leave this much (0..50). */ floor: number }
export const CURVE_PRESETS: { id: string; label: string; curve: PenCurve }[] = [
  { id: 'soft', label: 'Soft (light touch gives more)', curve: { gamma: 60, floor: 0 } },
  { id: 'linear', label: 'Linear (as reported)', curve: { gamma: 100, floor: 0 } },
  { id: 'firm', label: 'Firm (needs more pressure)', curve: { gamma: 160, floor: 0 } },
];
export const DEFAULT_CURVE: PenCurve = { gamma: 100, floor: 0 };
const c01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
export function cleanCurve(c: Partial<PenCurve> | undefined): PenCurve {
  const g = typeof c?.gamma === 'number' && Number.isFinite(c.gamma) ? c.gamma : DEFAULT_CURVE.gamma;
  const f = typeof c?.floor === 'number' && Number.isFinite(c.floor) ? c.floor : DEFAULT_CURVE.floor;
  return { gamma: Math.round(Math.min(300, Math.max(30, g))), floor: Math.round(Math.min(50, Math.max(0, f))) };
}
/** raw 0..1 -> curved 0..1. Pressure 0 stays 0 (pen lifted); anything above 0 is at least `floor`. */
export function applyCurve(raw: number, curve: PenCurve = DEFAULT_CURVE): number {
  const p = c01(raw); if (p <= 0) return 0;
  const k = cleanCurve(curve), fl = k.floor / 100;
  return c01(fl + (1 - fl) * Math.pow(p, k.gamma / 100));
}
/** Minimal shape of a PointerEvent (so tests need no DOM). */
export interface PointerLike { pointerType?: string; pressure?: number; tiltX?: number; tiltY?: number; twist?: number; buttons?: number; button?: number }
export function readPen(e: PointerLike, curve: PenCurve = DEFAULT_CURVE): PenSample {
  const kind = e.pointerType || 'mouse', capable = kind === 'pen' || kind === 'touch';
  const raw = c01(e.pressure ?? 0), buttons = e.buttons ?? 0;
  return {
    kind, pressureCapable: capable, raw,
    // A pen that is hovering has pressure 0; a pen reporting 0 while drawing (some drivers) is treated as full pressure so ink still appears.
    value: capable ? (raw > 0 ? applyCurve(raw, curve) : 1) : 1,
    tiltX: capable && Number.isFinite(e.tiltX) ? (e.tiltX as number) : 0, tiltY: capable && Number.isFinite(e.tiltY) ? (e.tiltY as number) : 0, twist: capable && Number.isFinite(e.twist) ? (e.twist as number) : 0,
    eraserEnd: kind === 'pen' && (buttons & 32) !== 0, barrel: (buttons & 2) !== 0 && kind === 'pen',
  };
}
/** A pen that reports exactly 0.5 for every sample is almost certainly not pressure-aware (driver in mouse-emulation mode). */
export function looksFlat(samples: number[]): boolean {
  const s = samples.filter(v => v > 0); if (s.length < 12) return false;
  const lo = Math.min(...s), hi = Math.max(...s); return hi - lo < 0.001;
}
/** Size/opacity multiplier with a minimum, so a feather-light touch does not vanish completely: 0 -> min, 1 -> 1. */
export const withMin = (p: number, min: number) => min + (1 - min) * c01(p);
