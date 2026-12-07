'use strict';
/**
 * electron/upscaler.cjs
 * Image upscaling with ESRGAN-type models, run by the same stable-diffusion.cpp install that draws the pictures
 * (`sd-cli -M upscale --upscale-model <file>`), so there is nothing extra to install except the model file itself.
 *   - small catalog of verified models (size + SHA-256 pinned), downloaded with the resumable downloader
 *   - argument building / scale planning kept pure so it can be unit-tested without Electron
 */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');
const dl = require('./downloadEngine.cjs');

const REL = 'https://github.com/xinntao/Real-ESRGAN/releases/download';

const UPSCALERS = [
  {
    id: 'realesrgan-x4plus', name: 'Real-ESRGAN x4 Plus', native: 4, kind: 'photo',
    tagline: 'Best all-round choice: photos, people, posters, thumbnails, realistic art.',
    file: 'RealESRGAN_x4plus.pth', bytes: 67040989, sha256: '4fa0d38905f75ac06eb49a7951b426670021be3018265fd191d2125df9d682f1',
    url: `${REL}/v0.1.0/RealESRGAN_x4plus.pth`, license: 'BSD-3-Clause',
  },
  {
    id: 'realesrgan-x4plus-anime', name: 'Real-ESRGAN x4 Anime 6B', native: 4, kind: 'anime',
    tagline: 'Smaller and faster. Made for anime, cartoons, flat illustration and clean graphics.',
    file: 'RealESRGAN_x4plus_anime_6B.pth', bytes: 17938799, sha256: 'f872d837d3c90ed2e05227bed711af5671a6fd1c9f7d7e91c911a61f155e99da',
    url: `${REL}/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth`, license: 'BSD-3-Clause',
  },
];

const SCALES = [2, 3, 4, 8];
const MAX_SIDE = 16384; // longest output side we accept (memory and PNG limits)

const get = (id) => UPSCALERS.find((u) => u.id === id) || null;
const dirOf = (root) => path.join(root, '_upscalers');
const fileOf = (root, u) => path.join(dirOf(root), u.file);

/** Models are 4x. 2x/3x run once and are shrunk afterwards, 8x runs twice. */
function planScale(target, native = 4) {
  const t = Number(target);
  if (!SCALES.includes(t)) throw new Error('Pick 2x, 3x, 4x or 8x.');
  const repeats = t > native ? Math.ceil(Math.log(t) / Math.log(native)) : 1;
  const produced = native ** repeats;
  return { repeats, produced, resize: produced !== t };
}

function outputSize(w, h, target) { return { width: Math.round(w * target), height: Math.round(h * target) }; }

function buildUpscaleArgs({ modelFile, input, output, repeats = 1, tile = 128, threads = 0 }) {
  const a = ['-M', 'upscale', '--upscale-model', modelFile, '-i', input, '-o', output, '--upscale-repeats', String(repeats), '--upscale-tile-size', String(tile)];
  if (threads > 0) a.push('-t', String(threads));
  return a;
}

async function list(root) {
  const out = [];
  for (const u of UPSCALERS) {
    let state = 'none', bytes = 0;
    try {
      const st = await fsp.stat(fileOf(root, u));
      bytes = st.size;
      state = st.size === u.bytes ? 'installed' : 'none';
    } catch { /* not there */ }
    try { if (state === 'none') { const p = await fsp.stat(`${fileOf(root, u)}.part`); bytes = p.size; state = 'partial'; } } catch { /* no partial */ }
    const { url, sha256, ...pub } = u;
    out.push({ ...pub, state, downloadedBytes: bytes });
  }
  return out;
}

async function download({ root, id, signal, onProgress, maxBytesPerSec = 0 }) {
  const u = get(id);
  if (!u) throw new Error('Unknown upscaler.');
  const emit = (status, extra) => onProgress && onProgress({ id, status, totalBytes: u.bytes, ...(extra || {}) });
  let phase = 'downloading';
  try {
    await dl.downloadFile(
      { url: u.url, dest: fileOf(root, u), size: u.bytes, sha256: u.sha256, name: u.file },
      {
        signal, opts: { maxBytesPerSec },
        onProgress: (p) => {
          phase = p.phase || phase;
          emit(phase === 'verifying' ? 'verifying' : 'downloading', { downloadedBytes: Math.min(p.done || 0, u.bytes), percent: Math.round(Math.min(100, ((p.done || 0) / u.bytes) * 1000)) / 10, speedBps: Math.round(p.speed || 0) });
        },
      },
    );
    const st = await fsp.stat(fileOf(root, u));
    if (st.size !== u.bytes) throw new Error('The downloaded upscaler has the wrong size. Press Download again.');
    emit('complete', { downloadedBytes: u.bytes, percent: 100 });
  } catch (err) {
    emit(err && err.aborted ? 'paused' : 'error', { error: err && err.message ? err.message : String(err) });
    throw err;
  }
}

async function remove(root, id) {
  const u = get(id);
  if (!u) return false;
  await fsp.rm(fileOf(root, u), { force: true });
  await fsp.rm(`${fileOf(root, u)}.part`, { force: true });
  await fsp.rm(`${fileOf(root, u)}.part.state`, { force: true });
  return true;
}

/** Runs sd-cli once. Resolves when the output file exists; rejects with a readable message otherwise. */
function runUpscale({ cli, args, output, signal, onLine, timeoutMs = 30 * 60000 }) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(Object.assign(new Error('Cancelled'), { aborted: true }));
    let child;
    const tail = [];
    const push = (chunk) => {
      for (const line of String(chunk).split(/[\r\n]+/)) {
        const t = line.trim();
        if (!t) continue;
        tail.push(t); if (tail.length > 30) tail.shift();
        if (onLine) onLine(t);
      }
    };
    try { child = spawn(cli, args, { cwd: path.dirname(cli), windowsHide: true }); } catch (e) { return reject(e); }
    const kill = () => { try { child.kill(); } catch { /* gone */ } };
    const timer = setTimeout(() => { kill(); reject(new Error('Upscaling took more than 30 minutes and was stopped.')); }, timeoutMs);
    const onAbort = () => { kill(); };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', push);
    child.stderr.on('data', push);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal && signal.aborted) return reject(Object.assign(new Error('Cancelled'), { aborted: true }));
      if (code === 0 && fs.existsSync(output)) return resolve();
      const why = tail.filter((l) => /error|fail|out of memory|cuda|vulkan|alloc/i.test(l)).slice(-3).join(' | ') || tail.slice(-2).join(' | ');
      reject(new Error(`The upscaler stopped (code ${code}).${why ? ` ${why}` : ''} If this was a memory error, try a smaller scale.`));
    });
  });
}

module.exports = { UPSCALERS, SCALES, MAX_SIDE, get, dirOf, fileOf, planScale, outputSize, buildUpscaleArgs, list, download, remove, runUpscale };
