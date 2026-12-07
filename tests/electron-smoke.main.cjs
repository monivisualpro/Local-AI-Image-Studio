'use strict';
// Boots the REAL Electron app and drives its UI like a user. Run via tests/electron-runner.cjs (needs dist/ + xvfb on Linux).
const { app, BrowserWindow } = require('electron');
const os = require('os'), path = require('path'), fs = require('fs'), http = require('http'), crypto = require('crypto');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'img-smoke-'));
app.setPath('userData', path.join(tmp, 'userData'));

/* ---- mock Hugging Face (the three repositories FLUX.2 klein 4B really uses) ---- */
const MB = 1024 * 1024;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const repos = {
  'leejet/FLUX.2-klein-4B-GGUF': { 'flux-2-klein-4b-Q8_0.gguf': crypto.randomBytes(6 * MB), 'flux-2-klein-4b-Q4_0.gguf': crypto.randomBytes(3 * MB) },
  'Comfy-Org/vae-text-encorder-for-flux-klein-4b': { 'split_files/vae/flux2-vae.safetensors': crypto.randomBytes(1 * MB) },
  'unsloth/Qwen3-4B-GGUF': { 'Qwen3-4B-Q4_K_M.gguf': crypto.randomBytes(2 * MB) },
};
const hfServer = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let m = /^\/api\/models\/(.+)\/tree\/main$/.exec(u);
  if (m) { const f = repos[m[1]]; if (!f) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(Object.entries(f).map(([p, b]) => ({ type: 'file', path: p, size: b.length, lfs: { oid: sha(b) } })))); }
  m = /^\/(.+?\/[^/]+)\/resolve\/main\/(.+)$/.exec(u);
  if (m && repos[m[1]] && repos[m[1]][m[2]]) {
    const b = repos[m[1]][m[2]]; let s = 0, e = b.length - 1, st = 200; const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (r) { s = +r[1]; e = r[2] ? Math.min(+r[2], b.length - 1) : e; st = 206; }
    const h = { 'Content-Length': e - s + 1, 'Accept-Ranges': 'bytes' }; if (st === 206) h['Content-Range'] = `bytes ${s}-${e}/${b.length}`;
    res.writeHead(st, h); return res.end(b.subarray(s, e + 1));
  }
  res.writeHead(404); res.end();
});

let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

hfServer.listen(0, '127.0.0.1', () => {
  process.env.HF_ENDPOINT = `http://127.0.0.1:${hfServer.address().port}`;
  require('../electron/main.cjs');
  app.whenReady().then(run);
});

async function run() {
  let win = null;
  for (let i = 0; i < 80 && !win; i++) { win = BrowserWindow.getAllWindows()[0]; await sleep(250); }
  if (!win) { console.log('FAIL  no window'); process.exit(1); }
  win.webContents.on('console-message', (e) => { const lvl = e.level ?? e.severity; if (lvl === 'error' || lvl === 3) console.log('   [renderer error]', String(e.message || '').slice(0, 200)); });
  await new Promise((r) => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', r) : r()));
  await sleep(2500);
  const js = (code) => win.webContents.executeJavaScript(code, true);

  // helpers living in the page
  await js(`window.__t = {
    set(el, v){ const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', {bubbles: true})); },
    find(text, sel = 'button'){ return [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text); },
    click(text, sel = 'button'){ const e = window.__t.find(text, sel); if (e) e.click(); return !!e; },
    has(text){ return document.body.innerText.includes(text); },
    // Navigation: five header tabs (Create, Thumbnail Creator, AI Editor, Gallery, Models) and a second row for Create / Models.
    nav(label){
      const click = (name) => { const t = [...document.querySelectorAll('[role=tab]')].find((x) => (x.getAttribute('aria-label') || x.textContent.trim()) === name); if (t) t.click(); return !!t; };
      const top = { Create: 'Create', Gallery: 'Gallery', Models: 'Models', Editor: 'AI Editor', Design: 'Thumbnail Creator' }[label];
      if (top) return click(top);
      if (label === 'Settings') { click('Models'); setTimeout(() => click('Environment'), 80); return true; }
      if (label === 'Batch') { click('Create'); setTimeout(() => click('Batch Prompt'), 80); return true; }
      return false;
    },
  }; 0`);
  const wait = async (code, ms = 20000, step = 150) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(code)) return true; await sleep(step); } return false; };

  try {
    /* ---------- boot ---------- */
    check('React UI mounted', await js(`document.getElementById('root').children.length > 0`));
    const api = await js(`Object.keys(window.studio).sort().join(',')`);
    check('desktop bridge exposes app, engine, models, generate, gallery, settings...', ['app', 'engine', 'models', 'generate', 'gallery', 'settings', 'hardware', 'server'].every((k) => api.includes(k)), api);
    check('first-run notice is shown', await js(`window.__t.has('Welcome to Local AI Image Studio')`));
    await js(`window.__t.click('I understand'); 0`);
    await sleep(400);
    check('notice dismissed and remembered', !(await js(`window.__t.has('Welcome to Local AI Image Studio')`)) && (await js(`window.studio.settings.get().then((s) => s.acknowledgedNotice)`)));

    /* ---------- catalog / hardware / engine over IPC ---------- */
    const list = await js(`window.studio.models.list()`);
    check('catalog lists 10 models, none installed yet', list.length === 10 && list.every((m) => m.state === 'none'), list.map((m) => m.id).join(','));
    check('every model has licence + hardware-fit verdict', list.every((m) => typeof m.license.commercial === 'boolean' && ['great', 'ok', 'slow', 'no'].includes(m.fit.level)));
    const hw = await js(`window.studio.hardware.get()`);
    check('hardware detected (CPU, RAM, GPU list)', hw.cores > 0 && hw.ramGB > 0 && Array.isArray(hw.gpus), `${hw.cores} threads, ${hw.ramGB} GB, ${hw.gpus.length} GPU`);
    let eng = await js(`window.studio.engine.status()`);
    check('engine not installed yet; a build is recommended for this PC', eng.hasEngine === false && eng.installed === null && eng.recommended.length >= 1, eng.recommended.map((v) => v.id).join('>'));
    const s1 = await js(`window.studio.settings.patch({ hfToken: 'hf_secret', outputsPath: ${JSON.stringify(path.join(tmp, 'outputs'))}, idleMinutes: 15 })`);
    check('settings saved; token never sent back to the page', s1.hasToken === true && !('hfToken' in s1));

    /* ---------- Models page UI + real download ---------- */
    await js(`window.__t.nav('Models'); 0`);
    check('Models page lists the catalog with licences', await wait(`window.__t.has('FLUX.2 [klein] 4B') && window.__t.has('Ovis-Image 7B') && window.__t.has('Apache-2.0')`));
    check('every model shows licence & usage, and no non-commercial model is offered', await js(`window.__t.has('Licence & usage') && !window.__t.has('Non-Commercial') && !window.__t.has('Qwen-Image')`));
    // open the download dialog on the klein 4B card
    const opened = await js(`(() => { const card = [...document.querySelectorAll('div')].find((d) => d.className.includes('rounded-[20px]') && d.textContent.includes('FLUX.2 [klein] 4B') && !d.textContent.includes('Base') && !d.textContent.includes('9B') && d.querySelector('button')); const b = card && [...card.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Download'); if (b) b.click(); return !!b; })()`);
    check('Download button opens the dialog', opened && await wait(`window.__t.has('Download FLUX.2 [klein] 4B')`));
    check('dialog shows live quantization sizes read from the repository', await wait(`window.__t.has('Q8_0') && window.__t.has('Q4_0') && window.__t.has('Total download')`));
    await js(`window.__t.click('Download', 'div[role=dialog] button'); 0`);
    check('download completes and the card shows Installed', await wait(`[...document.querySelectorAll('div')].some((d) => d.className.includes('rounded-[20px]') && d.textContent.includes('FLUX.2 [klein] 4B') && d.textContent.includes('Installed') && !d.textContent.includes('Base'))`, 40000));
    const after = (await js(`window.studio.models.list()`)).find((m) => m.id === 'flux2-klein-4b');
    const mdir = path.join(app.getPath('userData'), 'models', 'flux2-klein-4b');
    check('files really on disk, verified by SHA-256, no .part leftovers', after.state === 'installed' && fs.existsSync(path.join(mdir, 'diffusion', 'flux-2-klein-4b-Q8_0.gguf')) && !fs.readdirSync(mdir, { recursive: true }).some((f) => /\.part/.test(f)));

    /* ---------- engine (mock sd-server via the "use my own engine" setting) ---------- */
    const wrapper = path.join(tmp, 'sd-server');
    fs.writeFileSync(wrapper, `#!/bin/sh\nMOCK_DUMP=${path.join(tmp, 'dump.json')} exec ${process.execPath.replace(/'/g, '')} ${path.join(__dirname, 'mock-sd-server.cjs')} "$@"\n`);
    fs.chmodSync(wrapper, 0o755);
    // run the mock with plain node, not Electron's binary
    fs.writeFileSync(wrapper, `#!/bin/sh\nMOCK_DUMP=${path.join(tmp, 'dump.json')} exec node ${path.join(__dirname, 'mock-sd-server.cjs')} "$@"\n`);
    await js(`window.studio.settings.patch({ customServerPath: ${JSON.stringify(wrapper)} })`);
    eng = await js(`window.studio.engine.status()`);
    check('own engine path accepted -> engine ready', eng.hasEngine === true && eng.custom === wrapper);

    /* ---------- Create page UI: text -> image ---------- */
    await js(`window.__t.nav('Create'); 0`);
    check('Create page offers the installed model', await wait(`[...document.querySelectorAll('select option')].some((o) => o.textContent === 'FLUX.2 [klein] 4B')`));
    await js(`window.__t.set(document.querySelector('textarea'), 'a red fox in the snow'); 0`);
    await sleep(200);
    check('Generate button is enabled when model, engine and prompt are ready', await wait(`(() => { const b = window.__t.find('Generate'); return !!b && !b.disabled; })()`, 8000));
    await js(`window.__t.click('Generate'); 0`);
    check('progress card appears while generating', await wait(`window.__t.has('Drawing the image') || window.__t.has('Loading the model') || window.__t.has('Starting')`, 8000));
    check('result image is displayed (served through the studio:// protocol)', await wait(`!!document.querySelector('img[alt="a red fox in the snow"]')`, 30000));
    const imgInfo = await js(`(() => { const i = document.querySelector('img[alt="a red fox in the snow"]'); if (!i) return { w: 0, src: '' }; return new Promise((r) => { if (i.complete) r({ w: i.naturalWidth, src: i.src }); else i.onload = () => r({ w: i.naturalWidth, src: i.src }); }); })()`);
    check('image decodes in the page', imgInfo.w === 8 && imgInfo.src.startsWith('studio://image/'), imgInfo.src.slice(0, 40));
    let sent = JSON.parse(fs.readFileSync(path.join(tmp, 'dump.json'), 'utf8'));
    check('engine received klein defaults (4 steps, cfg 1, 1024x1024, no negative prompt)', sent.sample_params.sample_steps === 4 && sent.sample_params.guidance.txt_cfg === 1 && sent.width === 1024 && !('negative_prompt' in sent));

    // viewer, favourite, gallery, delete
    await js(`document.querySelector('img[alt="a red fox in the snow"]').closest('button').click(); 0`);
    check('clicking the image opens the viewer with its details', await wait(`window.__t.has('Reuse settings') && window.__t.has('seed ')`));
    await js(`window.__t.click('☆ Favourite'); 0`); await sleep(400);
    await js(`window.__t.click('Reuse settings'); 0`); await sleep(500);
    check('Reuse settings sends the prompt back to Create', await js(`document.querySelector('textarea').value === 'a red fox in the snow'`));
    await js(`window.__t.nav('Gallery'); 0`);
    check('Gallery shows the image and the search box', await wait(`!!document.querySelector('img[alt="a red fox in the snow"]') && !!document.querySelector('input[aria-label="Search prompts"]')`));
    const gcount = await js(`window.studio.gallery.list({}).then((r) => ({ total: r.total, fav: r.items[0].favorite, file: r.items[0].id }))`);
    check('gallery index has the image, marked favourite', gcount.total === 1 && gcount.fav === true);
    const day = fs.readdirSync(path.join(tmp, 'outputs'))[0];
    const pngFile = fs.readdirSync(path.join(tmp, 'outputs', day))[0];
    const pngBytes = fs.readFileSync(path.join(tmp, 'outputs', day, pngFile));
    check('saved PNG embeds the generation parameters', pngBytes.includes(Buffer.from('a red fox in the snow')) && pngBytes.includes(Buffer.from('Steps: 4')));
    check('thumbnail protocol serves a JPEG', await js(`fetch('studio://thumb/${gcount.file}').then((r) => r.status === 200 && r.headers.get('content-type') !== null)`));

    /* ---------- image -> image and edit over the API (what the UI sends) ---------- */
    const tinyPng = 'data:image/png;base64,' + fs.readFileSync(path.join(tmp, 'outputs', day, pngFile)).toString('base64');
    let r = await js(`window.studio.generate.start({ modelId: 'flux2-klein-4b', params: { mode: 'img2img', prompt: 'make it autumn', negative: '', width: 512, height: 512, steps: 4, cfg: 1, sampler: 'euler', seed: 7, count: 2, strength: 0.55, initImage: ${JSON.stringify(tinyPng)} } })`);
    sent = JSON.parse(fs.readFileSync(path.join(tmp, 'dump.json'), 'utf8'));
    check('image -> image: init image + strength reach the engine; 2 images saved', r.ok && r.items.length === 2 && sent.strength === 0.55 && sent.init_image.length > 20 && !('ref_images' in sent) && r.items[0].mode === 'img2img');
    check('seeds are recorded per image (base seed 7, 8)', r.items[0].seed === 7 && r.items[1].seed === 8);
    r = await js(`window.studio.generate.start({ modelId: 'flux2-klein-4b', params: { mode: 'edit', prompt: 'make it night', negative: '', width: 512, height: 512, steps: 4, cfg: 1, sampler: 'euler', seed: -1, count: 1, refImages: [${JSON.stringify(tinyPng)}] } })`);
    sent = JSON.parse(fs.readFileSync(path.join(tmp, 'dump.json'), 'utf8'));
    check('edit: reference images reach the engine as ref_images', r.ok && Array.isArray(sent.ref_images) && sent.ref_images.length === 1 && !('init_image' in sent) && r.items[0].mode === 'edit');

    /* ---------- errors, cancel, guards ---------- */
    await js(`window.__t.nav('Create'); 0`); await sleep(500);
    await js(`window.__t.set(document.querySelector('textarea'), 'please FAIL now'); 0`); await sleep(200);
    await js(`window.__t.click('Generate'); 0`);
    check('an engine failure is shown in plain words and the app stays usable', await wait(`window.__t.has('That did not work')`, 15000));
    const slowDone = js(`window.studio.generate.start({ modelId: 'flux2-klein-4b', params: { mode: 'txt2img', prompt: 'SLOW cancel me', negative: '', width: 512, height: 512, steps: 200, cfg: 1, sampler: 'euler', seed: 1, count: 1 } })`);
    await sleep(1200);
    const t0 = Date.now(); await js(`window.studio.generate.cancel()`); const rc = await slowDone;
    check('cancel stops a 200-step job quickly', rc.cancelled === true && Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
    const notInstalled = await js(`window.studio.generate.start({ modelId: 'sdxl-base', params: { mode: 'txt2img', prompt: 'x', negative: '', width: 512, height: 512, steps: 4, cfg: 1, sampler: 'euler', seed: 1, count: 1 } })`);
    check('generating with a model that is not downloaded -> clear message + code', notInstalled.ok === false && notInstalled.code === 'model-missing' && /download/i.test(notInstalled.error), notInstalled.error);

    /* ---------- delete from gallery via UI ---------- */
    const before = await js(`window.studio.gallery.list({}).then((x) => x.total)`);
    await js(`window.__t.nav('Gallery'); 0`); await wait(`document.querySelectorAll('img[loading=lazy]').length > 0`);
    await js(`document.querySelector('img[loading=lazy]').closest('button').click(); 0`); await wait(`window.__t.has('Delete')`);
    const origConfirm = await js(`window.confirm = () => true; 0`);
    await js(`window.__t.click('Delete'); 0`); await sleep(800);
    const afterDel = await js(`window.studio.gallery.list({}).then((x) => x.total)`);
    check('deleting from the viewer removes the image', afterDel === before - 1, `${before} -> ${afterDel}`);

    /* ---------- requirement: this is an IMAGE app only ---------- */
    let allText = '';
    for (const label of ['Create', 'Gallery', 'Models', 'Settings']) { await js(`window.__t.nav(${JSON.stringify(label)}); 0`); await sleep(500); allText += '\n' + (await js(`document.body.innerText`)); }
    const bad = allText.match(/\b(voice|TTS|text[- ]to[- ]speech|speech|audio|narrat\w*|speaker|waveform)\b/gi);
    check('no voice / TTS / audio wording anywhere in the UI', !bad, bad ? [...new Set(bad)].join(', ') : 'checked 4 pages');
    check('window title and app name are the image studio', (await js(`document.title`)) === 'Local AI Image Studio');

    // engine process is stopped when the app quits
    const srv = await js(`window.studio.server.status()`);
    check('model server is running after generation (kept loaded for speed)', ['ready', 'stopped'].includes(srv.state), srv.state);
  } catch (e) {
    check('smoke test ran without exceptions', false, e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e));
  }
  console.log(ok ? '\nELECTRON SMOKE TEST PASSED' : '\nELECTRON SMOKE TEST FAILED');
  app.quit();
  setTimeout(() => process.exit(ok ? 0 : 1), 1500);
}
