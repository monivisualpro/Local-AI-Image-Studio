'use strict';
/**
 * electron/modelStore.cjs
 * Downloads, verifies and manages model files on disk:
 *   <modelsRoot>/<modelId>/<component>/<file>   +   <modelsRoot>/<modelId>/.model.json (written only when COMPLETE)
 * A model is "installed" only when the manifest exists, every file is present with the right size and
 * nothing is left half-downloaded, so an interrupted download never looks ready.
 */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const engine = require('./downloadEngine.cjs');
const hf = require('./hf.cjs');
const cat = require('./catalog.cjs');

const MANIFEST = '.model.json';
const listingCache = new Map(); // repo -> { at, files }

async function listRepo(repo, token) {
  const hit = listingCache.get(repo);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.files;
  const files = await hf.fetchTree(repo, token);
  listingCache.set(repo, { at: Date.now(), files });
  return files;
}

async function listingsFor(model, choices, token) {
  const trees = {};
  for (const repo of cat.reposFor(model, choices)) trees[repo] = await listRepo(repo, token);
  return trees;
}

/** Live information for the download dialog: real quant sizes, availability, and the planned total. */
async function inspect(model, choices, token) {
  const repos = new Set();
  for (const spec of Object.values(model.components)) {
    repos.add(spec.repo);
    for (const q of spec.quants || []) if (q.repo) repos.add(q.repo);
  }
  const trees = {};
  const problems = [];
  for (const repo of repos) {
    try { trees[repo] = await listRepo(repo, token); } catch (err) { problems.push({ repo, code: err.code || 'error', message: err.message }); }
  }
  let plan = null;
  let planError = null;
  try { plan = cat.buildPlan(model, choices, trees); } catch (err) { planError = { message: err.message, code: err.code, available: err.available || [] }; }
  return { options: cat.describeOptions(model, trees), plan, planError, problems };
}

function modelDir(root, id) {
  return path.join(root, id);
}

async function exists(p) {
  try { await fsp.access(p); return true; } catch { return false; }
}

async function readManifest(dir) {
  try { return JSON.parse(await fsp.readFile(path.join(dir, MANIFEST), 'utf8')); } catch { return null; }
}

async function walk(dir) {
  const out = [];
  async function rec(d, rel) {
    let entries = [];
    try { entries = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await rec(abs, r);
      else if (e.isFile()) { try { out.push({ rel: r, size: (await fsp.stat(abs)).size }); } catch { /* vanished */ } }
    }
  }
  await rec(dir, '');
  return out;
}

/**
 * State of one model folder.
 * @returns {{state:'none'|'partial'|'installed', missing:string[], bytes:number, paths:Record<string,string>, choices?:object}}
 */
async function inspectFolder(root, id) {
  const dir = modelDir(root, id);
  if (!(await exists(dir))) return { state: 'none', missing: [], bytes: 0, paths: {} };
  const files = (await walk(dir)).filter((f) => f.rel !== MANIFEST);
  const manifest = await readManifest(dir);
  const bytes = files.reduce((s, f) => s + f.size, 0);
  const missing = [];
  const paths = {};
  for (const f of files) if (/\.part(\.state)?$/.test(f.rel) && !/\.state$/.test(f.rel)) missing.push(`${f.rel.replace(/\.part$/, '')} (unfinished)`);
  if (!manifest) return { state: files.length ? 'partial' : 'none', missing: missing.length ? missing : files.length ? ['download not finished'] : [], bytes, paths };
  const have = new Map(files.map((f) => [f.rel, f.size]));
  for (const rec of manifest.files || []) {
    const size = have.get(rec.rel);
    if (size == null) missing.push(rec.rel);
    else if (rec.size && size !== rec.size) missing.push(`${rec.rel} (wrong size)`);
    else paths[rec.component] = path.join(dir, ...rec.rel.split('/'));
  }
  return { state: missing.length ? 'partial' : 'installed', missing, bytes, paths, choices: manifest.choices, completedAt: manifest.completedAt };
}

/** All models (catalog + custom) with their state. */
async function listInstalled(root, custom = []) {
  const result = {};
  for (const m of cat.allModels([])) result[m.id] = await inspectFolder(root, m.id);
  for (const c of custom) {
    const missing = [];
    const paths = {};
    for (const [key, p] of Object.entries(c.files || {})) { if (await exists(p)) paths[key] = p; else missing.push(p); }
    result[c.id] = { state: missing.length ? 'partial' : 'installed', missing, bytes: 0, paths, custom: true };
  }
  return result;
}

/**
 * Downloads the files for one model (resumes automatically; finished files are skipped).
 * onProgress receives the shape the UI shows: percent, speed, eta, per-file rows...
 */
/** Turns "HTTP 401 for https://huggingface.co/<repo>/resolve/..." into something a person can act on. */
function friendlyDownloadError(err) {
  const msg = err && err.message ? String(err.message) : '';
  const m = msg.match(/HTTP (401|403) for https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/[^/]+\/([^?\s]+)/);
  if (!m) return null;
  return `Hugging Face refused access to ${m[3].split('/').pop()} (repository ${m[2]} is gated or needs a login). Your other files are kept. Add a free Hugging Face access token in Models ▸ Environment and accept the model's terms on its Hugging Face page, then press Download again.`;
}

async function download({ root, model, choices = {}, token, signal, onProgress, maxBytesPerSec = 0 }) {
  const trees = await listingsFor(model, choices, token);
  const plan = cat.buildPlan(model, choices, trees);
  const dir = modelDir(root, model.id);
  await fsp.mkdir(dir, { recursive: true });

  // switching quantization: remove the old, different files of the same component so disk is not wasted
  const previous = await readManifest(dir);
  if (previous) {
    const keep = new Set(plan.files.map((f) => f.rel));
    for (const rec of previous.files || []) if (!keep.has(rec.rel)) await fsp.rm(path.join(dir, ...rec.rel.split('/')), { force: true });
    await fsp.rm(path.join(dir, MANIFEST), { force: true });
  }

  // Small files first: a gated or missing file then fails in seconds, before any multi-GB download has started.
  const ordered = [...plan.files].sort((a, b) => (a.size || 0) - (b.size || 0));
  const jobs = ordered.map((f) => ({
    url: hf.resolveUrl(f.repo, f.path),
    dest: path.join(dir, ...f.rel.split('/')),
    size: f.size,
    sha256: f.sha256,
    name: f.rel,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }));

  let last = null;
  const emit = (status, extra) => {
    if (!onProgress) return;
    const p = last || {};
    onProgress({
      modelId: model.id,
      status,
      totalBytes: p.totalBytes || plan.totalBytes,
      downloadedBytes: p.doneBytes || 0,
      percent: p.percent ? Math.min(100, Math.round(p.percent * 10) / 10) : 0,
      speedBps: Math.round(p.speed || 0),
      etaSeconds: p.etaSeconds == null ? null : Math.round(p.etaSeconds),
      resumedBytes: p.resumedBytes || 0,
      connections: p.connections || 0,
      files: (p.files || []).map((f) => ({ name: f.name, done: f.done, total: f.total, status: f.status, speed: Math.round(f.speed || 0) })),
      ...(extra || {}),
    });
  };

  try {
    await engine.downloadAll(jobs, { signal, maxBytesPerSec, onProgress: (p) => { last = p; emit('downloading'); } });
    const manifest = {
      modelId: model.id,
      choices,
      completedAt: new Date().toISOString(),
      files: plan.files.map((f) => ({ component: f.component, rel: f.rel, repo: f.repo, path: f.path, size: f.size })),
    };
    const state = await inspectFolder(root, model.id); // no manifest yet: only .part files matter here
    if (state.missing.some((m) => /unfinished/.test(m))) throw new Error('A file is still unfinished. Press Download again to retry.');
    await fsp.writeFile(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2), 'utf8');
    const final = await inspectFolder(root, model.id);
    if (final.state !== 'installed') throw new Error(`The download finished but these parts are missing: ${final.missing.slice(0, 4).join(', ')}.`);
    emit('complete', { percent: 100, etaSeconds: 0, downloadedBytes: plan.totalBytes, totalBytes: plan.totalBytes });
    return { plan, state: final };
  } catch (err) {
    const friendly = friendlyDownloadError(err);
    if (friendly && err && !err.aborted) err.message = friendly;
    emit(err && err.aborted ? 'paused' : 'error', { error: err && err.message ? err.message : String(err) });
    throw err;
  }
}

async function remove(root, id) {
  await fsp.rm(modelDir(root, id), { recursive: true, force: true });
  return true;
}

async function diskUsage(root) {
  let total = 0;
  try {
    for (const e of await fsp.readdir(root, { withFileTypes: true })) if (e.isDirectory()) total += (await walk(path.join(root, e.name))).reduce((s, f) => s + f.size, 0);
  } catch { /* no models yet */ }
  return total;
}

module.exports = {
  friendlyDownloadError, inspect, inspectFolder, listInstalled, download, remove, diskUsage, listRepo, MANIFEST };
