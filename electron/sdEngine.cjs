'use strict';
/**
 * electron/sdEngine.cjs
 * Installs and manages the stable-diffusion.cpp engine (the program that actually draws the images).
 *   - picks the right build for this PC (CUDA 12 / Vulkan / CPU / Metal)
 *   - downloads it with the resumable multi-connection engine, verifies SHA-256, unpacks, and checks it starts
 *   - falls back to the next build if the first cannot start (e.g. no usable CUDA driver)
 * No Python, no PyTorch: a few tens of MB instead of gigabytes.
 */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { execFile } = require('child_process');
const engine = require('./downloadEngine.cjs');
const { extractZip } = require('./unzip.cjs');
const pins = require('./enginePins.json');

const REPO = 'leejet/stable-diffusion.cpp';
const GH = 'https://github.com';

/* ----------------------------- which build to use ---------------------------- */

const VARIANTS = {
  cuda12: {
    label: 'NVIDIA GPU (CUDA 12)', detail: 'Fastest on GeForce/RTX cards. Needs a reasonably recent NVIDIA driver.',
    platform: 'win32', assets: [/-bin-win-cuda12-x64\.zip$/, /^cudart-sd-bin-win-cu12-x64\.zip$/],
  },
  vulkan: {
    label: 'GPU (Vulkan)', detail: 'Works on NVIDIA, AMD and Intel graphics cards.',
    platform: ['win32', 'linux'], assets: { win32: [/-bin-win-vulkan-x64\.zip$/], linux: [/-bin-Linux-Ubuntu-[\d.]+-x86_64-vulkan\.zip$/] },
  },
  metal: {
    label: 'Apple GPU (Metal)', detail: 'Uses the GPU of Apple Silicon Macs.',
    platform: 'darwin', assets: [/-bin-Darwin-macOS-[\d.]+-arm64\.zip$/],
  },
  cpu: {
    label: 'CPU only', detail: 'Works everywhere but is much slower.',
    platform: ['win32', 'linux'], assets: { win32: [/-bin-win-cpu-x64\.zip$/], linux: [/-bin-Linux-Ubuntu-[\d.]+-x86_64\.zip$/] },
  },
};

/** Ordered list (best first) of builds that suit this machine. */
function recommendVariants(hw) {
  const { platform, arch } = hw;
  const gpus = hw.gpus || [];
  const nvidia = gpus.some((g) => g.vendor === 'nvidia');
  const anyGpu = gpus.some((g) => ['nvidia', 'amd', 'intel'].includes(g.vendor));
  let ids = [];
  if (platform === 'darwin') ids = arch === 'arm64' ? ['metal'] : [];
  else if (arch !== 'x64') ids = [];
  else if (platform === 'win32') ids = nvidia ? ['cuda12', 'vulkan', 'cpu'] : anyGpu ? ['vulkan', 'cpu'] : ['cpu'];
  else if (platform === 'linux') ids = anyGpu ? ['vulkan', 'cpu'] : ['cpu'];
  return ids.map((id) => ({ id, ...VARIANTS[id] }));
}

function assetPatterns(variantId, platform) {
  const v = VARIANTS[variantId];
  if (!v) throw new Error(`Unknown engine build "${variantId}".`);
  return Array.isArray(v.assets) ? v.assets : v.assets[platform] || [];
}

function pickAssets(variantId, platform, assets) {
  const patterns = assetPatterns(variantId, platform);
  const picked = [];
  for (const re of patterns) {
    const hit = assets.find((a) => re.test(a.name));
    if (!hit) throw new Error(`The latest release has no "${VARIANTS[variantId].label}" build for this system (looked for ${re}).`);
    picked.push(hit);
  }
  return picked;
}

/* ------------------------------- release lookup ------------------------------ */

function parseAssetsHtml(html, tag) {
  const out = [];
  const re = new RegExp(`/${REPO.replace('/', '\\/')}/releases/download/${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/([^"]+)"`, 'g');
  let m;
  while ((m = re.exec(html))) {
    const name = decodeURIComponent(m[1]);
    if (out.some((a) => a.name === name)) continue;
    const after = html.slice(m.index, m.index + 4000);
    const next = /releases\/download\//.exec(after.slice(30));
    const window = next ? after.slice(0, next.index + 30) : after;
    const sha = /sha256:([0-9a-f]{64})/.exec(window);
    out.push({ name, url: `${GH}/${REPO}/releases/download/${tag}/${m[1]}`, sha256: sha ? sha[1] : undefined });
  }
  return out;
}

async function fetchText(url, signal, timeoutMs = 25000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const relay = () => ac.abort();
  if (signal) signal.addEventListener('abort', relay, { once: true });
  try {
    const res = await engine.fetch(url, { headers: { 'User-Agent': 'local-ai-image-studio' }, redirect: 'follow', signal: ac.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return { text: await res.text(), url: res.url };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', relay);
  }
}

function pinnedRelease(note) {
  const assets = Object.entries(pins.assets).map(([name, sha256]) => ({ name, sha256, url: `${GH}/${REPO}/releases/download/${pins.tag}/${encodeURIComponent(name)}` }));
  return { tag: pins.tag, assets, source: 'pinned', note };
}

/**
 * channel 'tested' (default): the exact engine version this app's commands were verified against.
 * channel 'latest': newest GitHub release (scraped from the public page), falling back to the tested one.
 * The engine changes its options often, so staying on the tested version avoids surprises.
 */
async function resolveRelease(signal, channel = 'latest') {
  if (channel === 'tested') return { ...pinnedRelease(''), source: 'tested' };
  try {
    const landing = await fetchText(`${GH}/${REPO}/releases/latest`, signal);
    const tag = decodeURIComponent((/\/releases\/tag\/([^/?#]+)/.exec(landing.url) || [])[1] || '');
    if (!tag) throw new Error('could not read the latest release tag');
    const page = await fetchText(`${GH}/${REPO}/releases/expanded_assets/${tag}`, signal);
    const assets = parseAssetsHtml(page.text, tag);
    if (!assets.length) throw new Error('release page listed no files');
    return { tag, assets, source: 'latest' };
  } catch (err) {
    if (err && (err.aborted || err.name === 'AbortError') && signal && signal.aborted) throw err;
    return pinnedRelease(`Could not reach GitHub's release page (${err.message}); using a built-in known-good version.`);
  }
}

/* ------------------------------------ manager --------------------------------- */

function run(cmd, args, timeoutMs = 25000) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: `${stdout || ''}${stderr || ''}` }));
    } catch (e) {
      resolve({ code: 1, out: String(e.message || e) });
    }
  });
}

class EngineManager {
  /** @param {{root:string, emit?:Function, maxBytesPerSec?:number, verify?:(exe:string)=>Promise<{ok:boolean,out:string}>}} o */
  constructor({ root, emit, maxBytesPerSec = 0, verify }) {
    this.root = root;
    this.emitFn = emit || (() => {});
    this.maxBytesPerSec = maxBytesPerSec;
    this.verifyFn = verify || (async (exe) => { const r = await run(exe, ['--version']); return { ok: r.code === 0, out: r.out }; });
    this.job = null;
  }

  get statePath() { return path.join(this.root, 'engine.json'); }
  installDir(tag, variant) { return path.join(this.root, 'bin', `${variant}-${tag}`); }

  readState() {
    try { return JSON.parse(fs.readFileSync(this.statePath, 'utf8')); } catch { return null; }
  }

  exeName(name) { return process.platform === 'win32' ? `${name}.exe` : name; }

  paths() {
    const st = this.readState();
    if (!st) return null;
    const server = path.join(st.dir, this.exeName('sd-server'));
    const cli = path.join(st.dir, this.exeName('sd-cli'));
    if (!fs.existsSync(server)) return null;
    return { server, cli, dir: st.dir, tag: st.tag, variant: st.variant };
  }

  async status(hw) {
    const p = this.paths();
    const st = this.readState();
    return {
      installed: p ? { tag: p.tag, variant: p.variant, variantLabel: (VARIANTS[p.variant] || {}).label || p.variant, dir: p.dir, installedAt: st.installedAt } : null,
      recommended: hw ? recommendVariants(hw) : [],
      running: this.job ? this.snapshot() : null,
    };
  }

  snapshot() { return this.job ? { ...this.job.view } : null; }

  push(patch, force = false) {
    if (!this.job) return;
    Object.assign(this.job.view, patch);
    const now = Date.now();
    if (!force && now - (this.job.last || 0) < 120) return;
    this.job.last = now;
    this.emitFn({ type: 'progress', ...this.job.view });
  }

  pause() { if (this.job) { this.job.paused = true; this.job.controller.abort(); return true; } return false; }

  /**
   * @param {{variant?:string, hw:object}} opts  variant 'auto' (default) walks the recommended list until one starts.
   */
  async install({ variant = 'auto', hw, channel = 'tested' }) {
    if (this.job) return { ok: false, error: 'The engine is already being installed.' };
    const controller = new AbortController();
    const view = { state: 'running', step: 'resolve', message: 'Looking up the latest engine...', percent: 0, speedBps: 0, etaSeconds: null, downloadedBytes: 0, totalBytes: 0, resumedBytes: 0, connections: 0, files: [], variant: null, tag: null, note: '' };
    this.job = { controller, view, paused: false, last: 0 };
    this.push({}, true);
    const signal = controller.signal;
    try {
      const release = await resolveRelease(signal, channel);
      this.push({ tag: release.tag, note: release.note || '' }, true);
      const candidates = variant === 'auto' ? recommendVariants(hw).map((v) => v.id) : [variant];
      if (!candidates.length) throw new Error(`No prebuilt engine exists for this system (${hw.platform}/${hw.arch}). You can build stable-diffusion.cpp yourself and use "Use my own engine" in Settings.`);

      let lastError = null;
      for (const id of candidates) {
        try {
          const result = await this.installVariant(id, release, hw, signal);
          this.push({ state: 'done', step: 'done', percent: 100, message: `Engine ready: ${VARIANTS[id].label}.`, variant: id }, true);
          return this.finish({ ok: true, variant: id, tag: release.tag, fellBackFrom: lastError ? candidates[0] : null, ...result });
        } catch (err) {
          if (err && (err.aborted || signal.aborted)) throw err;
          lastError = err;
          if (err && err.code !== 'engine-start-failed') throw err; // network/disk problems: do not silently try another build
          this.push({ note: `${VARIANTS[id].label} could not start (${String(err.message).slice(0, 120)}). Trying the next option...` }, true);
        }
      }
      throw lastError || new Error('No engine build could be started.');
    } catch (err) {
      if (err && (err.aborted || signal.aborted)) {
        this.push({ state: this.job.paused ? 'paused' : 'cancelled', message: this.job.paused ? 'Paused - progress is saved. Press Resume to continue.' : 'Cancelled.' }, true);
        return this.finish({ ok: false, paused: this.job.paused });
      }
      this.push({ state: 'error', message: err && err.message ? err.message : String(err) }, true);
      return this.finish({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  }

  finish(result) {
    const view = this.job ? { ...this.job.view } : {};
    this.emitFn({ type: 'finished', ...view, result });
    this.job = null;
    return result;
  }

  async installVariant(id, release, hw, signal) {
    const picked = pickAssets(id, hw.platform, release.assets);
    this.push({ step: 'download', variant: id, message: `Downloading ${VARIANTS[id].label}...`, percent: 0 }, true);
    const dlDir = path.join(this.root, 'downloads');
    const jobs = picked.map((a) => ({ url: a.url, dest: path.join(dlDir, a.name), sha256: a.sha256, name: a.name }));
    await engine.downloadAll(jobs, {
      signal, maxBytesPerSec: this.maxBytesPerSec, connectionsPerFile: 8, maxConnections: 16, fileConcurrency: 2,
      beforeStart: async ({ remainingBytes }) => {
        const free = await engine.freeBytes(dlDir);
        if (free < remainingBytes * 3 + 256 * 1024 * 1024) {
          const e = new Error(`Not enough free disk space for the engine (about ${((remainingBytes * 3) / 1024 ** 3).toFixed(1)} GB needed).`);
          e.fatal = true;
          throw e;
        }
      },
      onProgress: (p) => this.push({
        step: 'download', percent: Math.min(90, p.percent * 0.9), speedBps: p.speed, etaSeconds: p.etaSeconds == null ? null : Math.round(p.etaSeconds),
        downloadedBytes: p.doneBytes, totalBytes: p.totalBytes, resumedBytes: p.resumedBytes, connections: p.connections || 0,
        files: p.files.map((f) => ({ name: f.name, done: f.done, total: f.total, status: f.status, speed: Math.round(f.speed || 0) })),
        message: `Downloading ${(p.doneBytes / 1048576).toFixed(0)} of ${(p.totalBytes / 1048576).toFixed(0)} MB`,
      }),
    });

    this.push({ step: 'extract', message: 'Unpacking the engine...', percent: 92, speedBps: 0, etaSeconds: null }, true);
    const dir = this.installDir(release.tag, id);
    const tmp = `${dir}.tmp`;
    await fsp.rm(tmp, { recursive: true, force: true });
    for (const a of picked) {
      await extractZip(path.join(dlDir, a.name), tmp, { signal, onProgress: (d, t) => this.push({ percent: 92 + (d / t) * 5 }) });
    }
    const found = await findExe(tmp, this.exeName('sd-server'));
    if (!found) throw new Error('The downloaded engine does not contain sd-server. Please try again or choose another build.');
    const root = path.dirname(found);

    this.push({ step: 'verify', message: 'Checking that the engine starts...', percent: 98 }, true);
    const cli = path.join(root, this.exeName('sd-cli'));
    const check = await this.verifyFn(fs.existsSync(cli) ? cli : found);
    if (!check.ok) {
      await fsp.rm(tmp, { recursive: true, force: true });
      const e = new Error(`the engine did not start: ${String(check.out || '').trim().split('\n').slice(-2).join(' ').slice(0, 200) || 'unknown reason'}`);
      e.code = 'engine-start-failed';
      throw e;
    }

    const previous = this.readState();
    await fsp.rm(dir, { recursive: true, force: true });
    await fsp.rename(root === tmp ? tmp : root, dir).catch(async () => { await fsp.cp(root, dir, { recursive: true }); });
    await fsp.rm(tmp, { recursive: true, force: true });
    await fsp.mkdir(this.root, { recursive: true });
    await fsp.writeFile(this.statePath, JSON.stringify({ tag: release.tag, variant: id, dir, installedAt: new Date().toISOString(), source: release.source }, null, 2), 'utf8');
    if (previous && previous.dir && previous.dir !== dir) await fsp.rm(previous.dir, { recursive: true, force: true }); // keep only one build
    for (const a of picked) await fsp.rm(path.join(dlDir, a.name), { force: true });
    return { dir };
  }

  async remove() {
    const st = this.readState();
    if (st && st.dir) await fsp.rm(st.dir, { recursive: true, force: true });
    await fsp.rm(this.statePath, { force: true });
    return true;
  }

  /** Devices the engine can use, e.g. [{backend:'CUDA0', name:'NVIDIA GeForce RTX 4070'}]. */
  async listDevices() {
    const p = this.paths();
    if (!p || !fs.existsSync(p.cli)) return [];
    const r = await run(p.cli, ['--list-devices'], 20000);
    return r.out.split(/\r?\n/).map((l) => /^([A-Za-z]+\d*)\t(.+)$/.exec(l)).filter(Boolean).map((m) => ({ backend: m[1], name: m[2].trim() }));
  }

  /** Is a newer engine available? (never throws) */
  async checkUpdate(signal) {
    const st = this.readState();
    try {
      const rel = await resolveRelease(signal, 'latest');
      return { latest: rel.tag, tested: pins.tag, installed: st ? st.tag : null, updateAvailable: Boolean(st && rel.source === 'latest' && rel.tag !== st.tag) };
    } catch {
      return { latest: null, installed: st ? st.tag : null, updateAvailable: false };
    }
  }
}

async function findExe(dir, name) {
  let entries = [];
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of entries) if (e.isFile() && e.name === name) return path.join(dir, e.name);
  for (const e of entries) if (e.isDirectory()) { const hit = await findExe(path.join(dir, e.name), name); if (hit) return hit; }
  return null;
}

module.exports = { TESTED_TAG: pins.tag, EngineManager, VARIANTS, recommendVariants, pickAssets, parseAssetsHtml, resolveRelease, REPO };
