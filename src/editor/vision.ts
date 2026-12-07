/** Loads ONNX Runtime and the downloaded selection / background models inside the app window. Everything stays on this computer. */
import { type Mask } from './pixels';
import { RemoverEngine, REMOVER_SPECS, SamEngine, type Rgba, type SamPrompt } from './segmentation';

type Ort = typeof import('onnxruntime-web/wasm');
const g = () => window as unknown as { __visionBase?: string; __ortBase?: string; __noVisionWorker?: boolean };
export const visionBase = () => g().__visionBase || 'studio://vision/';
const wasmUrl = () => `${g().__ortBase || 'studio://ort/'}ort-wasm-simd-threaded.wasm`;

/** What the editor needs from a selection model, whether it runs in a worker or on the main thread. */
export interface SamLike { embed(img: Rgba, key: string): Promise<void>; segment(img: Rgba, p: SamPrompt): Promise<{ mask: Mask; score: number }> }
export interface RemoverLike { matte(img: Rgba): Promise<Mask> }

let ortP: Promise<Ort> | null = null;
export function loadOrt(): Promise<Ort> {
  if (!ortP) ortP = import('onnxruntime-web/wasm').then(o => { o.env.wasm.numThreads = 1; o.env.wasm.proxy = false; o.env.wasm.wasmPaths = { wasm: wasmUrl() } as never; return o; });
  return ortP;
}

export async function fetchModel(name: string): Promise<Uint8Array> {
  let r: Response;
  try { r = await fetch(`${visionBase()}${name}`, { cache: 'no-store' }); }
  catch (e) { throw new Error(`The model file ${name} could not be opened (${e instanceof Error ? e.message : 'network error'}). It is stored in your models folder under _vision. Press Delete, then download it again in Models ▸ Editor AI helpers.`); }
  if (!r.ok) throw new Error(`The model file ${name} was not found in your models folder (_vision), HTTP ${r.status}. If you moved the models folder, point Models ▸ Environment back to it; otherwise delete and download it again in Models ▸ Editor AI helpers.`);
  return new Uint8Array(await r.arrayBuffer());
}

/* ----------------------------------------------------------- worker RPC */
let worker: Worker | null = null, workerDead = false, seq = 0;
const pending = new Map<number, { res: (v: Record<string, unknown>) => void; rej: (e: Error) => void }>();
function getWorker(): Worker | null {
  if (workerDead || g().__noVisionWorker) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./visionWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const p = pending.get(e.data.id); if (!p) return; pending.delete(e.data.id); if (e.data.ok) p.res(e.data); else p.rej(new Error(e.data.error)); };
    worker.onerror = ev => { workerDead = true; worker = null; const err = new Error(`Model worker failed: ${ev.message || 'unknown error'}`); pending.forEach(p => p.rej(Object.assign(err, { workerFailure: true }))); pending.clear(); };
    return worker;
  } catch { workerDead = true; return null; }
}
const call = (w: Worker, msg: Record<string, unknown>, transfer: Transferable[] = []) => new Promise<Record<string, unknown>>((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); w.postMessage({ ...msg, id }, transfer); });
let initialised = false;
async function workerReady(w: Worker) { if (!initialised) { await call(w, { op: 'init', wasmUrl: wasmUrl() }); initialised = true; } }
const copyPixels = (img: Rgba) => { const b = new Uint8ClampedArray(img.data).buffer; return b; };
const maskOf = (r: Record<string, unknown>): Mask => ({ w: r.w as number, h: r.h as number, data: new Uint8ClampedArray(r.data as ArrayBuffer) });

/* -------------------------------------------------------------- SAM */
let sam: SamLike | null = null;
export async function getSam(onStage?: (s: string) => void): Promise<SamLike> {
  if (sam) return sam;
  onStage?.('Loading the selection model…');
  const [enc, dec] = [await fetchModel('vit_b-encoder-quant.onnx'), await fetchModel('vit_b-decoder-quant.onnx')];
  const w = getWorker();
  if (w) {
    try {
      await workerReady(w); await call(w, { op: 'loadSam', enc, dec }, [enc.buffer, dec.buffer]);
      sam = {
        embed: async (img, key) => { await call(w, { op: 'embed', data: copyPixels(img), width: img.width, height: img.height, key }); },
        segment: async (img, prompt) => { const r = await call(w, { op: 'segment', width: img.width, height: img.height, prompt }); return { mask: maskOf(r), score: r.score as number }; },
      };
      return sam;
    } catch (e) { if (!(e as { workerFailure?: boolean }).workerFailure && !workerDead) throw e; console.warn('Vision worker unavailable; running on the main thread.', e); workerDead = true; worker = null; return getSamLocal(); }
  }
  return getSamLocal();
}
async function getSamLocal(): Promise<SamLike> {
  const ort = await loadOrt(); const e = new SamEngine(ort as never);
  await e.load(await fetchModel('vit_b-encoder-quant.onnx'), await fetchModel('vit_b-decoder-quant.onnx'), { executionProviders: ['wasm'] });
  sam = e; return e;
}

/* ---------------------------------------------------------- remover */
const removers = new Map<string, RemoverLike>();
export async function getRemover(id: string, onStage?: (s: string) => void): Promise<RemoverLike> {
  const hit = removers.get(id); if (hit) return hit;
  if (!REMOVER_SPECS[id]) throw new Error('Unknown background-removal model.');
  onStage?.('Loading the background-removal model…');
  const bytes = await fetchModel(`${id}.onnx`), w = getWorker();
  if (w) {
    try {
      await workerReady(w); await call(w, { op: 'loadRemover', model: id, bytes }, [bytes.buffer]);
      const r: RemoverLike = { matte: async img => maskOf(await call(w, { op: 'matte', model: id, data: copyPixels(img), width: img.width, height: img.height })) };
      removers.set(id, r); return r;
    } catch (e) { if (!(e as { workerFailure?: boolean }).workerFailure && !workerDead) throw e; console.warn('Vision worker unavailable; running on the main thread.', e); workerDead = true; worker = null; return getRemoverLocal(id); }
  }
  return getRemoverLocal(id);
}
async function getRemoverLocal(id: string): Promise<RemoverLike> {
  const ort = await loadOrt(); const e = new RemoverEngine(ort as never, REMOVER_SPECS[id]);
  await e.load(await fetchModel(`${id}.onnx`), { executionProviders: ['wasm'] });
  removers.set(id, e); return e;
}
export function releaseVision() { sam = null; removers.clear(); if (worker) void call(worker, { op: 'dispose' }).catch(() => undefined); }
