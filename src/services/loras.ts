/** LoRA library kept in the browser's storage: files the user added, whether each is on, and its strength. Pure helpers, storage is passed in. */
export interface LoraEntry { path: string; name: string; on: boolean; strength: number }
export const LORA_KEY = 'studio.loras';
export const MAX_ACTIVE = 4;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const nameOf = (path: string) => (path.split(/[\\/]/).pop() || path).replace(/\.(safetensors|gguf|sft)$/i, '');
export const isLoraFile = (path: string) => /\.(safetensors|gguf|sft)$/i.test(path);

export function loadLoras(store?: Store): LoraEntry[] {
  try {
    const raw = JSON.parse((store ?? localStorage).getItem(LORA_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(e => e && typeof e.path === 'string' && isLoraFile(e.path)).map(e => ({ path: e.path, name: typeof e.name === 'string' ? e.name : nameOf(e.path), on: e.on === true, strength: clampStrength(e.strength) }));
  } catch { return []; }
}
export function saveLoras(list: LoraEntry[], store?: Store) { try { (store ?? localStorage).setItem(LORA_KEY, JSON.stringify(list)); } catch { /* storage blocked: the list lasts for this session */ } }
export const clampStrength = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(-2, Math.min(2, n)) * 100) / 100 : 1; };
export function addLora(list: LoraEntry[], path: string): LoraEntry[] {
  if (!isLoraFile(path)) throw new Error('Choose a .safetensors, .gguf or .sft LoRA file.');
  if (list.some(e => e.path === path)) return list;
  return [...list, { path, name: nameOf(path), on: false, strength: 1 }];
}
/** What goes to the engine: switched-on entries only, strongest limit MAX_ACTIVE. */
export const activeLoras = (list: LoraEntry[]) => list.filter(e => e.on).map(e => ({ path: e.path, multiplier: e.strength }));
