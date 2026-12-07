/** Part of the brush engine ported from the upstream project (see NOTICES.md) (https://github.com/storytold/photocraft, MIT OR Apache-2.0).
 * The brush-engine settings beyond size/hardness/opacity/flow/spacing/roundness/angle: tip, dynamics sections, smoothing. JSON in/out with validation. */
import { ResponseCurve, dyn, defaultBrush, type BrushSettings, type Dynamic, type Control, type MaskMode, type PatternStyle, type TipId } from './brushEngine.ts';

export type BrushExtras = Pick<BrushSettings, 'tip' | 'flipX' | 'flipY' | 'aliased' | 'seed' | 'shapeDynamics' | 'scattering' | 'texture' | 'colorDynamics' | 'transfer' | 'smoothing' | 'dual' | 'wetEdges'>;
export const defaultExtras = (): BrushExtras => { const b = defaultBrush(); return { tip: b.tip, flipX: b.flipX, flipY: b.flipY, aliased: b.aliased, seed: b.seed, shapeDynamics: b.shapeDynamics, scattering: b.scattering, texture: b.texture, colorDynamics: b.colorDynamics, transfer: b.transfer, smoothing: b.smoothing, dual: b.dual, wetEdges: b.wetEdges }; };

export const TIPS: TipId[] = ['round', 'chalk', 'spatter', 'bristle', 'charcoal', 'star', 'sponge', 'leaf', 'custom'];
export const CONTROLS: Control[] = ['off', 'fade', 'penPressure', 'penTilt', 'stylusWheel', 'rotation', 'initialDirection', 'direction'];
export const MASK_MODES: MaskMode[] = ['multiply', 'subtract', 'darken', 'overlay', 'colorDodge', 'colorBurn', 'linearBurn', 'hardMix'];
export const PATTERNS: PatternStyle[] = ['noise', 'canvas', 'paper', 'dots'];

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : {});
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : d);

const dynToJson = (d: Dynamic) => ({ jitter: d.jitter, control: d.control, fadeSteps: d.fadeSteps, minimum: d.minimum, curve: d.curve.points() });
function dynFrom(raw: unknown, jmax = 1): Dynamic {
  const r = obj(raw), pts = Array.isArray(r.curve) ? (r.curve as unknown[]).slice(0, 16).map(p => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [NaN, NaN]) as [number, number]) : undefined;
  return dyn({ jitter: num(r.jitter, 0, jmax, 0), control: pick(r.control, CONTROLS, 'off'), fadeSteps: Math.round(num(r.fadeSteps, 1, 9999, 25)), minimum: num(r.minimum, 0, 1, 0), curve: new ResponseCurve(pts) });
}
export function extrasToJson(e: BrushExtras): unknown {
  const sd = e.shapeDynamics, sc = e.scattering, tx = e.texture, cd = e.colorDynamics, tr = e.transfer;
  return { tip: e.tip, flipX: e.flipX, flipY: e.flipY, aliased: e.aliased, seed: e.seed, smoothing: { ...e.smoothing },
    shapeDynamics: { enabled: sd.enabled, size: dynToJson(sd.size), tiltScale: sd.tiltScale, angle: dynToJson(sd.angle), roundness: dynToJson(sd.roundness), flipXJitter: sd.flipXJitter, flipYJitter: sd.flipYJitter },
    scattering: { enabled: sc.enabled, scatter: dynToJson(sc.scatter), bothAxes: sc.bothAxes, count: sc.count, countJitter: dynToJson(sc.countJitter) },
    texture: { enabled: tx.enabled, style: tx.style, size: tx.size, seed: tx.seed, invert: tx.invert, scale: tx.scale, brightness: tx.brightness, contrast: tx.contrast, eachTip: tx.eachTip, mode: tx.mode, depth: tx.depth, depthJitter: dynToJson(tx.depthJitter) },
    colorDynamics: { enabled: cd.enabled, perTip: cd.perTip, fgBg: dynToJson(cd.fgBg), hueJitter: cd.hueJitter, saturationJitter: cd.saturationJitter, brightnessJitter: cd.brightnessJitter, purity: cd.purity },
    transfer: { enabled: tr.enabled, opacity: dynToJson(tr.opacity), flow: dynToJson(tr.flow) }, dual: { ...e.dual }, wetEdges: { ...e.wetEdges } };
}
/** Validates untrusted JSON (a preset file) into settings; anything missing or out of range falls back to the default. */
export function extrasFromJson(raw: unknown): BrushExtras {
  const r = obj(raw), sd = obj(r.shapeDynamics), sc = obj(r.scattering), tx = obj(r.texture), cd = obj(r.colorDynamics), tr = obj(r.transfer), sm = obj(r.smoothing), du = obj(r.dual), we = obj(r.wetEdges);
  return {
    tip: pick(r.tip, TIPS, 'round'), flipX: bool(r.flipX, false), flipY: bool(r.flipY, false), aliased: bool(r.aliased, false), seed: Math.round(num(r.seed, 0, 2 ** 31 - 1, 1)),
    smoothing: { enabled: bool(sm.enabled, false), amount: num(sm.amount, 0, 1, 0), pulledString: bool(sm.pulledString, false), catchUp: bool(sm.catchUp, false), catchUpOnEnd: bool(sm.catchUpOnEnd, false), adjustForZoom: bool(sm.adjustForZoom, true) },
    shapeDynamics: { enabled: bool(sd.enabled, false), size: dynFrom(sd.size), tiltScale: num(sd.tiltScale, 0, 2, 0), angle: dynFrom(sd.angle), roundness: dynFrom(sd.roundness), flipXJitter: bool(sd.flipXJitter, false), flipYJitter: bool(sd.flipYJitter, false) },
    scattering: { enabled: bool(sc.enabled, false), scatter: dynFrom(sc.scatter, 10), bothAxes: bool(sc.bothAxes, false), count: Math.round(num(sc.count, 1, 16, 1)), countJitter: dynFrom(sc.countJitter) },
    texture: { enabled: bool(tx.enabled, false), style: pick(tx.style, PATTERNS, 'paper'), size: Math.round(num(tx.size, 8, 1024, 128)), seed: Math.round(num(tx.seed, 0, 99999, 1)), invert: bool(tx.invert, false), scale: num(tx.scale, 0.1, 10, 1), brightness: num(tx.brightness, -1, 1, 0), contrast: num(tx.contrast, -1, 1, 0), eachTip: bool(tx.eachTip, false), mode: pick(tx.mode, MASK_MODES, 'multiply'), depth: num(tx.depth, 0, 1, 1), depthJitter: dynFrom(tx.depthJitter) },
    colorDynamics: { enabled: bool(cd.enabled, false), perTip: bool(cd.perTip, true), fgBg: dynFrom(cd.fgBg), hueJitter: num(cd.hueJitter, 0, 1, 0), saturationJitter: num(cd.saturationJitter, 0, 1, 0), brightnessJitter: num(cd.brightnessJitter, 0, 1, 0), purity: num(cd.purity, -1, 1, 0) },
    transfer: { enabled: bool(tr.enabled, false), opacity: dynFrom(tr.opacity), flow: dynFrom(tr.flow) },
    dual: { enabled: bool(du.enabled, false), tip: pick(du.tip, TIPS, 'spatter'), size: num(du.size, 0.05, 2, 0.5), hardness: num(du.hardness, 0, 1, 0.8), spacing: num(du.spacing, 0.05, 4, 0.6), scatter: num(du.scatter, 0, 1, 0.5), count: Math.round(num(du.count, 1, 4, 1)), mode: pick(du.mode, MASK_MODES, 'multiply'), depth: num(du.depth, 0, 1, 1) },
    wetEdges: { enabled: bool(we.enabled, false), amount: num(we.amount, 0, 1, 0.7) },
  };
}
