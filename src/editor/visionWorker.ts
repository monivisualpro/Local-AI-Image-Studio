/// <reference lib="webworker" />
/** Runs the ONNX models off the main thread so the window stays responsive. */
import * as ort from 'onnxruntime-web/wasm';
import { RemoverEngine, REMOVER_SPECS, SamEngine, type Rgba } from './segmentation';

let sam: SamEngine | null = null;
const removers = new Map<string, RemoverEngine>();
const post = (msg: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer);
const dummy = (w: number, h: number): Rgba => ({ data: new Uint8Array(0), width: w, height: h });

self.onmessage = async (e: MessageEvent) => {
  const m = e.data as { id: number; op: string; [k: string]: unknown };
  try {
    switch (m.op) {
      case 'init':
        ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
        ort.env.wasm.wasmPaths = { wasm: m.wasmUrl as string } as never;
        post({ id: m.id, ok: true }); break;
      case 'loadSam':
        sam = new SamEngine(ort as never); await sam.load(m.enc as Uint8Array, m.dec as Uint8Array, { executionProviders: ['wasm'] });
        post({ id: m.id, ok: true }); break;
      case 'embed':
        if (!sam) throw new Error('The selection model is not loaded.');
        await sam.embed({ data: new Uint8ClampedArray(m.data as ArrayBuffer), width: m.width as number, height: m.height as number }, m.key as string);
        post({ id: m.id, ok: true }); break;
      case 'segment': {
        if (!sam) throw new Error('The selection model is not loaded.');
        const r = await sam.segment(dummy(m.width as number, m.height as number), m.prompt as never);
        post({ id: m.id, ok: true, w: r.mask.w, h: r.mask.h, data: r.mask.data.buffer, score: r.score }, [r.mask.data.buffer]); break;
      }
      case 'loadRemover': {
        const spec = REMOVER_SPECS[m.model as string]; if (!spec) throw new Error('Unknown background-removal model.');
        const r = new RemoverEngine(ort as never, spec); await r.load(m.bytes as Uint8Array, { executionProviders: ['wasm'] }); removers.set(m.model as string, r);
        post({ id: m.id, ok: true }); break;
      }
      case 'matte': {
        const r = removers.get(m.model as string); if (!r) throw new Error('The background-removal model is not loaded.');
        const mask = await r.matte({ data: new Uint8ClampedArray(m.data as ArrayBuffer), width: m.width as number, height: m.height as number });
        post({ id: m.id, ok: true, w: mask.w, h: mask.h, data: mask.data.buffer }, [mask.data.buffer]); break;
      }
      case 'dispose': sam?.dispose(); sam = null; removers.forEach(r => r.dispose()); removers.clear(); post({ id: m.id, ok: true }); break;
      default: throw new Error(`Unknown operation ${m.op}`);
    }
  } catch (err) { post({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) }); }
};
