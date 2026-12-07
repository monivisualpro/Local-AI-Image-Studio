/** Splits imported text into batch rows. Pure functions (unit-tested). */

export interface BatchRow {
  id: string;
  prompt: string;            // picture description
  title?: string;            // poster / thumbnail text
  subtitle?: string;
  status: 'pending' | 'running' | 'done' | 'error' | 'skipped';
  error?: string;
  itemId?: string;           // gallery id of the result
  file?: string;             // saved path in the batch folder
}

export type BatchKind = 'images' | 'posters';

let n = 0;
export const rowId = () => `r${Date.now().toString(36)}${(n++).toString(36)}`;

/** "1. cat", "2) cat", "- cat", "• cat", "Prompt 3: cat" -> "cat" */
export function stripNumbering(s: string): string {
  return s.replace(/^\s*(?:(?:prompt|image|#)\s*\d+\s*[:.)-]\s*|\d+\s*[.)\]:-]\s+|[-*•▪●]\s+)/i, '').trim();
}

/** RFC-4180-ish CSV/TSV parser (quoted fields, doubled quotes, newlines inside quotes). */
export function parseCsv(text: string, delim?: string): string[][] {
  const first = text.split('\n', 1)[0] || '';
  const d = delim || ((first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}

const HEAD = {
  prompt: /^(prompt|description|desc|scene|picture|image|brief|text prompt)$/i,
  title: /^(title|headline|heading|text|main text)$/i,
  subtitle: /^(subtitle|sub title|subheading|tagline|sub)$/i,
};

function fromCsv(text: string, kind: BatchKind): BatchRow[] | null {
  const rows = parseCsv(text);
  if (rows.length < 2) return null;
  const head = rows[0].map(h => h.trim());
  const col = (re: RegExp) => head.findIndex(h => re.test(h));
  const p = col(HEAD.prompt);
  if (p < 0) return null;
  const t = kind === 'posters' ? col(HEAD.title) : -1, s = kind === 'posters' ? col(HEAD.subtitle) : -1;
  return rows.slice(1).map(r => ({
    id: rowId(), prompt: (r[p] || '').trim(), title: t >= 0 ? (r[t] || '').trim() : undefined, subtitle: s >= 0 ? (r[s] || '').trim() : undefined, status: 'pending' as const,
  })).filter(r => r.prompt || r.title);
}

/**
 * Plain images: one prompt per line, or blocks separated by blank lines when a prompt spans several lines.
 * Posters: "title | subtitle | picture description"  (2 parts = "title | description", 1 part = description only).
 * CSV with a header row (prompt, title, subtitle) is recognised in both modes.
 */
export function parseBatchText(raw: string, kind: BatchKind): BatchRow[] {
  const text = raw.replace(/\r\n?/g, '\n').replace(/^﻿/, '').trim();
  if (!text) return [];
  const csv = fromCsv(text, kind);
  if (csv && csv.length) return csv;

  // numbered / bulleted list: a new prompt starts at each numbered line; unnumbered lines continue the previous prompt
  const NUM = /^\s*(?:(?:prompt|image|#)\s*\d+\s*[:.)-]\s*|\d+\s*[.)\]:-]\s+|[-*•▪●]\s+)/i;
  const nonBlank = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (nonBlank.length >= 2 && NUM.test(nonBlank[0]) && nonBlank.filter(l => NUM.test(l)).length >= 2) {
    const units: string[] = [];
    for (const l of nonBlank) { if (NUM.test(l) || l.includes(' | ') || !units.length) units.push(l); else units[units.length - 1] += ' ' + l; }
    return finish(units, kind);
  }

  const blocks = text.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const multiLine = blocks.length > 1 && blocks.some(b => b.includes('\n'));
  const units = multiLine ? blocks.map(b => b.split('\n').map(l => l.trim()).filter(Boolean).join(' ')) : text.split('\n').map(l => l.trim()).filter(Boolean);

  return finish(units, kind);
}

function finish(units: string[], kind: BatchKind): BatchRow[] {
  return units.map(u => stripNumbering(u)).filter(u => u && !/^[-=_*#\s]{3,}$/.test(u)).map(u => {
    if (kind === 'posters' && u.includes('|')) {
      const parts = u.split('|').map(x => x.trim());
      if (parts.length >= 3) return { id: rowId(), title: parts[0], subtitle: parts[1], prompt: parts.slice(2).join(' | '), status: 'pending' as const };
      return { id: rowId(), title: parts[0], prompt: parts[1], status: 'pending' as const };
    }
    return { id: rowId(), prompt: u, status: 'pending' as const };
  });
}

export const slug = (s: string, max = 40): string =>
  (s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, max) || 'image');
