'use strict';
/**
 * Image gallery: PNGs on disk (with the generation parameters embedded as a PNG text chunk, like
 * AUTOMATIC1111 does) + a JSON index for fast browsing, search and favourites.
 */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Inserts a tEXt chunk (Latin-1 safe; non-Latin text uses iTXt) before IEND. */
function embedPngText(png, key, text) {
  if (png.length < 20 || !png.subarray(0, 8).equals(PNG_SIG)) return png;
  const latin = /^[\x20-\x7e\xa0-\xff\n]*$/.test(text);
  const kw = Buffer.from(key, 'latin1');
  const data = latin
    ? Buffer.concat([kw, Buffer.from([0]), Buffer.from(text, 'latin1')])
    : Buffer.concat([kw, Buffer.from([0, 0, 0, 0, 0]), Buffer.from(text, 'utf8')]); // iTXt: uncompressed, no language
  const type = Buffer.from(latin ? 'tEXt' : 'iTXt');
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  const chunk = Buffer.concat([len, type, data, crc]);
  const iend = png.lastIndexOf(Buffer.from('IEND'));
  if (iend < 4) return png;
  return Buffer.concat([png.subarray(0, iend - 4), chunk, png.subarray(iend - 4)]);
}

/** Reads back a tEXt/iTXt chunk by keyword (for "open an old image and reuse its settings"). */
function readPngText(png, key) {
  if (!png.subarray(0, 8).equals(PNG_SIG)) return null;
  let p = 8;
  while (p + 12 <= png.length) {
    const len = png.readUInt32BE(p); const type = png.toString('latin1', p + 4, p + 8);
    const data = png.subarray(p + 8, p + 8 + len);
    if (type === 'tEXt' || type === 'iTXt') {
      const z = data.indexOf(0);
      if (data.toString('latin1', 0, z) === key) return type === 'tEXt' ? data.toString('latin1', z + 1) : data.toString('utf8', z + 5);
    }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return null;
}

function describeParams(meta) {
  const lines = [meta.prompt || ''];
  if (meta.negative) lines.push(`Negative prompt: ${meta.negative}`);
  lines.push(`Steps: ${meta.steps}, Sampler: ${meta.sampler}, CFG scale: ${meta.cfg}, Seed: ${meta.seed}, Size: ${meta.width}x${meta.height}, Model: ${meta.modelName || meta.modelId}${meta.mode && meta.mode !== 'txt2img' ? `, Mode: ${meta.mode}` : ''}${meta.strength != null && meta.mode === 'img2img' ? `, Denoising strength: ${meta.strength}` : ''}${Array.isArray(meta.loras) && meta.loras.length ? `, LoRA: ${meta.loras.map(l => `${String(l.name).replace(/[:|,]/g, '_')}:${l.multiplier}`).join('|')}` : ''}`);
  return lines.join('\n');
}

class Gallery {
  /** @param {{indexPath:string, outputsDir:()=>string, thumbsDir:string, makeThumb?:(png:Buffer)=>Buffer|null}} o */
  constructor({ indexPath, outputsDir, thumbsDir, makeThumb }) {
    this.indexPath = indexPath;
    this.outputsDir = outputsDir;
    this.thumbsDir = thumbsDir;
    this.makeThumb = makeThumb || (() => null);
    this.items = [];
    try { this.items = JSON.parse(fs.readFileSync(indexPath, 'utf8')); } catch { this.items = []; }
  }

  save() {
    fs.mkdirSync(path.dirname(this.indexPath), { recursive: true });
    const tmp = `${this.indexPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.items), 'utf8');
    fs.renameSync(tmp, this.indexPath);
  }

  async add(png, meta) {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const dir = path.join(this.outputsDir(), day);
    await fsp.mkdir(dir, { recursive: true });
    const stamp = now.toISOString().slice(11, 19).replace(/:/g, '');
    const id = crypto.randomUUID();
    const file = path.join(dir, `${stamp}_${meta.seed}_${id.slice(0, 6)}.png`);
    let out = embedPngText(png, 'parameters', describeParams(meta));
    // A composed poster/thumbnail also carries its editable text layers, so it can be re-opened in the Design page.
    if (meta.design) out = embedPngText(out, 'studio-design', JSON.stringify(meta.design));
    await fsp.writeFile(file, out);
    let thumb = null;
    try {
      const jpg = this.makeThumb(png);
      if (jpg) { await fsp.mkdir(this.thumbsDir, { recursive: true }); thumb = path.join(this.thumbsDir, `${id}.jpg`); await fsp.writeFile(thumb, jpg); }
    } catch { thumb = null; }
    const item = { id, file, thumb, createdAt: now.toISOString(), favorite: false, bytes: png.length, ...meta };
    this.items.unshift(item);
    this.save();
    return item;
  }

  list({ offset = 0, limit = 60, query = '', modelId = '', favorites = false } = {}) {
    const q = String(query || '').toLowerCase().trim();
    let rows = this.items;
    if (favorites) rows = rows.filter((i) => i.favorite);
    if (modelId) rows = rows.filter((i) => i.modelId === modelId);
    if (q) rows = rows.filter((i) => `${i.prompt} ${i.negative || ''} ${i.modelName || ''}`.toLowerCase().includes(q));
    return { total: rows.length, items: rows.slice(offset, offset + limit).map(({ file, thumb, ...rest }) => rest) };
  }

  find(id) { return this.items.find((i) => i.id === id) || null; }

  setFavorite(id, value) {
    const it = this.find(id);
    if (it) { it.favorite = Boolean(value); this.save(); }
    return Boolean(it);
  }

  async remove(ids, deleteFiles = true) {
    const set = new Set(ids);
    for (const it of this.items.filter((i) => set.has(i.id))) {
      if (deleteFiles) { await fsp.rm(it.file, { force: true }); if (it.thumb) await fsp.rm(it.thumb, { force: true }); }
    }
    this.items = this.items.filter((i) => !set.has(i.id));
    this.save();
    return true;
  }

  /** Drops index entries whose image file was deleted outside the app. */
  prune() {
    const before = this.items.length;
    this.items = this.items.filter((i) => fs.existsSync(i.file));
    if (this.items.length !== before) this.save();
    return before - this.items.length;
  }
}

module.exports = { Gallery, embedPngText, readPngText, describeParams };
