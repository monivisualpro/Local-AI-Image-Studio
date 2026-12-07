'use strict';
/**
 * electron/vision.cjs
 * Small ONNX models used by the Editor for "select object" and "remove background". They run on this computer
 * inside the app window (ONNX Runtime); nothing is uploaded. Same resumable, SHA-256 verified download as the other models.
 */
const fsp = require('fs/promises');
const path = require('path');
const dl = require('./downloadEngine.cjs');

const REL = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0';

const VISION = [
  {
    // Depth Anything V2 Small. Licence and parameter count verified against the official README
    // (github.com/DepthAnything/Depth-Anything-V2): Small = Apache-2.0, 24.8M parameters; Base/Large/Giant = CC-BY-NC-4.0.
    // The official checkpoint is a PyTorch .pth. A community ONNX conversion (onnx-community/depth-anything-v2-small, Apache-2.0 per its card)
    // exists, but its exact file size and SHA-256 could NOT be verified from the build environment, so there is deliberately no
    // automatic download: the user imports an .onnx file they obtained themselves and the app records its real size and SHA-256.
    id: 'depth-anything-v2-small', role: 'depth', name: 'Depth Anything V2 Small (relative depth)', quality: 'Relative depth for any photo',
    tagline: 'Estimates how far each part of a picture is (relative, not metric). 24.8M parameters. Import an ONNX export of the model.',
    license: 'Apache-2.0', source: 'github.com/DepthAnything/Depth-Anything-V2',
    importOnly: true,
    links: { repo: 'https://github.com/DepthAnything/Depth-Anything-V2', licence: 'https://www.apache.org/licenses/LICENSE-2.0', model: 'https://huggingface.co/depth-anything/Depth-Anything-V2-Small', onnx: 'https://huggingface.co/onnx-community/depth-anything-v2-small' },
    files: [{ name: 'depth_anything_v2_small.onnx', bytes: 0 }],
  },
  {
    id: 'sam-vit-b', role: 'select', name: 'Object selection (SAM ViT-B)', quality: 'Click an object to select it',
    tagline: 'Meta\'s Segment Anything model, quantised. Click or draw a box and it outlines the object. About 108 MB.',
    license: 'Apache-2.0', source: 'github.com/facebookresearch/segment-anything (ONNX export mirrored by github.com/danielgatis/rembg)',
    files: [
      { name: 'vit_b-encoder-quant.onnx', bytes: 99827815, sha256: 'cf99a3b79eea0ac4f7c9b06cdce5b2763ff41a3f631213c748d497cba233df6a', url: `${REL}/vit_b-encoder-quant.onnx` },
      { name: 'vit_b-decoder-quant.onnx', bytes: 8742591, sha256: '40b02c2f694bb87b8360bb04ad8aaa84eab9673f4092b4911e0513890812b42e', url: `${REL}/vit_b-decoder-quant.onnx` },
    ],
  },
  {
    id: 'u2netp', role: 'remove-bg', name: 'Remove background — fast (U²-Net-P)', quality: 'Fast, good for clear subjects',
    tagline: 'Tiny and quick. Great for people and objects on simple backgrounds. About 4.6 MB.',
    license: 'Apache-2.0', source: 'github.com/xuebinqin/U-2-Net (ONNX mirrored by github.com/danielgatis/rembg)',
    files: [{ name: 'u2netp.onnx', bytes: 4574861, sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8', url: `${REL}/u2netp.onnx` }],
  },
  {
    id: 'isnet-general-use', role: 'remove-bg', name: 'Remove background — best (IS-Net)', quality: 'Cleaner edges, hair and fine detail',
    tagline: 'Higher quality cut-outs. Slower and larger. About 179 MB.',
    license: 'Apache-2.0', source: 'github.com/xuebinqin/DIS (ONNX mirrored by github.com/danielgatis/rembg)',
    files: [{ name: 'isnet-general-use.onnx', bytes: 178648008, sha256: '60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a', url: `${REL}/isnet-general-use.onnx` }],
  },
];

const get = (id) => VISION.find((v) => v.id === id) || null;
const dirOf = (root) => path.join(root, '_vision');
const fileOf = (root, f) => path.join(dirOf(root), f.name);
const totalBytes = (v) => v.files.reduce((a, f) => a + f.bytes, 0);
const isImportOnly = (v) => Boolean(v.importOnly);

/** Only plain file names from our own catalog may be served to the page. */
function servableFile(root, name) {
  for (const v of VISION) for (const f of v.files) if (f.name === name) return fileOf(root, f);
  return null;
}

async function stateOf(root, v) {
  if (isImportOnly(v)) {
    try { const st = await fsp.stat(fileOf(root, v.files[0])); if (st.size > 0) { let meta = null; try { meta = JSON.parse(await fsp.readFile(`${fileOf(root, v.files[0])}.meta.json`, 'utf8')); } catch { /* none */ } return { state: 'installed', downloadedBytes: st.size, imported: meta }; } } catch { /* not imported */ }
    return { state: 'none', downloadedBytes: 0 };
  }
  let have = 0, partial = 0;
  for (const f of v.files) {
    try { const st = await fsp.stat(fileOf(root, f)); if (st.size === f.bytes) { have += f.bytes; continue; } } catch { /* missing */ }
    try { const p = await fsp.stat(`${fileOf(root, f)}.part`); partial += p.size; } catch { /* none */ }
  }
  const total = totalBytes(v);
  return { state: have === total ? 'installed' : have + partial > 0 ? 'partial' : 'none', downloadedBytes: have + partial };
}

async function list(root) {
  const out = [];
  for (const v of VISION) {
    const { files, ...pub } = v;
    const st = await stateOf(root, v);
    out.push({ ...pub, files: files.map((f) => ({ name: f.name, bytes: f.bytes })), totalBytes: isImportOnly(v) ? st.downloadedBytes : totalBytes(v), ...st });
  }
  return out;
}

async function download({ root, id, signal, onProgress, maxBytesPerSec = 0 }) {
  const v = get(id);
  if (!v) throw new Error('Unknown model.');
  if (isImportOnly(v)) throw new Error('This model has no verified download source. Use Import to add an ONNX file you obtained yourself.');
  const total = totalBytes(v);
  const emit = (status, extra) => onProgress && onProgress({ id, status, totalBytes: total, ...(extra || {}) });
  let base = 0;
  try {
    for (const f of v.files) {
      let ok = false;
      try { ok = (await fsp.stat(fileOf(root, f))).size === f.bytes; } catch { /* needs download */ }
      if (ok) { base += f.bytes; continue; }
      await dl.downloadFile(
        { url: f.url, dest: fileOf(root, f), size: f.bytes, sha256: f.sha256, name: f.name },
        {
          signal, opts: { maxBytesPerSec },
          onProgress: (p) => {
            const done = base + Math.min(p.done || 0, f.bytes);
            emit(p.phase === 'verifying' ? 'verifying' : 'downloading', { downloadedBytes: done, percent: Math.round((done / total) * 1000) / 10, speedBps: Math.round(p.speed || 0) });
          },
        },
      );
      const st = await fsp.stat(fileOf(root, f));
      if (st.size !== f.bytes) throw new Error(`${f.name} has the wrong size after download. Press Download again.`);
      base += f.bytes;
    }
    emit('complete', { downloadedBytes: total, percent: 100 });
  } catch (err) {
    emit(err && err.aborted ? 'paused' : 'error', { error: err && err.message ? err.message : String(err) });
    throw err;
  }
}

async function remove(root, id) {
  const v = get(id);
  if (!v) return false;
  for (const f of v.files) for (const s of ['', '.part', '.part.state', '.meta.json']) await fsp.rm(`${fileOf(root, f)}${s}`, { force: true });
  return true;
}

/** Copies a user-chosen .onnx file into the models folder, recording its real size and SHA-256 (no network). */
async function importFile({ root, id, src }) {
  const v = get(id);
  if (!v || !isImportOnly(v)) throw new Error('This model cannot be imported.');
  const st = await fsp.stat(src);
  if (!st.isFile() || st.size < 1024) throw new Error('That file is empty or too small to be a model.');
  const head = Buffer.alloc(16); const fh = await fsp.open(src, 'r'); try { await fh.read(head, 0, 16, 0); } finally { await fh.close(); }
  if (head[0] !== 0x08) throw new Error('That does not look like an ONNX model file (.onnx).');   // ONNX protobuf starts with the ir_version field
  const dest = fileOf(root, v.files[0]); await fsp.mkdir(path.dirname(dest), { recursive: true });
  const crypto = require('crypto'), fs = require('fs'), h = crypto.createHash('sha256');
  await new Promise((res, rej) => { const rs = fs.createReadStream(src), ws = fs.createWriteStream(`${dest}.part`); rs.on('data', (c) => h.update(c)); rs.on('error', rej); ws.on('error', rej); ws.on('finish', res); rs.pipe(ws); });
  await fsp.rename(`${dest}.part`, dest);
  const meta = { sha256: h.digest('hex'), bytes: st.size, importedFrom: path.basename(src), importedAt: new Date().toISOString() };
  await fsp.writeFile(`${dest}.meta.json`, JSON.stringify(meta));
  return meta;
}

module.exports = { importFile, VISION, get, dirOf, fileOf, servableFile, list, download, remove, totalBytes };
