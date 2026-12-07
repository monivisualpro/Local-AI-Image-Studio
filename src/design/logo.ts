import type { LogoCorner, LogoSpec } from './types.ts';
export const LOGO_CORNERS: { id: LogoCorner; label: string }[] = [{ id: 'tl', label: 'Top left' }, { id: 'tr', label: 'Top right' }, { id: 'bl', label: 'Bottom left' }, { id: 'br', label: 'Bottom right' }, { id: 'center', label: 'Centre' }];
export const defaultLogo = (src: string): LogoSpec => ({ src, corner: 'br', sizePct: 16, marginPct: 3, opacity: 1 });
/** Where the logo goes: width = sizePct of the design width (capped so it never exceeds 90% of the height), margin = marginPct of the width. */
export function logoRect(W: number, H: number, iw: number, ih: number, l: Pick<LogoSpec, 'corner' | 'sizePct' | 'marginPct'>): { x: number; y: number; w: number; h: number } {
  const ratio = ih / Math.max(1, iw);
  let w = (W * Math.max(2, Math.min(60, l.sizePct))) / 100, h = w * ratio;
  if (h > H * 0.9) { h = H * 0.9; w = h / ratio; }
  const m = (W * Math.max(0, Math.min(15, l.marginPct))) / 100;
  const x = l.corner === 'tl' || l.corner === 'bl' ? m : l.corner === 'center' ? (W - w) / 2 : W - w - m;
  const y = l.corner === 'tl' || l.corner === 'tr' ? m : l.corner === 'center' ? (H - h) / 2 : H - h - m;
  return { x, y, w, h };
}
const cache = new Map<string, HTMLImageElement>();
export const logoImage = (src: string): HTMLImageElement | null => { const i = cache.get(src); return i && i.complete && i.naturalWidth > 0 ? i : null; };
export function preloadLogo(src: string): Promise<HTMLImageElement> {
  const have = logoImage(src); if (have) return Promise.resolve(have);
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => { cache.set(src, i); res(i); }; i.onerror = () => rej(new Error('The logo picture could not be read.')); i.src = src; });
}
export function drawLogo(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, l: LogoSpec, W: number, H: number) {
  const img = logoImage(l.src); if (!img) return;
  const r = logoRect(W, H, img.naturalWidth, img.naturalHeight, l);
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, l.opacity)); ctx.drawImage(img, r.x, r.y, r.w, r.h); ctx.restore();
}
