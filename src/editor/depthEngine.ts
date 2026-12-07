/**
 * Runs Depth Anything V2 (ONNX) inside the app window with ONNX Runtime Web on the CPU (WebAssembly).
 * WebGPU is not enabled in this build, so there is no GPU option; the panel says so instead of pretending.
 * The model file is loaded lazily on first use and kept until releaseDepth().
 */
import { loadOrt, fetchModel } from './vision';
import { makeDepthMap, planInput, resizeMap, toTensor, type DepthMap } from './depth';

export const DEPTH_MODEL_ID = 'depth-anything-v2-small';
export const DEPTH_FILE = 'depth_anything_v2_small.onnx';
export const DEPTH_RESOLUTIONS = [{ v: 252, label: 'Fast (252 px)' }, { v: 392, label: 'Balanced (392 px)' }, { v: 518, label: 'Standard (518 px, model default)' }, { v: 700, label: 'Detailed (700 px, slower)' }, { v: 1022, label: 'Very detailed (1022 px, slow, lots of memory)' }] as const;

interface Sess { inputNames: string[]; outputNames: string[]; run(f: Record<string, unknown>): Promise<Record<string, { data: Float32Array; dims: number[] }>> }
let sess: Sess | null = null, loading: Promise<Sess> | null = null;

export interface DepthRunOpts { resolution: number; onStage?: (s: string, pct: number) => void; cancelled?: () => boolean }
export class DepthCancelled extends Error { constructor() { super('Depth estimation cancelled.'); } }

async function session(onStage?: (s: string, pct: number) => void): Promise<Sess> {
  if (sess) return sess;
  if (!loading) loading = (async () => {
    onStage?.('Loading the depth model…', 5);
    const ort = await loadOrt(), bytes = await fetchModel(DEPTH_FILE);
    try { const s = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }) as unknown as Sess; sess = s; return s; }
    catch (e) { throw new Error(`The depth model file could not be loaded: ${e instanceof Error ? e.message : String(e)}. It may be damaged or not a Depth Anything ONNX export. Remove it in Models and import it again.`); }
  })().finally(() => { loading = null; });
  return loading;
}

/** Loads the file and checks that its inputs and outputs look like a Depth Anything V2 export. Returns facts to show the user. */
export async function validateDepthModel(): Promise<{ input: string; output: string; inputDims: (number | string)[] }> {
  sess = null; const s = await session();
  const meta = (s as unknown as { inputMetadata?: Record<string, { dimensions?: (number | string)[] }> }).inputMetadata;
  const name = s.inputNames[0], dims = meta?.[name]?.dimensions ?? [];
  if (dims.length && (dims.length !== 4 || (typeof dims[1] === 'number' && dims[1] !== 3))) throw new Error(`This model expects an input shaped [${dims.join(', ')}], not a 3-channel image [1, 3, H, W]. It is not a Depth Anything image model.`);
  return { input: name, output: s.outputNames[0], inputDims: dims };
}

export async function estimateDepth(img: { data: Uint8ClampedArray; width: number; height: number }, o: DepthRunOpts): Promise<DepthMap> {
  const stop = () => { if (o.cancelled?.()) throw new DepthCancelled(); };
  const s = await session(o.onStage); stop();
  const plan = planInput(img.width, img.height, o.resolution);
  o.onStage?.('Preparing the picture…', 20);
  const src = document.createElement('canvas'); src.width = img.width; src.height = img.height;
  src.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const rs = document.createElement('canvas'); rs.width = plan.w; rs.height = plan.h;
  const rc = rs.getContext('2d')!; rc.imageSmoothingEnabled = true; rc.imageSmoothingQuality = 'high'; rc.drawImage(src, 0, 0, plan.w, plan.h);
  const px = rc.getImageData(0, 0, plan.w, plan.h), tensor = toTensor(px.data, plan.w, plan.h);
  stop(); o.onStage?.('Estimating depth (this runs on your CPU)…', 35);
  const ort = await loadOrt();
  let out: Record<string, { data: Float32Array; dims: number[] }>;
  try { out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, plan.h, plan.w]) }); }
  catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/memory|alloc|bad_alloc|out of/i.test(m)) throw new Error(`Not enough memory for ${plan.w}×${plan.h}. Pick a lower resolution (Fast or Balanced) and try again. (${m})`);
    throw new Error(`Depth estimation failed: ${m}`);
  }
  stop(); o.onStage?.('Resizing the result to the picture…', 85);
  const t = out[s.outputNames[0]], d = t.dims, oh = d[d.length - 2], ow = d[d.length - 1];
  if (!(oh > 0 && ow > 0) || t.data.length !== oh * ow) throw new Error(`Unexpected model output shape [${d.join(', ')}].`);
  const raw = resizeMap(new Float32Array(t.data), ow, oh, img.width, img.height);
  return makeDepthMap(raw, img.width, img.height);
}

export function releaseDepth() { sess = null; }
