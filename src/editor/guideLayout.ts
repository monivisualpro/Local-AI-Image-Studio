export interface Guide { axis: 'h' | 'v'; pos: number }
export interface GuideLayoutSpec { columns: number; rows: number; gutter: number; margin: number; w: number; h: number }
/** Guides for a column/row layout: a margin on all four sides and a gutter between cells (a gutter makes two guides, one at each edge). */
export function guideLayout(s: GuideLayoutSpec): Guide[] {
  const out: Guide[] = [], m = Math.max(0, s.margin), g = Math.max(0, s.gutter);
  const axis = (n: number, len: number, a: 'h' | 'v') => {
    if (m > 0) { out.push({ axis: a, pos: m }, { axis: a, pos: len - m }); }
    const cols = Math.max(0, Math.floor(n)); if (cols < 2) return;
    const inner = len - 2 * m, cell = (inner - g * (cols - 1)) / cols; if (cell <= 0) return;
    for (let i = 1; i < cols; i++) { const edge = m + i * cell + (i - 1) * g; out.push({ axis: a, pos: round(edge) }); if (g > 0) out.push({ axis: a, pos: round(edge + g) }); }
  };
  axis(s.columns, s.w, 'v'); axis(s.rows, s.h, 'h');
  return out.filter(x => x.pos > 0 && x.pos < (x.axis === 'v' ? s.w : s.h));
}
const round = (n: number) => Math.round(n * 100) / 100;
/** Four guides along the edges of a rectangle. */
export function guidesFromRect(r: { x: number; y: number; w: number; h: number }): Guide[] {
  const q = (n: number) => Math.round(n * 100) / 100; return [{ axis: 'v', pos: q(r.x) }, { axis: 'v', pos: q(r.x + r.w) }, { axis: 'h', pos: q(r.y) }, { axis: 'h', pos: q(r.y + r.h) }];
}
/** Adds guides, skipping ones that already exist at the same place. */
export function mergeGuides(list: Guide[], add: Guide[]): Guide[] {
  const out = [...list]; for (const g of add) if (!out.some(x => x.axis === g.axis && Math.abs(x.pos - g.pos) < 0.01)) out.push(g); return out;
}
