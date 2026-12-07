import { cleanMinutes, DEFAULT_AUTOSAVE_MIN } from './autosave.ts';
import { cleanPpi, cleanUnit, type RulerUnit } from './units.ts';
/** Saved editor preferences (this app only, in local storage). Every field here is applied by the canvas drawing code. */
export interface Prefs { gridSpacing: number; gridColor: string; guideColor: string; checkerSize: number; checkerLight: string; checkerDark: string; cursor: 'outline' | 'cross' | 'both'; rulerUnit: RulerUnit; docPpi: number; autosaveMin: number; penGamma: number; penFloor: number; penEraserEnd: boolean }
export const PREF_DEFAULTS: Prefs = { gridSpacing: 0, gridColor: '#36C8FF', guideColor: '#36C8FF', checkerSize: 12, checkerLight: '#c9ced8', checkerDark: '#9aa1b0', cursor: 'outline', rulerUnit: 'px', docPpi: 300, autosaveMin: DEFAULT_AUTOSAVE_MIN, penGamma: 100, penFloor: 0, penEraserEnd: true };
export const COLOR_CHOICES: [string, string][] = [['#36C8FF', 'Cyan'], ['#247BFF', 'Blue'], ['#FF4D6D', 'Red'], ['#FFC53D', 'Yellow'], ['#3DD68C', 'Green'], ['#FF8A3D', 'Orange'], ['#FFFFFF', 'White'], ['#000000', 'Black']];
export const CHECKER_THEMES: [string, string, [string, string]][] = [['light', 'Light', ['#c9ced8', '#9aa1b0']], ['medium', 'Medium', ['#8c93a3', '#6d7485']], ['dark', 'Dark', ['#3a4152', '#242a38']], ['white', 'White and grey', ['#ffffff', '#cccccc']]];
const KEY = 'editorPrefs';
const hex = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
export function cleanPrefs(raw: unknown): Prefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, D = PREF_DEFAULTS;
  return { gridSpacing: num(o.gridSpacing, D.gridSpacing, 0, 1000), gridColor: hex(o.gridColor, D.gridColor), guideColor: hex(o.guideColor, D.guideColor), checkerSize: num(o.checkerSize, D.checkerSize, 4, 48), checkerLight: hex(o.checkerLight, D.checkerLight), checkerDark: hex(o.checkerDark, D.checkerDark), cursor: o.cursor === 'cross' || o.cursor === 'both' ? o.cursor : 'outline', rulerUnit: cleanUnit(o.rulerUnit), docPpi: cleanPpi(o.docPpi), autosaveMin: cleanMinutes(o.autosaveMin), penGamma: num(o.penGamma, D.penGamma, 30, 300), penFloor: num(o.penFloor, D.penFloor, 0, 50), penEraserEnd: typeof o.penEraserEnd === 'boolean' ? o.penEraserEnd : D.penEraserEnd };
}
let cache: Prefs | null = null;
export function getPrefs(): Prefs { if (cache) return cache; try { cache = cleanPrefs(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { cache = { ...PREF_DEFAULTS }; } return cache; }
export function setPrefs(p: Partial<Prefs>): Prefs { cache = cleanPrefs({ ...getPrefs(), ...p }); try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* storage blocked: applies until the app closes */ } return cache; }
export function resetPrefs() { cache = { ...PREF_DEFAULTS }; try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
/** "#rrggbb" + alpha -> rgba() string. */
export function withAlpha(h: string, a: number): string { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
