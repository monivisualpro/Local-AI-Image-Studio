/** Builds the design (text layers) for one row of a poster / thumbnail batch. */
import { estimateBoxes } from '../design/prompt.ts';
import { TEXT_STYLES, applyTextStyle, newDoc, relayoutForFormat } from '../design/styles.ts';
import type { DesignDoc, TextLayer } from '../design/types.ts';

export type PosterLayout = 'top-bottom' | 'right' | 'left' | 'center';
export const POSTER_LAYOUTS: { id: PosterLayout; label: string }[] = [
  { id: 'top-bottom', label: 'Title top, subtitle bottom' },
  { id: 'right', label: 'Text on the right' },
  { id: 'left', label: 'Text on the left' },
  { id: 'center', label: 'Centred' },
];

export interface PosterTemplate { formatId: string; layout: PosterLayout; titleStyle: string; subtitleStyle: string; accent: string }

const styleById = (id: string) => TEXT_STYLES.find(s => s.id === id) || TEXT_STYLES[0];

/** Shrinks the text until its estimated block fits in `maxH` of the page height. */
function fit(layer: TextLayer, aspect: number, maxH: number): TextLayer {
  let l = layer;
  for (let i = 0; i < 24 && l.size > 3; i++) {
    const [b] = estimateBoxes([l], aspect);
    if (!b || b.y1 - b.y0 <= maxH) break;
    l = { ...l, size: Math.round(l.size * 0.92 * 10) / 10 };
  }
  return l;
}

export function buildPosterDoc(t: PosterTemplate, title: string, subtitle: string): DesignDoc {
  const base = relayoutForFormat(newDoc(t.formatId), t.formatId);
  const aspect = base.width / base.height;
  const wide = aspect > 1.2;
  let [tl, sl] = base.layers;
  tl = applyTextStyle(tl, styleById(t.titleStyle));
  sl = applyTextStyle(sl, styleById(t.subtitleStyle));
  tl = { ...tl, fx: { ...tl.fx, accent: t.accent }, text: title };
  sl = { ...sl, fx: { ...sl.fx, accent: t.accent }, text: subtitle };

  if (t.layout === 'right' || t.layout === 'left') {
    const x = t.layout === 'right' ? (wide ? 0.52 : 0.1) : 0.04;
    const w = wide ? 0.44 : 0.8;
    tl = { ...tl, x, w, y: 0.08, size: wide ? 11 : 8.5 };
    sl = { ...sl, x, w, y: wide ? 0.62 : 0.7, size: wide ? 6.5 : 4.5 };
  } else if (t.layout === 'center') {
    tl = { ...tl, y: 0.3, size: tl.size * 0.95 };
    sl = { ...sl, y: 0.66 };
  }
  tl = fit({ ...tl, visible: Boolean(title.trim()) }, aspect, wide ? 0.5 : 0.34);
  sl = fit({ ...sl, visible: Boolean(subtitle.trim()) }, aspect, 0.2);
  return { ...base, layers: [tl, sl] };
}
