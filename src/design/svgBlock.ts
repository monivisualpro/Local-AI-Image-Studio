/** Which text layers are plain enough to export as live SVG text (kept apart from svgText.ts so it can be tested without a canvas). */
import type { TextLayer } from './types.ts';

/** Why a text layer cannot be exported as live text (null = it can). */
export function liveTextBlocker(t: TextLayer): string | null {
  const fx = t.fx;
  if (t.areaPts?.length) return 'area type';
  if (t.pathPts?.length || t.pathKind) return 'text on a path';
  if (t.vertical) return 'vertical text';
  if (fx.fill !== 'solid') return 'gradient fill';
  if (fx.stroke > 0 || fx.shadow > 0 || fx.glow > 0 || fx.plate > 0) return 'outline, shadow, glow or plate';
  if (t.underline || t.strike || t.smallCaps) return 'underline, strike-through or small caps';
  if (/\[(?:u|s|hs|vs|sup|sub)(?:=|\])/i.test(t.text)) return 'run styling (underline, stretch, super/subscript)';
  return null;
}
