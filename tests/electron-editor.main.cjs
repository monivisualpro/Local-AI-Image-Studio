'use strict';
// Boots the REAL Electron app and checks the Editor's desktop wiring: the studio://vision and studio://ort protocols, the model
// downloader (real download of the 4.6 MB U2-Net-P model from GitHub), the in-window AI worker, project files and gallery save.
// Run via: xvfb-run -a node_modules/electron/dist/electron --no-sandbox tests/electron-editor.main.cjs   (needs dist/ served on 127.0.0.1:3000)
// Env: EDITOR_TEST_IMAGE=<path to a jpg/png>, EDITOR_TEST_MODELS=<folder with u2netp.onnx and the SAM files> (optional: skips downloads/SAM)
const { app, BrowserWindow } = require('electron');
const os = require('os'), path = require('path'), fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'img-editor-'));
app.setPath('userData', path.join(tmp, 'userData'));
let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

require('../electron/main.cjs');
app.whenReady().then(run);

async function run() {
  let win = null;
  for (let i = 0; i < 80 && !win; i++) { win = BrowserWindow.getAllWindows()[0]; await sleep(250); }
  if (!win) { console.log('FAIL  no window'); process.exit(1); }
  win.webContents.on('console-message', (e) => { const lvl = e.level ?? e.severity; if (lvl === 'error' || lvl === 3) console.log('   [renderer error]', String(e.message || '').slice(0, 300)); });
  await new Promise((r) => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', r) : r()));
  await sleep(2500);
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const wait = async (code, ms = 20000, step = 200) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(code)) return true; await sleep(step); } return false; };

  try {
    const modelsDir = path.join(tmp, 'userData', 'models', '_vision');
    const src = process.env.EDITOR_TEST_MODELS;
    if (src) { fs.mkdirSync(modelsDir, { recursive: true }); for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.onnx'))) fs.copyFileSync(path.join(src, f), path.join(modelsDir, f)); }

    // 1. model catalog through the real preload bridge
    const l1 = await js(`window.studio.vision.list()`);
    const by = Object.fromEntries(l1.models.map((m) => [m.id, m]));
    check('vision.list returns the three models', l1.models.length === 3);
    check('catalog does not leak urls or hashes', !/https?:\/\//.test(JSON.stringify(l1)) && !JSON.stringify(l1).includes('sha256'));
    if (src) check('pre-placed model files are detected as installed', by['u2netp'].state === 'installed' && by['sam-vit-b'].state === 'installed' && by['isnet-general-use'].state === 'installed');

    // 2. real download + checksum of the small model
    await js(`window.studio.vision.remove('u2netp')`);
    check('removed model shows as not installed', (await js(`window.studio.vision.list()`)).models.find((m) => m.id === 'u2netp').state === 'none');
    const events = [];
    await js(`window.__vp = []; window.studio.vision.onProgress((p) => window.__vp.push(p.status + ':' + Math.round(p.percent || 0))); 0`);
    const dl = await js(`window.studio.vision.download('u2netp')`);
    check('download succeeds', dl && dl.ok === true, JSON.stringify(dl));
    const l2 = await js(`window.studio.vision.list()`);
    check('downloaded + SHA-256 verified model is installed', l2.models.find((m) => m.id === 'u2netp').state === 'installed');
    const vp = await js(`window.__vp`);
    check('progress events were sent', vp.length > 1 && vp[vp.length - 1].startsWith('complete'), vp.slice(-3).join(','));
    void events;

    // 3. protocols used by the page
    const proto = await js(`(async () => {
      const a = await fetch('studio://vision/u2netp.onnx'); const ab = await a.arrayBuffer();
      const w = await fetch('studio://ort/ort-wasm-simd-threaded.wasm'); const wb = await w.arrayBuffer();
      const bad = await fetch('studio://vision/..%2f..%2fconfig.json').then((r) => r.status).catch(() => -1);
      const bad2 = await fetch('studio://ort/other.wasm').then((r) => r.status).catch(() => -1);
      return { m: ab.byteLength, mt: a.headers.get('content-type'), w: wb.byteLength, wt: w.headers.get('content-type'), magic: Array.from(new Uint8Array(wb.slice(0, 4))), bad, bad2 };
    })()`);
    check('studio://vision serves the model file', proto.m === 4574861, JSON.stringify(proto));
    check('studio://ort serves the wasm with the right type', proto.w > 1e6 && proto.wt === 'application/wasm' && proto.magic.join() === '0,97,115,109');
    check('protocol refuses anything outside the catalog', proto.bad === 404 && proto.bad2 === 404);

    // 4. the Editor with the real AI worker
    await js(`[...document.querySelectorAll('[role=tab]')].find((x) => (x.getAttribute('aria-label') || x.textContent).includes('AI Editor')).click(); 0`);
    check('Editor page opens', await wait(`!!document.querySelector('[data-testid=editor-canvas]') && !!window.__editor`, 8000));
    const img = process.env.EDITOR_TEST_IMAGE;
    if (img) {
      const b64 = fs.readFileSync(img).toString('base64'), mime = /png$/i.test(img) ? 'png' : 'jpeg';
      await js(`(async () => { const im = new Image(); im.src = 'data:image/${mime};base64,${b64}'; await im.decode(); const c = window.__editor; c.change(() => { c.doc.addCover(im, 'photo'); }, 'Add'); c.fit(); })()`);
      check('picture added as a layer', (await js(`window.__editor.doc.layers.length`)) === 1);
      const t0 = Date.now();
      await js(`window.__editor.removeBackground('u2netp')`);
      const cov = await js(`(() => { const L = window.__editor.doc.layers[0]; return L.mask ? L.mask.data.reduce((a, v) => a + (v > 127), 0) / L.mask.data.length : -1; })()`);
      check('remove background works in the real app (worker + wasm over studio://)', cov > 0.05 && cov < 0.9, `coverage ${cov.toFixed ? cov.toFixed(3) : cov} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      if (src) {
        const t1 = Date.now();
        await js(`window.__editor.quickClick({ x: 215, y: 280 }, true)`);
        const q = await js(`(() => { const m = window.__editor.quick.preview; return m ? m.data.reduce((a, v) => a + (v > 127), 0) / m.data.length : -1; })()`);
        check('AI object select works in the real app', q > 0.01 && q < 0.9, `coverage ${q.toFixed ? q.toFixed(3) : q} in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
      }
    }

    // 5. project file + gallery save through IPC
    const pj = path.join(tmp, 'test.lasproj');
    const r1 = await js(`window.studio.editor.projectSave({ json: JSON.stringify({ app: 'local-ai-image-studio', version: 1, layers: [] }), path: ${JSON.stringify(pj)} })`);
    check('project save writes the .lasproj file', r1.ok && r1.path === pj && fs.existsSync(pj) && JSON.parse(fs.readFileSync(pj, 'utf8')).version === 1, JSON.stringify(r1));
    const png = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'public', 'icon.png')).toString('base64');
    const r2 = await js(`window.studio.editor.save({ dataUrl: ${JSON.stringify(png)}, prompt: 'Editor test' })`);
    check('save to gallery returns an item', r2.ok && r2.item && r2.item.modelName === 'Editor', r2.error || '');
    if (r2.item) {
      const got = await js(`fetch('studio://image/${r2.item.id}').then((r) => r.status)`);
      check('saved picture is served back to the page', got === 200);
    }
  } catch (e) { check('no exception in the test', false, String(e && e.stack || e).slice(0, 400)); }
  console.log(ok ? '\nALL EDITOR DESKTOP CHECKS PASSED' : '\nSOME CHECKS FAILED');
  app.exit(ok ? 0 : 1);
}
