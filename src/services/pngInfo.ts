/** Reads the generation settings stored inside a PNG ("parameters" text chunk, the same layout many image tools use). Pure; works on bytes. */
export interface PngSettings { prompt: string; negative: string; steps?: number; sampler?: string; cfg?: number; seed?: number; width?: number; height?: number; model?: string; mode?: string; loras?: { name: string; multiplier: number }[]; raw: string }

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
/** Returns the text of a tEXt / iTXt (uncompressed) chunk with that keyword, or null. Compressed iTXt/zTXt chunks are not read. */
export function readPngText(png: Uint8Array, key: string): string | null {
  if (png.length < 12 || SIG.some((b, i) => png[i] !== b)) return null;
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength), dec = (a: Uint8Array, enc: string) => new TextDecoder(enc).decode(a);
  let p = 8;
  while (p + 12 <= png.length) {
    const len = dv.getUint32(p), type = dec(png.subarray(p + 4, p + 8), 'latin1');
    if (p + 12 + len > png.length) return null;
    const data = png.subarray(p + 8, p + 8 + len);
    if (type === 'tEXt' || type === 'iTXt') {
      const z = data.indexOf(0);
      if (z > 0 && dec(data.subarray(0, z), 'latin1') === key) {
        if (type === 'tEXt') return dec(data.subarray(z + 1), 'latin1');
        if (data[z + 1] !== 0) return null;                    // compressed iTXt: not supported
        let q = z + 3; q = data.indexOf(0, q); if (q < 0) return null; q = data.indexOf(0, q + 1); if (q < 0) return null;   // skip language tag and translated keyword
        return dec(data.subarray(q + 1), 'utf-8');
      }
    }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return null;
}
/** "prompt\nNegative prompt: …\nSteps: 20, Sampler: euler, CFG scale: 7, Seed: 5, Size: 512x768, Model: X" */
export function parseParameters(text: string): PngSettings | null {
  const lines = text.replace(/\r/g, '').split('\n'); if (!lines.length) return null;
  let last = -1; for (let i = lines.length - 1; i >= 0; i--) if (/^\s*Steps:\s*\d+/.test(lines[i])) { last = i; break; }
  if (last < 0) return null;
  const head = lines.slice(0, last); let neg = -1; head.forEach((l, i) => { if (neg < 0 && l.startsWith('Negative prompt:')) neg = i; });
  const prompt = (neg < 0 ? head : head.slice(0, neg)).join('\n').trim();
  const negative = neg < 0 ? '' : [head[neg].slice('Negative prompt:'.length), ...head.slice(neg + 1)].join('\n').trim();
  const kv: Record<string, string> = {};
  for (const part of lines[last].split(/,\s+(?=[A-Za-z][A-Za-z ]*:\s)/)) { const i = part.indexOf(':'); if (i > 0) kv[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim(); }
  const num = (v?: string) => { const n = Number(v); return v !== undefined && v !== '' && Number.isFinite(n) ? n : undefined; };
  const size = /^(\d+)\s*x\s*(\d+)$/i.exec(kv['size'] ?? '');
  return { prompt, negative, steps: num(kv['steps']), sampler: kv['sampler'], cfg: num(kv['cfg scale']), seed: num(kv['seed']), width: size ? Number(size[1]) : undefined, height: size ? Number(size[2]) : undefined, model: kv['model'], mode: kv['mode'], loras: parseLoras(kv['lora']), raw: text };
}
/** "name:0.8|other:1" as written by the gallery. */
export function parseLoras(v?: string): { name: string; multiplier: number }[] | undefined {
  if (!v) return undefined;
  const out = v.split('|').map(x => { const i = x.lastIndexOf(':'), n = Number(x.slice(i + 1)); return i > 0 && Number.isFinite(n) ? { name: x.slice(0, i), multiplier: n } : null; }).filter(Boolean) as { name: string; multiplier: number }[];
  return out.length ? out : undefined;
}
export function settingsFromPng(png: Uint8Array): PngSettings | null { const t = readPngText(png, 'parameters'); return t ? parseParameters(t) : null; }

const inflate = async (b: Uint8Array): Promise<Uint8Array> => {
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter(); void w.write(b as BufferSource).catch(() => {}); void w.close().catch(() => {});
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
};
/** Like readPngText but also reads compressed chunks (zTXt and compressed iTXt). Needs DecompressionStream (browsers, Node 18+). */
export async function readPngTextAsync(png: Uint8Array, key: string): Promise<string | null> {
  const plain = readPngText(png, key); if (plain !== null) return plain;
  if (png.length < 12 || SIG.some((b, i) => png[i] !== b)) return null;
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength), dec = (a: Uint8Array, enc: string) => new TextDecoder(enc).decode(a);
  let p = 8;
  while (p + 12 <= png.length) {
    const len = dv.getUint32(p), type = dec(png.subarray(p + 4, p + 8), 'latin1');
    if (p + 12 + len > png.length) return null;
    const data = png.subarray(p + 8, p + 8 + len);
    try {
      if (type === 'zTXt') {
        const z = data.indexOf(0);
        if (z > 0 && dec(data.subarray(0, z), 'latin1') === key && data[z + 1] === 0) return dec(await inflate(data.subarray(z + 2)), 'latin1');
      } else if (type === 'iTXt') {
        const z = data.indexOf(0);
        if (z > 0 && dec(data.subarray(0, z), 'latin1') === key && data[z + 1] === 1 && data[z + 2] === 0) {
          let q = data.indexOf(0, z + 3); if (q < 0) return null; q = data.indexOf(0, q + 1); if (q < 0) return null;
          return dec(await inflate(data.subarray(q + 1)), 'utf-8');
        }
      }
    } catch { return null; }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return null;
}
export async function settingsFromPngAsync(png: Uint8Array): Promise<PngSettings | null> { const t = await readPngTextAsync(png, 'parameters'); return t ? parseParameters(t) : null; }
