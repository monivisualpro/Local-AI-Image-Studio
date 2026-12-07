/** Variables and Data Sets: pure helpers (no DOM). A layer can be declared a variable (its visibility, its text or its picture); a data set is a named list of values for those variables. */
export type VarKind = 'visibility' | 'text' | 'pixel';
export interface LayerVariable { name: string; kind: VarKind }
export interface DataSet { name: string; values: Record<string, string> }

const KINDS: VarKind[] = ['visibility', 'text', 'pixel'];
export const isVarKind = (k: unknown): k is VarKind => KINDS.includes(k as VarKind);
/** Variable names: letters, digits, space, dash and underscore; trimmed and capped. */
export const cleanName = (s: unknown, max = 60) => String(s ?? '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, max);
export const parseBool = (s: string) => /^(true|yes|y|1|on|visible|show)$/i.test(s.trim());

/** Reads data sets from a saved project, dropping anything malformed. */
export function sanitizeDataSets(raw: unknown): DataSet[] {
  if (!Array.isArray(raw)) return [];
  const out: DataSet[] = [], seen = new Set<string>();
  for (const r of raw.slice(0, 500)) {
    if (!r || typeof r !== 'object') continue; const o = r as { name?: unknown; values?: unknown };
    const name = cleanName(o.name); if (!name || seen.has(name.toLowerCase()) || !o.values || typeof o.values !== 'object') continue;
    const values: Record<string, string> = {};
    for (const [k, v] of Object.entries(o.values as Record<string, unknown>)) { const key = cleanName(k); if (key && typeof v === 'string') values[key] = v.slice(0, 8_000_000); }
    seen.add(name.toLowerCase()); out.push({ name, values });
  }
  return out;
}
export function uniqueName(existing: string[], base: string): string {
  const have = new Set(existing.map(s => s.toLowerCase())); const b = cleanName(base) || 'Data Set'; if (!have.has(b.toLowerCase())) return b;
  for (let i = 2; ; i++) { const n = `${b} ${i}`; if (!have.has(n.toLowerCase())) return n; }
}
/** Comma-separated values with "quoted, fields" and doubled quotes; tolerates CRLF and a trailing newline. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}
/** First row = variable names (matched ignoring case); an optional "Data Set" / "Name" column names each set. Unknown columns are ignored and reported. */
export function setsFromCsv(csv: string, varNames: string[], existing: string[] = []): { sets: DataSet[]; ignored: string[]; error?: string } {
  const rows = parseCsv(csv); if (rows.length < 2) return { sets: [], ignored: [], error: 'The CSV needs a header row and at least one data row.' };
  const head = rows[0].map(h => h.trim()), byLower = new Map(varNames.map(n => [n.toLowerCase(), n])), nameCol = head.findIndex(h => /^(data ?set|name)$/i.test(h));
  const cols = head.map((h, i) => (i === nameCol ? null : byLower.get(h.toLowerCase()) ?? null)), ignored = head.filter((h, i) => i !== nameCol && !cols[i] && h);
  if (!cols.some(Boolean)) return { sets: [], ignored, error: 'None of the CSV column names match a variable in this picture.' };
  const sets: DataSet[] = [], used = [...existing];
  rows.slice(1).forEach((r, ri) => {
    const values: Record<string, string> = {}; cols.forEach((n, i) => { if (n && r[i] !== undefined) values[n] = r[i]; });
    const name = uniqueName(used, nameCol >= 0 && r[nameCol]?.trim() ? r[nameCol] : `Data Set ${existing.length + ri + 1}`); used.push(name); sets.push({ name, values });
  });
  return { sets, ignored };
}
/** Safe, unique file names for exporting one picture per data set. */
export function dataSetFileNames(sets: DataSet[], ext = 'png'): string[] {
  const used = new Set<string>();
  return sets.map((s, i) => { let b = s.name.replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || `data-set-${i + 1}`; let n = b, k = 2; while (used.has(n.toLowerCase())) n = `${b}_${k++}`; used.add(n.toLowerCase()); return `${n}.${ext}`; });
}
/** What applying a set would do to each declared variable, so the command (and the tests) share one rule. */
export type Step = { name: string; kind: VarKind; value: string | boolean } | { name: string; kind: VarKind; skip: string };
export function planApply(vars: LayerVariable[], set: DataSet): Step[] {
  return vars.map(v => {
    const raw = set.values[v.name]; if (raw === undefined) return { name: v.name, kind: v.kind, skip: 'no value in this data set' };
    if (v.kind === 'visibility') return { name: v.name, kind: v.kind, value: parseBool(raw) };
    if (v.kind === 'pixel' && !/^data:image\//.test(raw)) return { name: v.name, kind: v.kind, skip: 'picture values must be image data' };
    return { name: v.name, kind: v.kind, value: raw };
  });
}
