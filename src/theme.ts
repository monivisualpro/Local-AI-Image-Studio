/**
 * Colour themes. Pure module (no React): the choice is stored in localStorage (guarded) and applied by
 * setting data-theme on <html>; the token values live in index.css. 'navy' is the default Studio palette.
 */
export type ThemeId = 'navy' | 'darkgrey' | 'midgrey' | 'lightgrey';
export interface ThemeDef { id: ThemeId; name: string; note: string; swatch: [string, string, string] }

export const THEMES: ThemeDef[] = [
  { id: 'navy', name: 'Studio Navy', note: 'Default deep-blue workspace', swatch: ['#080F1C', '#111D30', '#247BFF'] },
  { id: 'darkgrey', name: 'Dark Grey', note: 'Neutral dark grey, best for judging colour', swatch: ['#262626', '#323232', '#2D8CEB'] },
  { id: 'midgrey', name: 'Medium Grey', note: 'Mid-tone grey workspace', swatch: ['#3A3A3A', '#535353', '#2D8CEB'] },
  { id: 'lightgrey', name: 'Light Grey', note: 'Bright interface for daylight use', swatch: ['#D4D4D4', '#E6E6E6', '#1473E6'] },
];

export const DEFAULT_THEME: ThemeId = 'navy';
const KEY = 'studio.theme';

export const isThemeId = (v: unknown): v is ThemeId => THEMES.some(t => t.id === v);
const store = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export function loadTheme(): ThemeId {
  try { const v = store()?.getItem(KEY); return isThemeId(v) ? v : DEFAULT_THEME; } catch { return DEFAULT_THEME; }
}

export function applyTheme(id: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', id);
    document.documentElement.style.colorScheme = id === 'lightgrey' ? 'light' : 'dark';
  }
}

export function setTheme(id: ThemeId): void {
  applyTheme(id);
  try { store()?.setItem(KEY, id); } catch { /* storage unavailable: theme still applies for this session */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('studio-theme', { detail: id }));
}

export const currentTheme = (): ThemeId => {
  const v = typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : null;
  return isThemeId(v) ? v : DEFAULT_THEME;
};
