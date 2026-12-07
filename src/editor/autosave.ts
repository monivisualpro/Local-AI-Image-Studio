/** Recovery copy: while the picture has unsaved changes, a copy of the project is kept on this computer so work survives a crash. */
export interface Snapshot { name: string; time: number; json: string }
export const AUTOSAVE_CHOICES: [number, string][] = [[0, 'Off'], [1, 'Every minute'], [5, 'Every 5 minutes'], [10, 'Every 10 minutes'], [30, 'Every 30 minutes']];
export const DEFAULT_AUTOSAVE_MIN = 5;
export function cleanMinutes(v: unknown): number { return typeof v === 'number' && AUTOSAVE_CHOICES.some(c => c[0] === v) ? v : DEFAULT_AUTOSAVE_MIN; }
/** True when there are unsaved changes and the chosen time has passed since the last recovery copy. */
export function dueForSave(dirty: boolean, lastAt: number, now: number, minutes: number): boolean { return dirty && minutes > 0 && now - lastAt >= minutes * 60_000; }
/** "5 minutes ago" style text for the recovery question. */
export function ago(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 1) return 'less than a minute ago'; if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60); return h < 48 ? `${h} hour${h === 1 ? '' : 's'} ago` : `${Math.round(h / 24)} days ago`;
}
export function validSnapshot(s: unknown): s is Snapshot {
  const o = s as Snapshot | null; return !!o && typeof o.json === 'string' && o.json.length > 2 && typeof o.name === 'string' && typeof o.time === 'number' && Number.isFinite(o.time);
}

const DB = 'lais-recovery', STORE = 'snap', KEY = 'current';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => { const t = db.transaction(STORE, mode), q = f(t.objectStore(STORE)); t.oncomplete = () => { db.close(); res(q.result); }; t.onerror = () => { db.close(); rej(t.error); }; });
}
export async function putSnapshot(s: Snapshot): Promise<void> { await tx('readwrite', st => st.put(s, KEY)); }
export async function getSnapshot(): Promise<Snapshot | null> { try { const s = await tx<unknown>('readonly', st => st.get(KEY)); return validSnapshot(s) ? s : null; } catch { return null; } }
export async function clearSnapshot(): Promise<void> { try { await tx('readwrite', st => st.delete(KEY)); } catch { /* storage blocked */ } }
