/**
 * Script-aware text layout: markup, tokenising, direction (bidi) and line wrapping.
 * Pure functions (no DOM) so they can be unit-tested; the canvas only supplies a `measure` callback.
 *
 * Why this exists: canvas draws one run of text well (Chromium shapes Arabic/Urdu/Devanagari/CJK correctly),
 * but it cannot wrap, mix colours inside a sentence, or order mixed-direction words. This module does that
 * at the *word* level, which is what a thumbnail headline needs.
 */
import type { Script } from './types.ts';

export type Dir = 'ltr' | 'rtl';

/** Per-run formatting set with [b] [i] [u] [s] [color=#rrggbb] [size=1.5] tags; size is a multiplier of the layer size. */
/** `sup` / `sub`: smaller and raised / lowered (like the standard Superscript / Subscript); `shift`: baseline shift in font heights, positive = up. */
export interface RunStyle { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; size?: number; sup?: boolean; sub?: boolean; shift?: number;
  /** extra tracking in % of the font size (like the layer's letter spacing), horizontal / vertical glyph scale in %, and a font id from the font list */
  track?: number; hs?: number; vs?: number; font?: string }
export interface Token {
  style?: RunStyle;
  text: string;
  accent: boolean;
  dir: Dir;
  space: boolean;
  script: Script;
}

const RTL_RE = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LETTER_RE = /[\p{L}\p{N}]/u;

export function scriptOf(ch: string): Script | null {
  const c = ch.codePointAt(0) || 0;
  if ((c >= 0x0600 && c <= 0x06ff) || (c >= 0x0750 && c <= 0x077f) || (c >= 0x08a0 && c <= 0x08ff) || (c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfeff)) return 'arabic';
  if (c >= 0x0590 && c <= 0x05ff) return 'hebrew';
  if (c >= 0x0900 && c <= 0x097f) return 'devanagari';
  if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x3040 && c <= 0x30ff) || (c >= 0xff66 && c <= 0xff9f) || (c >= 0x20000 && c <= 0x2fa1f)) return 'cjk';
  if ((c >= 0xac00 && c <= 0xd7af) || (c >= 0x1100 && c <= 0x11ff) || (c >= 0x3130 && c <= 0x318f)) return 'hangul';
  if (c >= 0x0e00 && c <= 0x0e7f) return 'thai';
  if (c >= 0x0400 && c <= 0x04ff) return 'cyrillic';
  if (c >= 0x0370 && c <= 0x03ff) return 'greek';
  if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0xc0 && c <= 0x24f)) return 'latin';
  if (LETTER_RE.test(ch)) return 'other';
  return null;
}

/** Which scripts appear in the text, most frequent first. */
export function scriptsIn(text: string): Script[] {
  const count = new Map<Script, number>();
  for (const ch of text) { const s = scriptOf(ch); if (s) count.set(s, (count.get(s) || 0) + 1); }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
}

/** Arabic-script letters that only exist in Urdu (and a few related languages). */
const URDU_RE = /[ٹڈڑںھہےۓۃ]/;
export const isUrdu = (text: string) => URDU_RE.test(text);

/** Direction of the paragraph: the first strong character decides (what a browser does for dir=auto). */
export function detectDirection(text: string): Dir {
  for (const ch of text) {
    if (RTL_RE.test(ch)) return 'rtl';
    if (/\p{L}/u.test(ch)) return 'ltr';
  }
  return 'ltr';
}

const isCursive = (s: Script) => s === 'arabic';

const TAG_RE = /^\[(\/)?(b|i|u|s|color|size|sup|sub|shift|track|hs|vs|font)(?:=([^\]\s]+))?\]/i;
const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
export interface Segment { text: string; accent: boolean; style?: RunStyle }

/** `*word*` toggles highlight; [b]…[/b] [i] [u] [s] [color=#hex] [size=1.5] style a run of characters. A lone `*` or an unknown tag is kept as text. */
export function parseMarkup(text: string): Segment[] {
  const out: Segment[] = [];
  const stars = (text.replace(/\[(?:\/)?(?:b|i|u|s|color|size|sup|sub|shift|track|hs|vs|font)(?:=[^\]\s]+)?\]/gi, '').match(/\*/g) || []).length;
  const usable = stars - (stars % 2); // ignore an unpaired trailing star
  let accent = false, buf = '', seen = 0, style: RunStyle = {};
  const snap = (): RunStyle | undefined => (Object.keys(style).length ? { ...style } : undefined);
  const flush = () => { if (buf) { const st = snap(); out.push(st ? { text: buf, accent, style: st } : { text: buf, accent }); } buf = ''; };
  for (let i = 0; i < text.length;) {
    const ch = text[i];
    if (ch === '[') {
      const m = TAG_RE.exec(text.slice(i, i + 40));
      if (m) {
        const close = Boolean(m[1]), name = m[2].toLowerCase(), val = m[3];
        let valid = true; const next = { ...style };
        if (name === 'b' || name === 'i' || name === 'u' || name === 's') {
          if (val !== undefined) valid = false;
          else { const k = ({ b: 'bold', i: 'italic', u: 'underline', s: 'strike' } as const)[name]; if (close) delete next[k]; else next[k] = true; }
        } else if (name === 'sup' || name === 'sub') {
          if (val !== undefined) valid = false;
          else if (close) delete next[name]; else { next[name] = true; delete next[name === 'sup' ? 'sub' : 'sup']; }
        } else if (name === 'shift') {
          if (close) { if (val !== undefined) valid = false; else delete next.shift; } else { const n = Number(val); if (val && Number.isFinite(n) && n >= -1 && n <= 1 && n !== 0) next.shift = n; else valid = false; }
        } else if (name === 'track' || name === 'hs' || name === 'vs') {
          if (close) { if (val !== undefined) valid = false; else delete next[name]; }
          else { const n = Number(val), [lo, hi] = name === 'track' ? [-100, 500] : [10, 500]; if (val && Number.isFinite(n) && n >= lo && n <= hi && (name === 'track' ? n !== 0 : n !== 100)) next[name] = n; else valid = false; }
        } else if (name === 'font') {
          if (close) { if (val !== undefined) valid = false; else delete next.font; } else if (val && /^[a-z0-9_.-]{1,48}$/i.test(val)) next.font = val; else valid = false;
        } else if (name === 'color') {
          if (close) { if (val !== undefined) valid = false; else delete next.color; } else if (val && HEX_RE.test(val)) next.color = val; else valid = false;
        } else if (close) { if (val !== undefined) valid = false; else delete next.size; }
        else { const n = Number(val); if (val && Number.isFinite(n) && n >= 0.3 && n <= 4) next.size = n; else valid = false; }
        if (valid) { flush(); style = next; i += m[0].length; continue; }
      }
    }
    if (ch === '*' && seen < usable) { seen++; flush(); accent = !accent; } else buf += ch;
    i++;
  }
  flush();
  return out;
}
/** Removes the style tags but keeps the *star* markup. */
export function stripTags(text: string): string { return text.replace(/\[(?:\/)?(?:b|i|u|s|color|size|sup|sub|shift|track|hs|vs|font)(?:=[^\]\s]+)?\]/gi, ''); }
/** The visible characters of a text with all markup removed (used to detect script and direction). */
export function stripMarkup(text: string): string { return parseMarkup(text).map(p => p.text).join(''); }

const hasSegmenter = typeof Intl !== 'undefined' && typeof (Intl as { Segmenter?: unknown }).Segmenter === 'function';

function splitWords(text: string): string[] {
  if (hasSegmenter) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
    return [...seg.segment(text)].map(s => s.segment);
  }
  return text.split(/(\s+)/).filter(Boolean);
}

function tokenDir(text: string): Dir | 'neutral' {
  let sawLtr = false;
  for (const ch of text) {
    if (RTL_RE.test(ch)) return 'rtl';
    if (LETTER_RE.test(ch)) sawLtr = true;
  }
  return sawLtr ? 'ltr' : 'neutral';
}

function dominantScript(text: string): Script {
  return scriptsIn(text)[0] || 'latin';
}

/** Splits marked-up text into words, spaces and punctuation, keeping the highlight flag. Newlines become '\n' tokens. */
export function tokenize(text: string): (Omit<Token, 'dir'> & { rawDir: Dir | 'neutral' })[] {
  const out: (Omit<Token, 'dir'> & { rawDir: Dir | 'neutral' })[] = [];
  for (const part of parseMarkup(text)) {
    const lines = part.text.split('\n');
    lines.forEach((ln, i) => {
      if (i > 0) out.push({ text: '\n', accent: false, space: true, script: 'latin', rawDir: 'neutral' });
      if (!ln) return;
      for (const w of splitWords(ln)) {
        const space = /^\s+$/.test(w);
        out.push({ text: space ? ' ' : w, accent: part.accent, style: part.style, space, script: space ? 'latin' : dominantScript(w), rawDir: space ? 'neutral' : tokenDir(w) });
      }
    });
  }
  return out;
}

/** UAX#9-style neutral resolution at word level. Returns tokens with a definite direction. */
export function resolveDirections(raw: ReturnType<typeof tokenize>, para: Dir): Token[] {
  const dirs: (Dir | 'neutral')[] = raw.map(t => t.rawDir);
  for (let i = 0; i < dirs.length; i++) {
    if (dirs[i] !== 'neutral') continue;
    let j = i;
    while (j < dirs.length && dirs[j] === 'neutral') j++;
    const left: Dir = i > 0 ? (dirs[i - 1] as Dir) : para;
    const right: Dir = j < dirs.length ? (dirs[j] as Dir) : para;
    const d: Dir = left === right ? left : para;
    for (let k = i; k < j; k++) dirs[k] = d;
    i = j - 1;
  }
  return raw.map((t, i) => ({ style: t.style, text: t.text, accent: t.accent, space: t.space, script: t.script, dir: dirs[i] as Dir }));
}

/** Reorders one logical line into left-to-right visual order. */
export function visualOrder(line: Token[], para: Dir): Token[] {
  const runs: { dir: Dir; tokens: Token[] }[] = [];
  for (const t of line) {
    const last = runs[runs.length - 1];
    if (last && last.dir === t.dir) last.tokens.push(t); else runs.push({ dir: t.dir, tokens: [t] });
  }
  const ordered = para === 'rtl' ? [...runs].reverse() : runs;
  return ordered.flatMap(r => (r.dir === 'rtl' ? [...r.tokens].reverse() : r.tokens));
}

export type Measure = (text: string, token?: Token) => number;

export function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && typeof (Intl as { Segmenter?: unknown }).Segmenter === 'function') {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(s => s.segment);
  }
  return [...text];
}

/** Greedy word wrap. Over-long words are split by character, except cursive scripts which must stay joined. */
export interface WrapOpts {
  firstWidth?: number; starts?: boolean[];
  /** Area type: width of line number i (overrides maxWidth), whether the line is blocked (stays empty), the number of lines that fit, and an out flag set when text did not fit. */
  lineWidth?: (i: number) => number; blocked?: (i: number) => boolean; maxLines?: number; out?: { overflow: boolean };
}
export function wrap(tokens: Token[], maxWidth: number, measure: Measure, opts: WrapOpts = {}): Token[][] {
  const lines: Token[][] = [];
  const starts = opts.starts ?? [];
  starts.length = 0;
  let cur: Token[] = [];
  let width = 0;
  let paraStart = true;
  const baseW = () => (opts.lineWidth ? opts.lineWidth(lines.length) : maxWidth);
  const limit = () => (paraStart && opts.firstWidth !== undefined ? opts.firstWidth - (maxWidth - baseW()) : baseW());
  let full = false;
  const skipBlocked = () => { if (opts.blocked) while (lines.length < (opts.maxLines ?? Infinity) && opts.blocked(lines.length)) { lines.push([]); starts.push(false); } if (opts.maxLines !== undefined && lines.length >= opts.maxLines) full = true; };
  const flush = (hard: boolean) => {
    while (cur.length && cur[cur.length - 1].space) cur.pop();
    lines.push(cur); starts.push(paraStart); cur = []; width = 0;
    paraStart = hard;
  };
  for (const t of tokens) {
    if (full) { if (!t.space) opts.out && (opts.out.overflow = true); continue; }
    if (t.text === '\n') { flush(true); continue; }
    if (!cur.length) { skipBlocked(); if (full) { if (!t.space) opts.out && (opts.out.overflow = true); continue; } }
    const w = measure(t.text, t);
    if (t.space) { if (cur.length) { cur.push(t); width += w; } continue; }
    if (cur.length && width + w > limit()) { flush(false); skipBlocked(); if (full) { opts.out && (opts.out.overflow = true); continue; } }
    if (w > limit() && !isCursive(t.script) && t.text.length > 1) {
      for (const g of graphemes(t.text)) {
        const gw = measure(g, t);
        if (cur.length && width + gw > limit()) { flush(false); skipBlocked(); if (full) { opts.out && (opts.out.overflow = true); break; } }
        cur.push({ ...t, text: g }); width += gw;
      }
      continue;
    }
    cur.push(t); width += w;
  }
  if (cur.length || !lines.length) flush(true);
  return lines;
}
