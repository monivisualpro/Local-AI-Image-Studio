/**
 * Selection + background-removal models, run locally with ONNX Runtime (nothing is uploaded).
 *   - SAM ViT-B (encoder + decoder): click / box -> object mask
 *   - U²-Net-P or IS-Net: whole-picture "remove background" matte
 * Pre/post-processing is plain typed-array maths and the ORT module is injected, so it can be tested in Node.
 */
import { type Mask, newMask } from './pixels.ts';

export interface Rgba { data: Uint8ClampedArray | Uint8Array; width: number; height: number }
interface OrtLike { InferenceSession: { create(m: ArrayBuffer | Uint8Array, o?: Record<string, unknown>): Promise<SessionLike> }; Tensor: new (type: string, data: ArrayBufferView, dims: number[]) => unknown }
interface SessionLike { inputNames: string[]; outputNames: string[]; run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array | Uint8Array | Int32Array | BigInt64Array; dims: number[] }>> }

/** Bilinear resize of an RGBA image. */
export function resizeRGBA(src: Rgba, tw: number, th: number): Uint8ClampedArray {
  const { width: w, height: h, data } = src, out = new Uint8ClampedArray(tw * th * 4);
  const xr = w / tw, yr = h / th;
  for (let y = 0; y < th; y++) {
    const fy = Math.max(0, (y + 0.5) * yr - 0.5), y0 = Math.min(h - 1, Math.floor(fy)), y1 = Math.min(h - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < tw; x++) {
      const fx = Math.max(0, (x + 0.5) * xr - 0.5), x0 = Math.min(w - 1, Math.floor(fx)), x1 = Math.min(w - 1, x0 + 1), wx = fx - x0;
      for (let c = 0; c < 4; c++) {
        const a = data[(y0 * w + x0) * 4 + c], b = data[(y0 * w + x1) * 4 + c], d = data[(y1 * w + x0) * 4 + c], e = data[(y1 * w + x1) * 4 + c];
        out[(y * tw + x) * 4 + c] = (a * (1 - wx) + b * wx) * (1 - wy) + (d * (1 - wx) + e * wx) * wy;
      }
    }
  }
  return out;
}

/** Bilinear resize of a single-channel float map to a Mask (0..255). */
export function floatMapToMask(map: Float32Array, mw: number, mh: number, tw: number, th: number, lo = 0, hi = 1): Mask {
  const m = newMask(tw, th), span = hi - lo || 1;
  for (let y = 0; y < th; y++) {
    const fy = Math.min(mh - 1, Math.max(0, (y + 0.5) * (mh / th) - 0.5)), y0 = Math.floor(fy), y1 = Math.min(mh - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < tw; x++) {
      const fx = Math.min(mw - 1, Math.max(0, (x + 0.5) * (mw / tw) - 0.5)), x0 = Math.floor(fx), x1 = Math.min(mw - 1, x0 + 1), wx = fx - x0;
      const v = (map[y0 * mw + x0] * (1 - wx) + map[y0 * mw + x1] * wx) * (1 - wy) + (map[y1 * mw + x0] * (1 - wx) + map[y1 * mw + x1] * wx) * wy;
      m.data[y * tw + x] = Math.round(Math.max(0, Math.min(1, (v - lo) / span)) * 255);
    }
  }
  return m;
}

/* ------------------------------------------------------- background remover */

export interface RemoverSpec { id: string; size: number; mean: [number, number, number]; std: [number, number, number]; outIndex: number }
export const REMOVER_SPECS: Record<string, RemoverSpec> = {
  'u2netp': { id: 'u2netp', size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], outIndex: 0 },
  'isnet-general-use': { id: 'isnet-general-use', size: 1024, mean: [0.485, 0.456, 0.406], std: [1, 1, 1], outIndex: 0 },
};

export function prepareRemover(img: Rgba, spec: RemoverSpec): Float32Array {
  const px = resizeRGBA(img, spec.size, spec.size), n = spec.size * spec.size, t = new Float32Array(3 * n);
  let max = 1; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) if (px[i * 4 + c] > max) max = px[i * 4 + c];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) t[c * n + i] = (px[i * 4 + c] / max - spec.mean[c]) / spec.std[c];
  return t;
}
export function matteFromOutput(out: Float32Array, size: number, w: number, h: number): Mask {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < out.length; i++) { if (out[i] < lo) lo = out[i]; if (out[i] > hi) hi = out[i]; }
  return floatMapToMask(out, size, size, w, h, lo, hi);
}

/* ---------------------------------------------------------------------- SAM */

export const SAM_SIZE = 1024;
const SAM_MEAN = [123.675, 116.28, 103.53], SAM_STD = [58.395, 57.12, 57.375];

export function prepareSam(img: Rgba): { tensor: Float32Array; scale: number } {
  const scale = SAM_SIZE / Math.max(img.width, img.height);
  const tw = Math.max(1, Math.round(img.width * scale)), th = Math.max(1, Math.round(img.height * scale));
  const px = resizeRGBA(img, tw, th), plane = SAM_SIZE * SAM_SIZE, t = new Float32Array(3 * plane);   // zero = padded (after normalisation of mean)
  for (let y = 0; y < SAM_SIZE; y++) for (let x = 0; x < SAM_SIZE; x++) {
    const i = y * SAM_SIZE + x, inside = x < tw && y < th;
    for (let c = 0; c < 3; c++) t[c * plane + i] = inside ? (px[(y * tw + x) * 4 + c] - SAM_MEAN[c]) / SAM_STD[c] : 0;
  }
  return { tensor: t, scale };
}

export interface SamPrompt { points: { x: number; y: number; fg: boolean }[]; box?: { x0: number; y0: number; x1: number; y1: number } }

export function samPromptTensors(p: SamPrompt, scale: number): { coords: Float32Array; labels: Float32Array; n: number } {
  const c: number[] = [], l: number[] = [];
  if (p.box) { c.push(p.box.x0 * scale, p.box.y0 * scale, p.box.x1 * scale, p.box.y1 * scale); l.push(2, 3); }
  for (const pt of p.points) { c.push(pt.x * scale, pt.y * scale); l.push(pt.fg ? 1 : 0); }
  if (!p.box) { c.push(0, 0); l.push(-1); }                       // padding point required when there is no box
  return { coords: Float32Array.from(c), labels: Float32Array.from(l), n: l.length };
}

/** Maps the decoder's 256x256 logits (they cover the padded 1024x1024 model frame) onto a picture of w x h pixels. */
export function maskFromLowRes(low: Float32Array, scale: number, w: number, h: number): Mask {
  const m = newMask(w, h), G = 256, f = G / SAM_SIZE;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(G - 1, Math.max(0, (y + 0.5) * scale * f - 0.5)), y0 = Math.floor(fy), y1 = Math.min(G - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(G - 1, Math.max(0, (x + 0.5) * scale * f - 0.5)), x0 = Math.floor(fx), x1 = Math.min(G - 1, x0 + 1), wx = fx - x0;
      const v = (low[y0 * G + x0] * (1 - wx) + low[y0 * G + x1] * wx) * (1 - wy) + (low[y1 * G + x0] * (1 - wx) + low[y1 * G + x1] * wx) * wy;
      m.data[y * w + x] = v > 0 ? 255 : 0;
    }
  }
  return m;
}

export class SamEngine {
  private enc: SessionLike | null = null; private dec: SessionLike | null = null;
  private emb: { key: string; data: Float32Array; dims: number[]; scale: number } | null = null;
  private ort: OrtLike;
  constructor(ort: OrtLike) { this.ort = ort; }
  async load(encoder: ArrayBuffer | Uint8Array, decoder: ArrayBuffer | Uint8Array, opts: Record<string, unknown>) {
    this.enc = await this.ort.InferenceSession.create(encoder, opts);
    this.dec = await this.ort.InferenceSession.create(decoder, opts);
  }
  get ready() { return Boolean(this.enc && this.dec); }
  /** Runs the (slow) image encoder once per picture. `key` identifies the picture so repeated clicks are instant. */
  async embed(img: Rgba, key: string) {
    if (!this.enc) throw new Error('The selection model is not loaded.');
    if (this.emb && this.emb.key === key) return;
    const { tensor, scale } = prepareSam(img);
    const out = await this.enc.run({ [this.enc.inputNames[0]]: new this.ort.Tensor('float32', tensor, [1, 3, SAM_SIZE, SAM_SIZE]) });
    const e = out[this.enc.outputNames[0]];
    this.emb = { key, data: e.data as Float32Array, dims: e.dims, scale };
  }
  async segment(img: Rgba, prompt: SamPrompt, prev?: Float32Array): Promise<{ mask: Mask; score: number; lowRes: Float32Array }> {
    if (!this.dec || !this.emb) throw new Error('Run embed() first.');
    const { coords, labels, n } = samPromptTensors(prompt, this.emb.scale), T = this.ort.Tensor;
    const out = await this.dec.run({
      image_embeddings: new T('float32', this.emb.data, this.emb.dims),
      point_coords: new T('float32', coords, [1, n, 2]),
      point_labels: new T('float32', labels, [1, n]),
      mask_input: new T('float32', prev || new Float32Array(256 * 256), [1, 1, 256, 256]),
      has_mask_input: new T('float32', Float32Array.of(prev ? 1 : 0), [1]),
      orig_im_size: new T('float32', Float32Array.of(128, 128), [2]),   // output unused (see below); small = cheap
    });
    // The decoder's own `masks` output is NOT used: this ONNX export crops the mask to a fixed 684-row region, which squashed and
    // shifted selections on every picture whose shape is not exactly that of the export's sample image. The raw 256x256 logits
    // (`low_res_masks`) cover the whole 1024x1024 model frame, so we map them back to the picture ourselves.
    const ious = out.iou_predictions.data as Float32Array, k = ious.length;
    let best = 0; for (let i = 1; i < k; i++) if (ious[i] > ious[best]) best = i;
    const low = (out.low_res_masks.data as Float32Array).slice(best * 65536, (best + 1) * 65536);
    return { mask: maskFromLowRes(low, this.emb.scale, img.width, img.height), score: ious[best], lowRes: low };
  }
  dispose() { this.enc = null; this.dec = null; this.emb = null; }
}

export class RemoverEngine {
  private s: SessionLike | null = null;
  private ort: OrtLike;
  readonly spec: RemoverSpec;
  constructor(ort: OrtLike, spec: RemoverSpec) { this.ort = ort; this.spec = spec; }
  async load(model: ArrayBuffer | Uint8Array, opts: Record<string, unknown>) { this.s = await this.ort.InferenceSession.create(model, opts); }
  get ready() { return Boolean(this.s); }
  async matte(img: Rgba): Promise<Mask> {
    if (!this.s) throw new Error('The background-removal model is not loaded.');
    const t = prepareRemover(img, this.spec);
    const out = await this.s.run({ [this.s.inputNames[0]]: new this.ort.Tensor('float32', t, [1, 3, this.spec.size, this.spec.size]) });
    return matteFromOutput(out[this.s.outputNames[this.spec.outIndex]].data as Float32Array, this.spec.size, img.width, img.height);
  }
  dispose() { this.s = null; }
}
