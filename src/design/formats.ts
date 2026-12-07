import type { FormatPreset } from './types.ts';

/** Aspect-ratio presets. `ratio` drives generation, `final` is the exported pixel size. */
export const FORMATS: FormatPreset[] = [
  { id: 'yt-thumb', group: 'YouTube', label: 'YouTube thumbnail', ratio: [16, 9], final: [1280, 720], note: '1280×720 · keep under 2 MB (JPG export does this for you)' },
  { id: 'yt-thumb-hd', group: 'YouTube', label: 'YouTube thumbnail (Full HD)', ratio: [16, 9], final: [1920, 1080], note: '1920×1080' },
  { id: 'yt-banner', group: 'Banner', label: 'YouTube channel banner', ratio: [16, 9], final: [2560, 1440], note: '2560×1440 · keep logo and text in the centre 1546×423' },
  { id: 'poster-2x3', group: 'Poster', label: 'Poster 2:3 (24×36 in)', ratio: [2, 3], final: [1600, 2400], note: '1600×2400' },
  { id: 'poster-3x4', group: 'Poster', label: 'Poster 3:4 (18×24 in)', ratio: [3, 4], final: [1500, 2000], note: '1500×2000' },
  { id: 'poster-a4', group: 'Poster', label: 'Poster A-series (A4/A3)', ratio: [707, 1000], final: [1654, 2339], note: '1654×2339 (A4 at 200 dpi)' },
  { id: 'poster-sq', group: 'Poster', label: 'Square poster / album cover', ratio: [1, 1], final: [2000, 2000], note: '2000×2000' },
  { id: 'print-a5', group: 'Print', label: 'Print A5 (148×210 mm, 300 dpi)', ratio: [148, 210], final: [1748, 2480], dpi: 300, trimMm: [148, 210], note: '1748×2480 · use Print PDF for 3 mm bleed and crop marks' },
  { id: 'print-a4', group: 'Print', label: 'Print A4 (210×297 mm, 300 dpi)', ratio: [210, 297], final: [2480, 3508], dpi: 300, trimMm: [210, 297], note: '2480×3508 · use Print PDF for 3 mm bleed and crop marks' },
  { id: 'print-a3', group: 'Print', label: 'Print A3 (297×420 mm, 300 dpi)', ratio: [297, 420], final: [3508, 4961], dpi: 300, trimMm: [297, 420], note: '3508×4961 (17 MP, slow on weak computers) · use Print PDF for bleed and crop marks' },
  { id: 'print-letter', group: 'Print', label: 'Print US Letter (8.5×11 in, 300 dpi)', ratio: [85, 110], final: [2550, 3300], dpi: 300, trimMm: [215.9, 279.4], note: '2550×3300 · use Print PDF for bleed and crop marks' },
  { id: 'ig-square', group: 'Social', label: 'Instagram / Facebook post', ratio: [1, 1], final: [1080, 1080], note: '1080×1080' },
  { id: 'ig-portrait', group: 'Social', label: 'Instagram portrait post', ratio: [4, 5], final: [1080, 1350], note: '1080×1350' },
  { id: 'story', group: 'Social', label: 'Story / Reel / TikTok', ratio: [9, 16], final: [1080, 1920], note: '1080×1920 · keep text away from the top and bottom 250 px' },
  { id: 'pinterest', group: 'Social', label: 'Pinterest pin', ratio: [2, 3], final: [1000, 1500], note: '1000×1500' },
  { id: 'og', group: 'Social', label: 'Link preview / OpenGraph', ratio: [1200, 630], final: [1200, 630], note: '1200×630' },
  { id: 'x-header', group: 'Banner', label: 'X (Twitter) header', ratio: [3, 1], final: [1500, 500], note: '1500×500' },
  { id: 'fb-cover', group: 'Banner', label: 'Facebook cover', ratio: [205, 78], final: [1640, 624], note: '1640×624' },
  { id: 'li-banner', group: 'Banner', label: 'LinkedIn banner', ratio: [4, 1], final: [1584, 396], note: '1584×396' },
];

export const DEFAULT_FORMAT = 'yt-thumb';
export const getFormat = (id: string): FormatPreset => FORMATS.find(f => f.id === id) || FORMATS[0];

/**
 * Picks a generation size (multiples of 64, as the engine requires) whose shape is as close as possible to
 * the requested ratio while staying near `base`×`base` pixels. The result is cropped (cover) to the final size.
 */
export function bestGenSize(ratioW: number, ratioH: number, base: number): { width: number; height: number } {
  const target = ratioW / ratioH;
  const budget = base * base;
  let best = { width: 1024, height: 1024 };
  let bestScore = Infinity;
  for (let w = 256; w <= 2048; w += 64) {
    const ideal = w / target;
    for (const h of new Set([Math.floor(ideal / 64) * 64, Math.ceil(ideal / 64) * 64])) {
      if (h < 256 || h > 2048) continue;
      const shape = Math.abs(Math.log(w / h / target));
      const size = Math.abs(Math.log((w * h) / budget));
      const score = shape * 4 + size;
      if (score < bestScore) { bestScore = score; best = { width: w, height: h }; }
    }
  }
  return best;
}
