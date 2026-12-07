/** Layout guides drawn over the design preview (never exported). Pure geometry in 0..1 of the page. */
export type GuideMode = 'off' | 'safe' | 'thirds' | 'both';
export const SAFE_MARGIN = 0.05;   // 5 % on every side: a common "keep important text inside" margin; not a platform rule
export interface Guides { safe: { x: number; y: number; w: number; h: number } | null; lines: { x1: number; y1: number; x2: number; y2: number }[] }
export function guideGeometry(mode: GuideMode): Guides {
  const safe = mode === 'safe' || mode === 'both' ? { x: SAFE_MARGIN, y: SAFE_MARGIN, w: 1 - 2 * SAFE_MARGIN, h: 1 - 2 * SAFE_MARGIN } : null;
  const t = 1 / 3, lines = mode === 'thirds' || mode === 'both'
    ? [{ x1: t, y1: 0, x2: t, y2: 1 }, { x1: 2 * t, y1: 0, x2: 2 * t, y2: 1 }, { x1: 0, y1: t, x2: 1, y2: t }, { x1: 0, y1: 2 * t, x2: 1, y2: 2 * t }] : [];
  return { safe, lines };
}
/** Does the text box (fractions) stick out of the safe margin? Used for a gentle warning. */
export const outsideSafe = (b: { x: number; y: number; w: number; h: number }) => b.x < SAFE_MARGIN - 1e-9 || b.y < SAFE_MARGIN - 1e-9 || b.x + b.w > 1 - SAFE_MARGIN + 1e-9 || b.y + b.h > 1 - SAFE_MARGIN + 1e-9;
