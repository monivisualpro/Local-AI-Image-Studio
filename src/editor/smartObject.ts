/** Smart objects: a layer keeps its original pixels (or a whole mini-document) and the resampling transforms done to it as a list,
 *  so the contents can be edited or replaced and the same transforms are applied again. Pure ops + a source registry; unit tested. */
import type { Img } from './filters.ts';
import { skew, distort, perspective, warp, quadTransform, type Quad } from './transformOps.ts';
import { puppetWarp, type Pin } from './puppet.ts';
import { contentAwareScale } from './seamCarve.ts';

export type SoOp =
  | { k: 'skew'; h: number; v: number } | { k: 'distort'; off: number[] } | { k: 'perspective'; h: number; v: number } | { k: 'warp'; s: number; b: number }
  | { k: 'quad'; q: { x: number; y: number }[] } | { k: 'puppet'; pins: Pin[]; rigid: boolean } | { k: 'cas'; w: number; h: number; amount: number };
/** Stored in the layer meta (plain JSON). `src` is an id in the source registry; sources are never changed, only replaced by a new id. */
export interface SoMeta { src: string; name: string; ops: SoOp[]; w: number; h: number; hasDoc: boolean; /** how far the recorded transforms moved the canvas centre, in layer pixels (so Reset Transform can put it back) */ shx?: number; shy?: number }
export interface SoSource { canvas: HTMLCanvasElement; /** a serialized project (multi-layer contents) when the object was made from several layers or a group */ docJson?: string }

const reg = new Map<string, SoSource>();
let seq = 0;
export const newSourceId = () => `so${Date.now().toString(36)}${(++seq).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
export function registerSource(s: SoSource, id = newSourceId()): string { reg.set(id, s); return id; }
export const getSource = (id: string): SoSource | undefined => reg.get(id);
export const hasSource = (id: string) => reg.has(id);

/** One op on a picture. Pure; throws a readable message when an op cannot be applied. */
export function applyOp(img: Img, op: SoOp): Img {
  switch (op.k) {
    case 'skew': return skew(img, op.h, op.v).img;
    case 'distort': return distort(img, op.off).img;
    case 'perspective': return perspective(img, op.h, op.v).img;
    case 'warp': return warp(img, op.s, op.b).img;
    case 'quad': return quadTransform(img, op.q as Quad).img;
    case 'puppet': return puppetWarp(img, op.pins, { rigid: op.rigid }).img;
    case 'cas': return contentAwareScale(img, op.w, op.h, { amount: op.amount / 100 });
  }
}
export function replayOps(img: Img, ops: SoOp[]): Img { let cur = img; for (const o of ops) cur = applyOp(cur, o); return cur; }

/** Plain (contain) fit of a new picture into w x h on a transparent canvas: used by Replace Contents so the layer geometry stays identical. */
export function fitInto(img: Img, w: number, h: number): Img {
  const k = Math.min(w / img.width, h / img.height), nw = Math.max(1, Math.round(img.width * k)), nh = Math.max(1, Math.round(img.height * k));
  const out = new Uint8ClampedArray(w * h * 4), ox = Math.floor((w - nw) / 2), oy = Math.floor((h - nh) / 2);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const fx = Math.min(img.width - 1, Math.max(0, (x + 0.5) / k - 0.5)), fy = Math.min(img.height - 1, Math.max(0, (y + 0.5) / k - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(img.width - 1, x0 + 1), y1 = Math.min(img.height - 1, y0 + 1), tx = fx - x0, ty = fy - y0, o = ((y + oy) * w + x + ox) * 4;
    for (let c = 0; c < 4; c++) {
      const a = img.data[(y0 * img.width + x0) * 4 + c], b = img.data[(y0 * img.width + x1) * 4 + c], cc = img.data[(y1 * img.width + x0) * 4 + c], d = img.data[(y1 * img.width + x1) * 4 + c];
      out[o + c] = (a * (1 - tx) + b * tx) * (1 - ty) + (cc * (1 - tx) + d * tx) * ty;
    }
  }
  return { data: out, width: w, height: h };
}
const OPK = new Set(['skew', 'distort', 'perspective', 'warp', 'quad', 'puppet', 'cas']);
/** Drops anything unrecognised from a loaded file so a damaged entry cannot break the layer. */
export function cleanOps(raw: unknown): SoOp[] { return Array.isArray(raw) ? (raw.filter(o => o && typeof o === 'object' && OPK.has((o as { k: string }).k)) as SoOp[]) : []; }
