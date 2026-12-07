'use strict';
/**
 * Minimal, dependency-free ZIP extractor (stored + deflate, zip64, unix modes, symlinks).
 * Streams every entry to disk, so large archives (CUDA runtime ~500 MB) never sit in memory.
 * Rejects entries that would escape the destination folder (zip-slip).
 */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');

const SIG_EOCD = 0x06054b50, SIG_EOCD64 = 0x06064b50, SIG_LOC64 = 0x07064b50, SIG_CEN = 0x02014b50, SIG_LOC = 0x04034b50;

async function readAt(fh, pos, len) {
  const buf = Buffer.alloc(len);
  const { bytesRead } = await fh.read(buf, 0, len, pos);
  return bytesRead === len ? buf : buf.subarray(0, bytesRead);
}

async function readEntries(fh, size) {
  const tailLen = Math.min(size, 65557 + 22);
  const tail = await readAt(fh, size - tailLen, tailLen);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === SIG_EOCD) { e = i; break; }
  if (e < 0) throw new Error('Not a valid ZIP file (end record not found).');
  let count = tail.readUInt16LE(e + 10);
  let cdSize = tail.readUInt32LE(e + 12);
  let cdOffset = tail.readUInt32LE(e + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const locPos = size - tailLen + e - 20;
    const loc = await readAt(fh, locPos, 20);
    if (loc.readUInt32LE(0) !== SIG_LOC64) throw new Error('Corrupt zip64 ZIP file.');
    const rec = await readAt(fh, Number(loc.readBigUInt64LE(8)), 56);
    if (rec.readUInt32LE(0) !== SIG_EOCD64) throw new Error('Corrupt zip64 ZIP file.');
    count = Number(rec.readBigUInt64LE(32));
    cdSize = Number(rec.readBigUInt64LE(40));
    cdOffset = Number(rec.readBigUInt64LE(48));
  }
  const cd = await readAt(fh, cdOffset, cdSize);
  const entries = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== SIG_CEN) throw new Error('Corrupt ZIP directory.');
    const madeBy = cd.readUInt16LE(p + 4);
    const method = cd.readUInt16LE(p + 10);
    let comp = cd.readUInt32LE(p + 20);
    let uncomp = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), commentLen = cd.readUInt16LE(p + 32);
    const extAttr = cd.readUInt32LE(p + 38);
    let offset = cd.readUInt32LE(p + 42);
    const name = cd.toString('utf8', p + 46, p + 46 + nameLen);
    const extra = cd.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
    for (let x = 0; x + 4 <= extra.length;) {
      const id = extra.readUInt16LE(x), len = extra.readUInt16LE(x + 2);
      if (id === 0x0001) {
        let q = x + 4;
        if (uncomp === 0xffffffff) { uncomp = Number(extra.readBigUInt64LE(q)); q += 8; }
        if (comp === 0xffffffff) { comp = Number(extra.readBigUInt64LE(q)); q += 8; }
        if (offset === 0xffffffff) { offset = Number(extra.readBigUInt64LE(q)); }
      }
      x += 4 + len;
    }
    entries.push({ name, method, comp, uncomp, offset, unixMode: (madeBy >> 8) === 3 ? (extAttr >>> 16) & 0xffff : 0 });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * @param {string} zipPath
 * @param {string} destDir
 * @param {{onProgress?:(done:number,total:number,name:string)=>void, signal?:AbortSignal, strip?:number}} [opts]
 * @returns {Promise<string[]>} extracted relative file paths
 */
async function extractZip(zipPath, destDir, opts = {}) {
  const fh = await fsp.open(zipPath, 'r');
  try {
    const { size } = await fh.stat();
    const entries = await readEntries(fh, size);
    const root = path.resolve(destDir);
    await fsp.mkdir(root, { recursive: true });
    const total = entries.reduce((s, e) => s + e.uncomp, 0) || 1;
    let done = 0;
    const out = [];
    for (const e of entries) {
      if (opts.signal && opts.signal.aborted) { const err = new Error('Extraction cancelled'); err.aborted = true; throw err; }
      let rel = e.name.replace(/\\/g, '/');
      for (let s = 0; s < (opts.strip || 0); s++) rel = rel.split('/').slice(1).join('/');
      if (!rel) continue;
      const target = path.resolve(root, rel);
      if (target !== root && !target.startsWith(root + path.sep)) throw new Error(`Unsafe path in ZIP: ${e.name}`);
      if (e.name.endsWith('/')) { await fsp.mkdir(target, { recursive: true }); continue; }
      await fsp.mkdir(path.dirname(target), { recursive: true });

      const loc = await readAt(fh, e.offset, 30);
      if (loc.readUInt32LE(0) !== SIG_LOC) throw new Error(`Corrupt ZIP entry: ${e.name}`);
      const dataStart = e.offset + 30 + loc.readUInt16LE(26) + loc.readUInt16LE(28);

      const isLink = (e.unixMode & 0o170000) === 0o120000;
      if (isLink) {
        const raw = await readAt(fh, dataStart, e.comp);
        const text = e.method === 8 ? zlib.inflateRawSync(raw).toString('utf8') : raw.toString('utf8');
        await fsp.rm(target, { force: true });
        await fsp.symlink(text, target);
      } else if (e.uncomp === 0) {
        await fsp.writeFile(target, '');
      } else {
        const src = fs.createReadStream(zipPath, { start: dataStart, end: dataStart + e.comp - 1 });
        const sink = fs.createWriteStream(target);
        if (e.method === 8) await pipeline(src, zlib.createInflateRaw(), sink);
        else if (e.method === 0) await pipeline(src, sink);
        else throw new Error(`Unsupported ZIP compression (method ${e.method}) for ${e.name}`);
        if (e.unixMode & 0o111) await fsp.chmod(target, e.unixMode & 0o777);
      }
      done += e.uncomp;
      out.push(rel);
      if (opts.onProgress) opts.onProgress(done, total, rel);
    }
    return out;
  } finally {
    await fh.close();
  }
}

module.exports = { extractZip };
