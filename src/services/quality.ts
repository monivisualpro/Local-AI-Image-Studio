/**
 * Realism / quality options shared by Create and the Thumbnail Creator. Pure functions, unit tested (tests/quality.test.mjs).
 * These map to real engine features: a second "refine" pass (hires fix), VAE decode mode and the scheduler.
 */
import type { Hires, ModelPreset, VaeMode } from '../types/studio';

export interface Quality { scheduler: string; hires: Hires; vaeMode: VaeMode }

export const DEFAULT_HIRES: Hires = { enabled: false, scale: 1.5, denoise: 0.35, steps: 15, upscaler: 'Lanczos' };
export const DEFAULT_QUALITY: Quality = { scheduler: 'default', hires: DEFAULT_HIRES, vaeMode: 'auto' };
export const SCHEDULERS = ['default', 'discrete', 'simple', 'karras', 'exponential', 'sgm_uniform', 'smoothstep', 'beta', 'kl_optimal', 'bong_tangent'];
export const REFINE_UPSCALERS = ['Lanczos', 'Latent (nearest-exact)', 'Latent (bicubic)', 'Latent (antialiased)', 'Nearest'];
export const MAX_SIDE = 4096;

/** The size the finished picture will have (the same rule the engine request uses: scale is reduced to stay within 4096 px). */
export function refinedSize(width: number, height: number, hires: Hires): { width: number; height: number; scale: number } {
  if (!hires.enabled) return { width, height, scale: 1 };
  let scale = Math.min(3, Math.max(1.25, hires.scale));
  const longest = Math.max(width, height);
  if (longest * scale > MAX_SIDE) scale = Math.max(1.25, Math.floor((MAX_SIDE / longest) * 100) / 100);
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale: Math.round(scale * 100) / 100 };
}

/** What a preset changes: the sampling settings plus the refine pass (switched off when the preset has none). */
export function applyPreset(p: ModelPreset, current: Quality): { steps: number; cfg: number; sampler: string; quality: Quality } {
  return {
    steps: p.steps, cfg: p.cfg, sampler: p.sampler,
    quality: { ...current, scheduler: p.scheduler ?? 'default', hires: p.hires ? { enabled: true, ...p.hires } : { ...current.hires, enabled: false } },
  };
}

/** Which preset (if any) matches the current numbers: used to highlight the active chip. */
export function activePreset(presets: ModelPreset[] | undefined, steps: number, cfg: number, sampler: string, q: Quality): string | null {
  for (const p of presets || []) {
    const sameHires = p.hires ? q.hires.enabled && q.hires.scale === p.hires.scale && q.hires.denoise === p.hires.denoise && q.hires.steps === p.hires.steps && q.hires.upscaler === p.hires.upscaler : !q.hires.enabled;
    if (p.steps === steps && p.cfg === cfg && p.sampler === sampler && (p.scheduler ?? 'default') === q.scheduler && sameHires) return p.id;
  }
  return null;
}

/** Fields to add to GenParams. Only text-to-image uses the refine pass. */
export function qualityParams(q: Quality, mode: string): { scheduler?: string; hires?: Hires; vaeMode?: VaeMode } {
  const out: { scheduler?: string; hires?: Hires; vaeMode?: VaeMode } = {};
  if (q.scheduler !== 'default') out.scheduler = q.scheduler;
  if (q.hires.enabled && mode === 'txt2img') out.hires = q.hires;
  if (q.vaeMode !== 'auto') out.vaeMode = q.vaeMode;
  return out;
}

/** Plain-language warning when the refine pass could be risky for the chosen size or denoise. */
export function refineWarning(width: number, height: number, hires: Hires): string | null {
  if (!hires.enabled) return null;
  const o = refinedSize(width, height, hires), mp = (o.width * o.height) / 1e6;
  if (o.scale < hires.scale - 0.001) return `Limited to ${o.scale}x so the picture stays within ${MAX_SIDE}px.`;
  if (mp > 6) return `The refined picture will be ${o.width}x${o.height} (${mp.toFixed(1)} megapixels): this needs a lot of memory. Turn on "Tiled" VAE if it fails.`;
  if (hires.denoise > 0.5) return 'A high denoise redraws a lot: the picture (and any lettering) can change noticeably. Try 0.2 to 0.4.';
  return null;
}
