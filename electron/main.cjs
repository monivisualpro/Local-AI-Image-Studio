'use strict';
// electron/main.cjs - Local AI Image Studio (main process)
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, nativeImage, net, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const downloadEngine = require('./downloadEngine.cjs');
const hardware = require('./hardware.cjs');
const cat = require('./catalog.cjs');
const store = require('./modelStore.cjs');
const { Config } = require('./config.cjs');
const { Gallery, readPngText } = require('./gallery.cjs');
const { EngineManager, recommendVariants, TESTED_TAG } = require('./sdEngine.cjs');
const { SdServer } = require('./sdServer.cjs');
const stale = require('./stale.cjs');
const { importPromptFile } = require('./batchImport.cjs');
const upscaler = require('./upscaler.cjs');
const vision = require('./vision.cjs');
// Keeps the last 400 console lines so Help ▸ Environment Diagnostics can show them (nothing is written to disk or sent anywhere).
const LOG_RING = [];
for (const lvl of ['log', 'warn', 'error']) { const orig = console[lvl].bind(console); console[lvl] = (...a) => { try { LOG_RING.push(`${new Date().toISOString()} ${lvl} ${a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? x.message : JSON.stringify(x))).join(' ')}`.slice(0, 600)); if (LOG_RING.length > 400) LOG_RING.shift(); } catch { /* never break logging */ } orig(...a); }; }
const { isSupportedFontFile } = require('./fontCheck.cjs');
const os = require('os');

protocol.registerSchemesAsPrivileged([
  { scheme: 'studio', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, bypassCSP: true } },
]);

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
let mainWindow = null;
let config, gallery, engine, server;
const jobs = { gen: null, up: null, downloads: new Map(), upDownloads: new Map(), visionDownloads: new Map() };

const send = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

/* ------------------------------ paths & services ------------------------------ */

const modelsRoot = () => config.get().modelsPath || path.join(app.getPath('userData'), 'models');
const outputsRoot = () => config.get().outputsPath || path.join(app.getPath('pictures'), 'Local AI Image Studio');

function initServices() {
  const userData = app.getPath('userData');
  config = new Config(path.join(userData, 'config.json'));
  gallery = new Gallery({
    indexPath: path.join(userData, 'gallery.json'),
    outputsDir: outputsRoot,
    thumbsDir: path.join(userData, 'thumbs'),
    makeThumb: (png) => {
      const img = nativeImage.createFromBuffer(png);
      if (img.isEmpty()) return null;
      const { width } = img.getSize();
      return (width > 360 ? img.resize({ width: 360, quality: 'good' }) : img).toJPEG(82);
    },
  });
  gallery.prune();
  engine = new EngineManager({ root: path.join(userData, 'engine'), maxBytesPerSec: config.get().downloadLimitBps, emit: (e) => send('engine:progress', e) });
  server = new SdServer({ emit: (e) => send('server:event', e), pidFile: path.join(userData, 'server.pid') });
  server.idleMinutes = config.get().idleMinutes;
}

function serverPath() {
  const custom = config.get().customServerPath;
  if (custom && fs.existsSync(custom)) return custom;
  const p = engine.paths();
  return p ? p.server : null;
}

/* ---------------------------------- network ----------------------------------- */

async function configureNetwork() {
  try {
    const verdict = String(await session.defaultSession.resolveProxy('https://huggingface.co')).split(';')[0].trim();
    if (/^(PROXY|HTTPS|HTTP)\s+\S+$/i.test(verdict)) downloadEngine.setFetch((url, init) => net.fetch(url, init)); // honour system proxy
  } catch { /* direct */ }
}

/* ---------------------------------- catalog ----------------------------------- */

function customModels() { return config.get().customModels || []; }

/** Wraps a user-added local model so it behaves like a catalog entry. */
function expandCustom(c) {
  const components = {};
  for (const [key, p] of Object.entries(c.files || {})) {
    const kind = key === 'model' ? 'model' : key;
    components[key] = { kind, label: key, repo: 'local', file: path.basename(p), gb: 0 };
  }
  return {
    id: c.id, name: c.name, tagline: 'Your own model files', vendor: 'Local', family: 'custom', custom: true,
    tasks: ['txt2img', 'img2img'], license: { name: 'Unknown (your files)', commercial: false }, badges: ['Custom'],
    hardware: { minVramGB: 6, recVramGB: 10, minRamGB: 12 },
    defaults: { steps: c.steps || 20, cfg: c.cfg || 5, sampler: 'euler', width: 1024, height: 1024, strength: 0.7, negativePrompt: true },
    flags: ['--diffusion-fa'], components, files: c.files,
  };
}

function findModel(id) {
  const base = cat.getModel(id);
  if (base) return base;
  const c = customModels().find((m) => m.id === id);
  return c ? expandCustom(c) : null;
}

async function catalogList() {
  const [hw, installed] = await Promise.all([hardware.detect(), store.listInstalled(modelsRoot(), customModels())]);
  const out = [];
  for (const m of [...cat.catalog.models, ...customModels().map(expandCustom)]) {
    const st = installed[m.id] || { state: 'none', missing: [], paths: {} };
    out.push({ ...m, state: st.state, missing: st.missing, bytes: st.bytes || 0, choices: st.choices || null, fit: cat.estimateFit(m, null, hw), downloading: jobs.downloads.has(m.id) });
  }
  return out;
}

/* -------------------------------- generation ---------------------------------- */

function randomSeed() { return crypto.randomInt(0, 2 ** 31 - 1); }

const withTimeout = (promise, ms, label) => new Promise((resolve, reject) => {
  const t = setTimeout(() => { const e = new Error(`${label} took longer than ${Math.round(ms / 1000)} s`); e.timeout = true; reject(e); }, ms);
  promise.then((v) => { clearTimeout(t); resolve(v); }, (err) => { clearTimeout(t); reject(err); });
});
const setPhase = (name) => { if (jobs.gen) { jobs.gen.phase = name; jobs.gen.phaseAt = Date.now(); } console.log(`[gen] ${new Date().toISOString()} ${name}`); };

async function runGeneration({ modelId, params }) {
  if (jobs.gen) return { ok: false, error: 'Another image is still being generated.' };
  const model = findModel(modelId);
  if (!model) return { ok: false, error: 'That model is not in the catalog.' };

  const installed = await store.listInstalled(modelsRoot(), customModels());
  const st = installed[modelId];
  if (!st || st.state !== 'installed') return { ok: false, code: 'model-missing', error: `${model.name} is not fully downloaded yet. Open Models to download or repair it.` };
  const exe = serverPath();
  if (!exe) return { ok: false, code: 'engine-missing', error: 'The image engine is not installed yet. Open Settings and press "Install engine".' };
  const usingCustomEngine = Boolean(config.get().customServerPath && fs.existsSync(config.get().customServerPath));
  const tooOld = usingCustomEngine ? null : cat.engineProblem(model, (engine.readState() || {}).tag);
  if (tooOld) return { ok: false, code: 'engine-too-old', error: tooOld };

  const genId = crypto.randomUUID();
  const controller = new AbortController();
  jobs.gen = { id: genId, controller };
  const emit = (evt) => send('gen:event', { genId, ...evt });
  try {
    const cfg = config.get();
    const args = cat.buildServerArgs(model, st.paths, { port: 0, memoryMode: cfg.memoryMode, threads: cfg.threads });
    const signature = server.signatureOf(model, st.paths, cfg.memoryMode, [exe]);
    const needsLoad = !(server.state === 'ready' && server.signature === signature);
    emit({ type: 'stage', stage: needsLoad ? 'loading-model' : 'queued' });
    setPhase(needsLoad ? 'loading the model into the engine' : 'starting');
    await server.ensure({ serverPath: exe, modelId, args, signature });
    config.patch({ lastModelId: modelId });

    const baseSeed = Number.isFinite(Number(params.seed)) && Number(params.seed) >= 0 ? Math.trunc(Number(params.seed)) : randomSeed();
    const body = cat.buildGenerateRequest(model, { ...params, seed: baseSeed });
    setPhase('engine is drawing');
    const result = await server.generate(body, {
      signal: controller.signal,
      onStage: (s) => emit({ type: 'stage', ...s }),
    });

    const items = [];
    for (let i = 0; i < result.images.length; i++) {
      setPhase(`saving image ${i + 1}/${result.images.length} (${(result.images[i].length / 1048576).toFixed(1)} MB) to ${outputsRoot()}`);
      const meta = {
        prompt: body.prompt, negative: body.negative_prompt || '', modelId, modelName: model.name, mode: params.mode || 'txt2img',
        width: cat.outputSize(body).width, height: cat.outputSize(body).height, seed: baseSeed + i, steps: body.sample_params.sample_steps, cfg: body.sample_params.guidance.txt_cfg,
        sampler: body.sample_params.sample_method, strength: body.strength ?? null, refCount: (body.ref_images || []).length, seconds: Math.round(result.seconds * 10) / 10,
        loras: (body.lora || []).map(l => ({ name: path.basename(String(l.path)), multiplier: l.multiplier })),
      };
      let item;
      try {
        item = await withTimeout(gallery.add(result.images[i], meta), 30000, 'Saving the image');
      } catch (e) {
        if (!e.timeout && !/EPERM|EACCES|ENOENT|EBUSY|EIO/.test(String(e.code || e.message))) throw e;
        // The output folder is blocked or very slow (OneDrive, antivirus "controlled folder access", a missing drive...).
        // Never lose the picture: save it in the app's own folder instead and tell the user.
        console.log(`[gen] primary save failed (${e.message}); using the fallback folder`);
        setPhase('saving to the fallback folder');
        const original = gallery.outputsDir;
        gallery.outputsDir = () => path.join(app.getPath('userData'), 'outputs');
        try { item = await withTimeout(gallery.add(result.images[i], meta), 30000, 'Saving the image to the fallback folder'); } finally { gallery.outputsDir = original; }
        send('gen:event', { genId, type: 'notice', message: `Your pictures folder (${outputsRoot()}) could not be written (${e.message}). The image was saved inside the app's own folder instead. Change the output folder in Settings.` });
      }
      const { file, thumb, ...pub } = item;
      items.push(pub);
    }
    setPhase('done');
    emit({ type: 'done', items, seconds: result.seconds });
    return { ok: true, items };
  } catch (err) {
    if (err && err.aborted) { emit({ type: 'cancelled' }); return { ok: false, cancelled: true }; }
    emit({ type: 'error', message: err.message, code: err.code });
    return { ok: false, error: err.message, code: err.code };
  } finally {
    jobs.gen = null;
  }
}


/* ---------------------------------- upscaling ---------------------------------- */

const upscalerRoot = () => modelsRoot();

async function runUpscale({ modelId, scale, itemId, dataUrl }) {
  if (jobs.up) return { ok: false, error: 'Another image is being upscaled.' };
  if (jobs.gen) return { ok: false, error: 'Wait for the current image to finish, then upscale.' };
  const u = upscaler.get(modelId);
  if (!u) return { ok: false, error: 'Pick an upscaler model.' };
  const modelFile = upscaler.fileOf(upscalerRoot(), u);
  if (!fs.existsSync(modelFile) || fs.statSync(modelFile).size !== u.bytes) return { ok: false, code: 'upscaler-missing', error: `${u.name} is not downloaded yet. Download it first.` };
  const p = engine.paths();
  if (!p || !fs.existsSync(p.cli)) return { ok: false, code: 'engine-missing', error: 'The image engine is not installed yet. Open Settings and press "Install engine".' };

  let png, source = null;
  if (itemId) {
    source = gallery.find(itemId);
    if (!source) return { ok: false, error: 'That image is no longer in the gallery.' };
    png = fs.readFileSync(source.file);
  } else png = dataUrlToBuffer(dataUrl);
  const img = nativeImage.createFromBuffer(png);
  if (img.isEmpty()) return { ok: false, error: 'That image could not be read.' };
  const size = img.getSize();
  const target = Number(scale);
  const plan = upscaler.planScale(target, u.native);
  const want = upscaler.outputSize(size.width, size.height, target);
  if (Math.max(want.width, want.height) > upscaler.MAX_SIDE) return { ok: false, error: `${want.width}x${want.height} is too large (limit ${upscaler.MAX_SIDE} px on the long side). Pick a smaller scale.` };

  const id = crypto.randomUUID();
  const controller = new AbortController();
  jobs.up = { id, controller };
  const emit = (evt) => send('upscale:event', { id, ...evt });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lais-up-'));
  const started = Date.now();
  try {
    emit({ type: 'stage', stage: 'preparing', message: 'Freeing the GPU…' });
    await server.stop('upscale'); // the drawing model is reloaded automatically for the next image
    const input = path.join(tmp, 'in.png');
    const output = path.join(tmp, 'out.png');
    fs.writeFileSync(input, png);
    const gpu = p.variant && p.variant !== 'cpu';
    const args = upscaler.buildUpscaleArgs({ modelFile, input, output, repeats: plan.repeats, tile: gpu ? 256 : 128, threads: config.get().threads || 0 });
    emit({ type: 'stage', stage: 'upscaling', message: `Upscaling ${size.width}x${size.height} → ${want.width}x${want.height}…` });
    await upscaler.runUpscale({ cli: p.cli, args, output, signal: controller.signal, onLine: (line) => console.log(`[upscale] ${line}`) });
    let out = fs.readFileSync(output);
    if (plan.resize) {
      emit({ type: 'stage', stage: 'resizing', message: `Fitting to ${want.width}x${want.height}…` });
      out = nativeImage.createFromBuffer(out).resize({ width: want.width, height: want.height, quality: 'best' }).toPNG();
    }
    emit({ type: 'stage', stage: 'saving', message: 'Saving…' });
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const base = source || {};
    const item = await withTimeout(gallery.add(out, {
      prompt: base.prompt || '', negative: base.negative || '', modelId: base.modelId || '', modelName: `Upscaled ${target}x · ${u.name}`,
      mode: base.mode || 'txt2img', width: want.width, height: want.height, seed: base.seed || 0, steps: base.steps || 0, cfg: base.cfg || 0, sampler: base.sampler || '',
      strength: null, refCount: 0, seconds, upscale: { from: itemId || null, scale: target, model: u.id },
    }), 60000, 'Saving the upscaled image');
    const { file, thumb, ...pub } = item;
    emit({ type: 'done', item: pub, seconds });
    return { ok: true, item: pub, seconds };
  } catch (err) {
    if (err && err.aborted) { emit({ type: 'cancelled' }); return { ok: false, cancelled: true }; }
    emit({ type: 'error', message: err.message });
    return { ok: false, error: err.message };
  } finally {
    jobs.up = null;
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temp */ }
  }
}

/* ------------------------------ design (poster / thumbnail) ------------------------------ */

const FONT_EXT = /\.(ttf|otf|woff2?|ttc)$/i;
const fontsDir = () => path.join(app.getPath('userData'), 'fonts');
const dataUrlToBuffer = (u) => {
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/s.exec(String(u || ''));
  if (!m) throw new Error('That is not an image.');
  return Buffer.from(m[2], 'base64');
};
const cleanFamily = (file) => path.basename(file).replace(FONT_EXT, '').replace(/["\\<>]/g, '').slice(0, 60) || 'Custom font';

function listUserFonts() {
  const dir = fontsDir();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => FONT_EXT.test(f)).map((f) => {
    const full = path.join(dir, f);
    let ok = false;
    try { const fd = fs.openSync(full, 'r'); const head = Buffer.alloc(12); fs.readSync(fd, head, 0, 12, 0); fs.closeSync(fd); ok = isSupportedFontFile(head); } catch { ok = false; }
    if (!ok) return { file: f, family: cleanFamily(f), mime: 'font/ttf', data: '', invalid: true };
    const mime = /\.woff2$/i.test(f) ? 'font/woff2' : /\.woff$/i.test(f) ? 'font/woff' : /\.otf$/i.test(f) ? 'font/otf' : 'font/ttf';
    return { file: f, family: cleanFamily(f), mime, data: fs.readFileSync(full).toString('base64') };
  });
}

/** Keeps only plain JSON of a sensible size from the page, so a composed image's metadata cannot bloat the gallery. */
function sanitizeDesign(d) {
  try {
    if (!d || typeof d !== 'object' || d.version !== 1) return undefined;
    const json = JSON.stringify(d);
    return json.length < 200000 ? JSON.parse(json) : undefined;
  } catch { return undefined; }
}

/* ------------------------------------ IPC ------------------------------------- */

function registerIpc() {
  const handle = (channel, fn) => ipcMain.handle(channel, async (_e, ...a) => {
    try { return await fn(...a); } catch (err) { return { ok: false, error: err && err.message ? err.message : String(err), code: err && err.code }; }
  });

  /* app */
  handle('app:info', async () => ({ version: app.getVersion(), platform: process.platform, arch: process.arch, userData: app.getPath('userData'), modelsPath: modelsRoot(), outputsPath: outputsRoot(), testedEngine: TESTED_TAG }));
  handle('app:open-external', (url) => { if (/^https:\/\//i.test(String(url))) { shell.openExternal(url); return true; } return false; });
  handle('app:reveal', (p) => { if (p && fs.existsSync(p)) { shell.showItemInFolder(p); return true; } if (p) { fs.mkdirSync(p, { recursive: true }); shell.openPath(p); return true; } return false; });
  handle('app:select-folder', async () => { const r = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
  handle('app:select-images', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }] });
    if (r.canceled) return [];
    return r.filePaths.map((p) => {
      const ext = path.extname(p).slice(1).toLowerCase().replace('jpg', 'jpeg');
      return { name: path.basename(p), dataUrl: `data:image/${ext};base64,${fs.readFileSync(p).toString('base64')}`, params: readPngText(fs.readFileSync(p), 'parameters') };
    });
  });
  handle('app:select-model-file', async (kind) => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: kind === 'vae' || kind === 'model' ? 'Model files' : 'Model files', extensions: ['gguf', 'safetensors', 'sft', 'ckpt'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('hw:get', () => hardware.detect(true));
  handle('diag:get', async () => {
    const os = require('os'); let free = null, total = null;
    try { const st = await fs.promises.statfs(modelsRoot()); free = Number(st.bavail) * Number(st.bsize); total = Number(st.blocks) * Number(st.bsize); } catch { /* folder missing or statfs unsupported */ }
    const models = await vision.list(modelsRoot());
    return { ok: true, app: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, platform: process.platform, arch: process.arch, osRelease: os.release(), cpus: os.cpus().length, cpuModel: (os.cpus()[0] || {}).model || '', ramGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10, freeRamGB: Math.round((os.freemem() / 1024 ** 3) * 10) / 10, modelsRoot: modelsRoot(), diskFreeGB: free == null ? null : Math.round((free / 1024 ** 3) * 10) / 10, diskTotalGB: total == null ? null : Math.round((total / 1024 ** 3) * 10) / 10, vision: models.map((m) => ({ id: m.id, state: m.state })) };
  });
  handle('diag:logs', () => ({ ok: true, lines: LOG_RING.slice(-200) }));
  handle('network:check', () => downloadEngine.checkConnectivity([
    { name: 'Hugging Face (models)', url: 'https://huggingface.co/' },
    { name: 'GitHub (engine)', url: 'https://github.com/' },
    { name: 'GitHub downloads', url: 'https://objects.githubusercontent.com/' },
  ]));

  /* settings */
  handle('settings:get', () => config.view());
  handle('settings:patch', (patch) => {
    const view = config.patch(patch);
    if ('idleMinutes' in patch) { server.idleMinutes = config.get().idleMinutes; server.armIdle(); }
    if ('downloadLimitBps' in patch) engine.maxBytesPerSec = config.get().downloadLimitBps;
    return view;
  });

  /* engine */
  handle('engine:status', async () => {
    const hw = await hardware.detect();
    const st = await engine.status(hw);
    const custom = config.get().customServerPath;
    return { ...st, custom: custom && fs.existsSync(custom) ? custom : '', testedTag: TESTED_TAG, hasEngine: Boolean(serverPath()), server: server.info() };
  });
  handle('engine:install', async ({ variant = 'auto', channel } = {}) => {
    await server.stop('reinstall');
    return engine.install({ variant, hw: await hardware.detect(), channel: channel || config.get().engineChannel });
  });
  handle('engine:pause', () => engine.pause());
  handle('engine:remove', async () => { await server.stop('remove'); return engine.remove(); });
  handle('engine:check-update', () => engine.checkUpdate());
  handle('engine:devices', () => engine.listDevices());
  handle('server:unload', async () => { await server.stop('manual'); return server.info(); });
  handle('server:status', () => server.info());
  handle('server:diagnostics', () => ({ ...server.diagnose(), phase: jobs.gen ? jobs.gen.phase || '' : '', phaseSeconds: jobs.gen && jobs.gen.phaseAt ? Math.round((Date.now() - jobs.gen.phaseAt) / 1000) : 0 }));

  /* models */
  handle('catalog:list', () => catalogList());
  handle('catalog:inspect', ({ modelId, choices }) => store.inspect(findModel(modelId), choices || {}, config.get().hfToken));
  handle('models:download', async ({ modelId, choices }) => {
    const model = findModel(modelId);
    if (!model || model.custom) return { ok: false, error: 'Unknown model.' };
    if (jobs.downloads.has(modelId)) return { ok: false, error: 'Already downloading.' };
    const controller = new AbortController();
    jobs.downloads.set(modelId, controller);
    try {
      await store.download({
        root: modelsRoot(), model, choices: choices || {}, token: config.get().hfToken, signal: controller.signal,
        maxBytesPerSec: config.get().downloadLimitBps, onProgress: (p) => send('models:progress', p),
      });
      return { ok: true };
    } catch (err) {
      if (err && err.aborted) return { ok: false, paused: true };
      return { ok: false, error: err.message, code: err.code };
    } finally {
      jobs.downloads.delete(modelId);
    }
  });
  handle('models:pause', (modelId) => { const c = jobs.downloads.get(modelId); if (c) { c.abort(); return true; } return false; });
  handle('models:delete', async (modelId) => {
    if (server.modelId === modelId) await server.stop('delete');
    return store.remove(modelsRoot(), modelId);
  });
  handle('models:custom-add', ({ name, files, steps, cfg }) => {
    const id = `custom-${crypto.createHash('sha1').update(JSON.stringify(files)).digest('hex').slice(0, 8)}`;
    const list = customModels().filter((m) => m.id !== id);
    list.push({ id, name: String(name || 'My model').slice(0, 60), files, steps, cfg });
    config.patch({ customModels: list });
    return { ok: true, id };
  });
  handle('models:custom-remove', async (id) => { config.patch({ customModels: customModels().filter((m) => m.id !== id) }); if (server.modelId === id) await server.stop('delete'); return true; });
  handle('models:disk', async () => ({ bytes: await store.diskUsage(modelsRoot()), path: modelsRoot() }));

  /* generation */
  handle('gen:start', (payload) => runGeneration(payload));
  handle('gen:cancel', () => { if (jobs.gen) { jobs.gen.controller.abort(); return true; } return false; });

  /* gallery */
  handle('gallery:list', (q) => gallery.list(q || {}));
  handle('gallery:favorite', ({ id, value }) => gallery.setFavorite(id, value));
  handle('gallery:delete', ({ ids }) => gallery.remove(ids || [], true));
  handle('gallery:reveal', (id) => { const it = gallery.find(id); if (it) shell.showItemInFolder(it.file); return Boolean(it); });
  handle('gallery:export', async (id) => {
    const it = gallery.find(id);
    if (!it) return null;
    const r = await dialog.showSaveDialog(mainWindow, { defaultPath: path.basename(it.file), filters: [{ name: 'PNG image', extensions: ['png'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.copyFileSync(it.file, r.filePath);
    return r.filePath;
  });
  handle('gallery:count', () => gallery.list({ limit: 1 }).total);

  /* upscaler: model files + running an upscale */
  handle('upscale:list', async () => ({ models: await upscaler.list(upscalerRoot()), scales: upscaler.SCALES, engineReady: Boolean(engine.paths() && fs.existsSync(engine.paths().cli)), busy: Boolean(jobs.up) }));
  handle('upscale:download', async (id) => {
    if (jobs.upDownloads.has(id)) return { ok: false, error: 'Already downloading.' };
    const controller = new AbortController();
    jobs.upDownloads.set(id, controller);
    try {
      await upscaler.download({ root: upscalerRoot(), id, signal: controller.signal, maxBytesPerSec: config.get().downloadLimitBps, onProgress: (p) => send('upscale:progress', p) });
      return { ok: true };
    } catch (err) {
      if (err && err.aborted) return { ok: false, paused: true };
      return { ok: false, error: err.message };
    } finally { jobs.upDownloads.delete(id); }
  });
  handle('upscale:pause', (id) => { const c = jobs.upDownloads.get(id); if (c) { c.abort(); return true; } return false; });
  handle('upscale:remove', (id) => upscaler.remove(upscalerRoot(), id));
  handle('upscale:run', (payload) => runUpscale(payload || {}));
  handle('upscale:cancel', () => { if (jobs.up) { jobs.up.controller.abort(); return true; } return false; });

  /* editor: small local AI models for selection / background removal, project files, import, save */
  handle('vision:list', async () => ({ models: await vision.list(modelsRoot()) }));
  handle('vision:download', async (id) => {
    if (jobs.visionDownloads.has(id)) return { ok: false, error: 'Already downloading.' };
    const controller = new AbortController();
    jobs.visionDownloads.set(id, controller);
    try {
      await vision.download({ root: modelsRoot(), id, signal: controller.signal, maxBytesPerSec: config.get().downloadLimitBps, onProgress: (p) => send('vision:progress', p) });
      return { ok: true };
    } catch (err) {
      if (err && err.aborted) return { ok: false, paused: true };
      return { ok: false, error: err.message };
    } finally { jobs.visionDownloads.delete(id); }
  });
  handle('vision:pause', (id) => { const c = jobs.visionDownloads.get(id); if (c) { c.abort(); return true; } return false; });
  handle('vision:remove', (id) => vision.remove(modelsRoot(), id));
  handle('vision:import', async (id) => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: 'ONNX model', extensions: ['onnx'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    try { const meta = await vision.importFile({ root: modelsRoot(), id, src: r.filePaths[0] }); return { ok: true, meta }; } catch (err) { return { ok: false, error: err.message }; }
  });

  handle('editor:save', async ({ dataUrl, prompt }) => {
    const png = dataUrlToBuffer(dataUrl);
    const img = nativeImage.createFromBuffer(png);
    if (img.isEmpty()) return { ok: false, error: 'The picture could not be read.' };
    const { width, height } = img.getSize();
    const item = await gallery.add(png, {
      prompt: String(prompt || 'Editor composition').slice(0, 4000), negative: '', modelId: '', modelName: 'Editor', mode: 'txt2img',
      width, height, seed: 0, steps: 0, cfg: 0, sampler: '', strength: null, refCount: 0, seconds: 0,
    });
    const { file, thumb, ...pub } = item;
    return { ok: true, item: pub };
  });
  handle('editor:open-image', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }] });
    if (r.canceled || !r.filePaths.length) return { ok: true, files: [] };
    const files = r.filePaths.slice(0, 20).map((p) => {
      const ext = path.extname(p).slice(1).toLowerCase();
      const mime = ext === 'jpg' ? 'jpeg' : ext;
      return { name: path.basename(p), dataUrl: `data:image/${mime};base64,${fs.readFileSync(p).toString('base64')}` };
    });
    return { ok: true, files };
  });
  /* recent projects: only paths this app saved or opened can be re-opened from the list */
  const recentFile = () => path.join(app.getPath('userData'), 'recent-projects.json');
  const readRecent = () => { try { const j = JSON.parse(fs.readFileSync(recentFile(), 'utf8')); return Array.isArray(j) ? j.filter(x => typeof x === 'string') : []; } catch { return []; } };
  const addRecent = (file) => { try { const l = [file, ...readRecent().filter(x => x !== file)].slice(0, 10); fs.writeFileSync(recentFile(), JSON.stringify(l)); } catch { /* recents are a convenience */ } };
  handle('editor:recent-list', async () => ({ ok: true, paths: readRecent().filter(f => fs.existsSync(f)) }));
  handle('editor:project-save', async ({ json, defaultName, path: knownPath }) => {
    let file = knownPath && String(knownPath).endsWith('.lasproj') ? knownPath : null;
    if (!file) {
      const base = String(defaultName || 'project').replace(/[\/:*?"<>|]+/g, '_').slice(0, 80);
      const r = await dialog.showSaveDialog(mainWindow, { defaultPath: `${base}.lasproj`, filters: [{ name: 'Studio editor project', extensions: ['lasproj'] }] });
      if (r.canceled || !r.filePath) return { ok: true, path: null };
      file = r.filePath;
    }
    fs.writeFileSync(file, String(json), 'utf8'); addRecent(file);
    return { ok: true, path: file, bytes: Buffer.byteLength(String(json)) };
  });
  /* Export As: the renderer encodes the file (PNG/JPEG/WebP/BMP/TIFF…), the main process only shows the save dialog and writes it.
     The dialog asks before overwriting an existing file, so an original is never replaced silently. */
  handle('editor:export-file', async ({ base64, defaultName, ext }) => {
    const e = String(ext || '').toLowerCase().replace(/^\./, '');
    const names = { png: 'PNG image', jpg: 'JPEG image', jpeg: 'JPEG image', webp: 'WebP image', bmp: 'BMP image', tif: 'TIFF image', tiff: 'TIFF image', json: 'JSON metadata', zip: 'ZIP archive' };
    if (!names[e]) return { ok: false, error: 'That file type is not supported for export.' };
    const buf = Buffer.from(String(base64 || ''), 'base64');
    if (!buf.length || buf.length > 600 * 1024 * 1024) return { ok: false, error: 'The file to save is empty or too large.' };
    const base = String(defaultName || 'image').replace(/[\/:*?"<>|]+/g, '_').slice(0, 80);
    const r = await dialog.showSaveDialog(mainWindow, { defaultPath: `${base}.${e}`, filters: [{ name: names[e], extensions: [e] }] });
    if (r.canceled || !r.filePath) return { ok: true, path: null };
    fs.writeFileSync(r.filePath, buf);
    return { ok: true, path: r.filePath, bytes: buf.length };
  });
  handle('editor:project-open', async (o) => {
    let file = o && o.path && readRecent().includes(String(o.path)) ? String(o.path) : null;
    if (o && o.path && !file) return { ok: false, error: 'That project is not in the recent list any more.' };
    if (!file) {
      const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: 'Studio editor project', extensions: ['lasproj'] }] });
      if (r.canceled || !r.filePaths[0]) return { ok: true, canceled: true };
      file = r.filePaths[0];
    }
    if (!fs.existsSync(file)) return { ok: false, error: 'That file no longer exists.' };
    const st = fs.statSync(file);
    if (st.size > 1.5 * 1024 * 1024 * 1024) return { ok: false, error: 'That project file is too large to open.' };
    addRecent(file);
    return { ok: true, path: file, json: fs.readFileSync(file, 'utf8') };
  });

  /* design: save a composed poster/thumbnail into the gallery, export it, and manage the user's own fonts */
  handle('design:save', async ({ dataUrl, meta }) => {
    const png = dataUrlToBuffer(dataUrl);
    const img = nativeImage.createFromBuffer(png);
    if (img.isEmpty()) return { ok: false, error: 'The composed image could not be read.' };
    const { width, height } = img.getSize();
    const m = meta || {};
    const n = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const item = await gallery.add(png, {
      prompt: String(m.prompt || '').slice(0, 4000), negative: String(m.negative || '').slice(0, 2000),
      modelId: String(m.modelId || ''), modelName: String(m.modelName || 'Design'),
      mode: ['txt2img', 'img2img', 'edit'].includes(m.mode) ? m.mode : 'txt2img',
      width, height, seed: Math.trunc(n(m.seed, 0)), steps: Math.trunc(n(m.steps, 0)), cfg: n(m.cfg, 0), sampler: String(m.sampler || ''),
      strength: null, refCount: Math.trunc(n(m.refCount, 0)), seconds: 0, design: sanitizeDesign(m.design),
    });
    const { file, thumb, ...pub } = item;
    return { ok: true, item: pub };
  });
  handle('design:export', async ({ dataUrl, defaultName, format, maxBytes }) => {
    const buf = dataUrlToBuffer(dataUrl);
    const img = nativeImage.createFromBuffer(buf);
    if (img.isEmpty()) return { ok: false, error: 'The composed image could not be read.' };
    const jpeg = format === 'jpeg';
    const base = String(defaultName || 'design').replace(/[\/:*?"<>|]+/g, '_').slice(0, 80);
    const r = await dialog.showSaveDialog(mainWindow, { defaultPath: `${base}.${jpeg ? 'jpg' : 'png'}`, filters: [jpeg ? { name: 'JPEG image', extensions: ['jpg', 'jpeg'] } : { name: 'PNG image', extensions: ['png'] }] });
    if (r.canceled || !r.filePath) return { ok: true, path: null };
    let out = buf, quality = 92;
    if (jpeg) {
      const limit = Number(maxBytes) > 0 ? Number(maxBytes) : Infinity;
      out = img.toJPEG(quality);
      while (out.length > limit && quality > 50) { quality -= 6; out = img.toJPEG(quality); } // e.g. YouTube's 2 MB thumbnail limit
    }
    fs.writeFileSync(r.filePath, out);
    return { ok: true, path: r.filePath, bytes: out.length, quality: jpeg ? quality : null };
  });
  /* batch: import prompts from a file, and copy each result into a numbered folder */
  handle('batch:import', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: 'Prompt lists', extensions: ['txt', 'csv', 'tsv', 'docx', 'pdf', 'md'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: true, canceled: true };
    return { ok: true, ...(await importPromptFile(r.filePaths[0])) };
  });
  handle('batch:export-item', ({ runName, index, label, itemId }) => {
    const it = gallery.find(String(itemId || ''));
    if (!it || !fs.existsSync(it.file)) return { ok: false, error: 'The image is no longer in the gallery.' };
    const safe = (v, max) => String(v || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').trim().slice(0, max);
    const dir = path.join(outputsRoot(), 'Batches', safe(runName, 60) || 'batch');
    fs.mkdirSync(dir, { recursive: true });
    const name = `${String(Math.max(0, Math.trunc(Number(index) || 0))).padStart(3, '0')}_${safe(label, 50) || 'image'}${path.extname(it.file)}`;
    let dest = path.join(dir, name);
    for (let k = 2; fs.existsSync(dest); k++) dest = path.join(dir, name.replace(/(\.[^.]+)$/, `-${k}$1`));
    fs.copyFileSync(it.file, dest);
    return { ok: true, path: dest, dir };
  });
  handle('ocr:run', async (_e, o) => {
    try {
      const m = /^data:image\/(?:png|jpeg|webp);base64,(.+)$/.exec(String(o?.dataUrl || '')); if (!m) return { ok: false, error: 'No picture to check.' };
      const buf = Buffer.from(m[1], 'base64'); if (buf.length > 40 * 1024 * 1024) return { ok: false, error: 'The picture is too large to check.' };
      const r = await require('./ocr.cjs').recognize(buf, String(o?.lang || 'eng'));
      return { ok: true, text: r.text, confidence: r.confidence, words: r.words.length };
    } catch (e) { return { ok: false, error: String(e?.message || e) }; }
  });
  handle('fonts:list', () => listUserFonts());
  handle('fonts:add', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }] });
    if (r.canceled) return { added: [], skipped: [] };
    fs.mkdirSync(fontsDir(), { recursive: true });
    const added = [];
    const skipped = [];
    for (const src of r.filePaths) {
      let head = Buffer.alloc(12);
      try { const fd = fs.openSync(src, 'r'); fs.readSync(fd, head, 0, 12, 0); fs.closeSync(fd); } catch { head = Buffer.alloc(0); }
      if (!FONT_EXT.test(src) || fs.statSync(src).size > 30 * 1024 * 1024 || !isSupportedFontFile(head)) { skipped.push(path.basename(src)); continue; }
      const dest = path.join(fontsDir(), path.basename(src));
      fs.copyFileSync(src, dest);
      added.push(path.basename(src));
    }
    return { added: listUserFonts().filter((f) => added.includes(f.file)), skipped };
  });
  handle('fonts:clear', () => {
    const dir = fontsDir();
    let n = 0;
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (FONT_EXT.test(f)) { fs.rmSync(path.join(dir, f), { force: true }); n++; }
    return n;
  });
  handle('fonts:remove', (file) => {
    const name = path.basename(String(file || ''));
    const full = path.join(fontsDir(), name);
    if (FONT_EXT.test(name) && fs.existsSync(full)) { fs.rmSync(full, { force: true }); return true; }
    return false;
  });
}

/* ---------------------------------- application menu -------------------------- */

/** Build the native app menu. Each item forwards to the renderer via IPC so
 *  the CommandRegistry (which owns the editor state) executes the command. */
/**
 * The editor has its own in-app menu bar (File, Edit, Image, Layer, Select, Filter, AI, View, Window, Help) built from the
 * same command list as the keyboard shortcuts. A second native menu would duplicate it (and double-fire shortcuts), so on
 * Windows and Linux the native menu is removed. macOS needs an application menu for copy/paste and quit to work, so it
 * gets a minimal one made only of standard system roles.
 */
function buildMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setMenuBarVisibility(false);
    return;
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]));
}

/** Send an IPC message from main to the renderer window. */
function sendToRenderer(channel, ...args) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

/* ---------------------------------- window ------------------------------------ */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480, height: 940, minWidth: 1040, minHeight: 680, backgroundColor: '#080F1C', title: 'Local AI Image Studio', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWindow.once('ready-to-show', () => { mainWindow.show(); buildMenu(); });
  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    // Editor panels detached into their own window: only blank pages named "panel-<id>" are allowed; the editor draws into them.
    if ((url === 'about:blank' || url === '') && /^panel-[a-z0-9-]+$/.test(frameName || '')) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#080F1C', minWidth: 220, minHeight: 160, title: 'Panel' } };
    return { action: 'deny' };
  });
  if (isDev) mainWindow.loadURL('http://127.0.0.1:3000');
  else mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
  // If the page process dies (usually out of memory with very large pictures), say so and reload instead of leaving a dead window.
  let reloads = [];
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[window] render process gone:', details.reason, details.exitCode);
    const now = Date.now(); reloads = reloads.filter((t) => now - t < 60000);
    if (details.reason === 'clean-exit' || reloads.length >= 3 || !mainWindow) return;
    reloads.push(now);
    try { dialog.showMessageBoxSync(mainWindow, { type: 'warning', title: 'Local AI Image Studio', message: 'The window ran out of memory and was restarted.', detail: `Reason: ${details.reason}. Unsaved work in the editor could not be kept. Saved projects and the gallery are not affected. Very large pictures use a lot of memory; try a smaller canvas or close other tabs' big documents.` }); } catch { /* window gone */ }
    if (mainWindow) mainWindow.webContents.reload();
  });
}

const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.whenReady().then(async () => {
    initServices();
    await stale.killStale(path.join(app.getPath('userData'), 'server.pid')); // an engine left over from a crash
    protocol.handle('studio', async (request) => {
      // studio://image/<id>  and  studio://thumb/<id>   (only files that are in the gallery index)
      const u = new URL(request.url);
      if (u.hostname === 'vision' || u.hostname === 'ort') {
        // studio://vision/<model file> (only files from our own catalog) and studio://ort/ort-wasm-simd-threaded.wasm
        const name = decodeURIComponent(u.pathname.replace(/^\//, ''));
        const file = u.hostname === 'vision' ? vision.servableFile(modelsRoot(), name) : (name === 'ort-wasm-simd-threaded.wasm' ? [path.join(__dirname, '..', 'dist', 'ort', name), path.join(__dirname, '..', 'public', 'ort', name), path.join(__dirname, '..', 'node_modules', 'onnxruntime-web', 'dist', name)].find((f) => fs.existsSync(f)) || null : null);
        if (!file || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
        const r = await net.fetch(pathToFileURL(file).toString());
        const h = new Headers();
        h.set('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
        h.set('Access-Control-Allow-Origin', '*');
        return new Response(r.body, { status: 200, headers: h });
      }
      const item = gallery.find(decodeURIComponent(u.pathname.replace(/^\//, '')));
      if (!item) return new Response('Not found', { status: 404 });
      const file = u.hostname === 'thumb' && item.thumb && fs.existsSync(item.thumb) ? item.thumb : item.file;
      if (!fs.existsSync(file)) return new Response('Gone', { status: 404 });
      // The page (http://127.0.0.1 in dev, file:// when packaged) must be allowed to READ these images with
      // fetch() - needed for "Use as input" / "Edit this image" - so CORS is opened for this local-only scheme.
      const res = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers();
      headers.set('Content-Type', file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
      headers.set('Access-Control-Allow-Origin', '*');
      headers.set('Cache-Control', 'no-cache');
      return new Response(res.body, { status: 200, headers });
    });
    await configureNetwork();
    registerIpc();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', () => { try { server && server.stop('quit'); } catch { /* quitting */ } });
}
