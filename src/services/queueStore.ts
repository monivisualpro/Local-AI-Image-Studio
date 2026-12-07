/** Keeps the waiting queue between sessions, pictures included. Pictures are too large for browser local storage, so the browser's IndexedDB is used;
 *  without it (blocked, private window) the app falls back to the picture-less copy in local storage. */
import { QUEUE_KEY, restoreQueue, serializeQueue, type QueueState } from './genQueue.ts';

export interface KV { get(key: string): Promise<string | null | undefined>; set(key: string, value: string): Promise<void> }

export async function saveQueueTo(kv: KV, q: QueueState): Promise<void> { await kv.set(QUEUE_KEY, serializeQueue(q, { pictures: true }).json); }
export async function loadQueueFrom(kv: KV): Promise<QueueState> { return restoreQueue((await kv.get(QUEUE_KEY)) ?? null); }

/** IndexedDB key-value store (one object store); null when IndexedDB is not usable. */
export function idbKV(name = 'studio-queue'): KV | null {
  if (typeof indexedDB === 'undefined') return null;
  const open = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    try { return await new Promise<T>((res, rej) => { const r = f(db.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } finally { db.close(); }
  };
  return { get: k => run<string | undefined>('readonly', s => s.get(k) as IDBRequest<string | undefined>), set: async (k, v) => { await run('readwrite', s => s.put(v, k)); } };
}

/** Small preview of a data-URL picture (longest side `px`), as a JPEG data URL; '' when the picture cannot be decoded. */
export async function makeThumb(dataUrl: string, px = 48): Promise<string> {
  try {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const f = px / Math.max(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7);
  } catch { return ''; }
}
