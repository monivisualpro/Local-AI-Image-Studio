'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const MB = 1024 * 1024;

// mock Hugging Face with the same three repositories klein really uses
const repos = {
  'leejet/FLUX.2-klein-4B-GGUF': { 'flux-2-klein-4b-Q8_0.gguf': crypto.randomBytes(8 * MB), 'flux-2-klein-4b-Q4_0.gguf': crypto.randomBytes(4 * MB), 'README.md': Buffer.from('x') },
  'Comfy-Org/vae-text-encorder-for-flux-klein-4b': { 'split_files/vae/flux2-vae.safetensors': crypto.randomBytes(1 * MB), 'split_files/text_encoders/other.safetensors': crypto.randomBytes(1024) },
  'unsloth/Qwen3-4B-GGUF': { 'Qwen3-4B-Q4_K_M.gguf': crypto.randomBytes(3 * MB), 'Qwen3-4B-Q8_0.gguf': crypto.randomBytes(5 * MB) },
};
const gated = new Set(['black-forest-labs/FLUX.2-dev']);
let throttleBps = 0, served = 0;

const server = http.createServer(async (req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let m = /^\/api\/models\/(.+)\/tree\/main$/.exec(u);
  if (m) {
    if (gated.has(m[1])) { res.writeHead(403); return res.end(); }
    const files = repos[m[1]];
    if (!files) { res.writeHead(404); return res.end(); }
    const list = Object.entries(files).map(([p, b]) => ({ type: 'file', path: p, size: b.length, ...(b.length > MB / 2 ? { lfs: { oid: sha(b) } } : {}) }));
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(list));
  }
  m = /^\/(.+?\/[^/]+)\/resolve\/main\/(.+)$/.exec(u);
  if (m && repos[m[1]] && repos[m[1]][m[2]]) {
    const b = repos[m[1]][m[2]]; let s = 0, e = b.length - 1, st = 200;
    const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (r) { s = +r[1]; e = r[2] ? Math.min(+r[2], b.length - 1) : e; st = 206; }
    const h = { 'Content-Length': e - s + 1, 'Accept-Ranges': 'bytes' }; if (st === 206) h['Content-Range'] = `bytes ${s}-${e}/${b.length}`;
    res.writeHead(st, h);
    for (let p = s; p <= e; p += 65536) { const n = Math.min(65536, e - p + 1); if (!res.write(b.subarray(p, p + n))) await new Promise((x) => res.once('drain', x)); served += n; if (throttleBps) await new Promise((x) => setTimeout(x, (n / throttleBps) * 1000)); }
    return res.end();
  }
  res.writeHead(404); res.end();
});

server.listen(0, '127.0.0.1', async () => {
  process.env.HF_ENDPOINT = `http://127.0.0.1:${server.address().port}`;
  const store = require('../electron/modelStore.cjs');
  const cat = require('../electron/catalog.cjs');
  const hf = require('../electron/hf.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ms-'));
  const model = cat.getModel('flux2-klein-4b');
  let ok = true;
  const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };

  // inspect: live sizes + plan
  const info = await store.inspect(model, {}, '');
  check('inspect lists real quant sizes from the live repos', info.options.diffusion.options.every((o) => o.available) && Math.abs(info.options.diffusion.options[0].gb - 8 * MB / 1024 ** 3) < 1e-6);
  check('inspect plans the default download', info.plan && info.plan.files.length === 3 && info.planError === null);

  // gated + missing repos give friendly errors
  let e1 = null; try { await hf.fetchTree('black-forest-labs/FLUX.2-dev', ''); } catch (e) { e1 = e; }
  check('gated repository -> explains licence + token', e1 && e1.code === 'gated' && /access token/.test(e1.message));
  let e2 = null; try { await hf.fetchTree('nobody/nothing', ''); } catch (e) { e2 = e; }
  check('missing repository -> not-found message', e2 && e2.code === 'not-found');

  // interrupted download -> partial -> resume -> installed
  throttleBps = 6 * MB;
  const ac = new AbortController();
  let paused = false, lastP;
  try {
    await store.download({ root, model, signal: ac.signal, onProgress: (p) => { lastP = p; if (p.downloadedBytes > 5 * MB && !paused) { paused = true; ac.abort(); } } });
  } catch (e) { paused = e.aborted === true; }
  check('pause mid-download is clean', paused && lastP.status === 'paused');
  let st = (await store.listInstalled(root))['flux2-klein-4b'];
  check('half-done model is NOT installed (partial, missing parts listed)', st.state === 'partial' && st.missing.length > 0, st.missing.slice(0, 2).join(', '));
  throttleBps = 0;
  const before = served;
  const res = await store.download({ root, model, onProgress: (p) => { lastP = p; } });
  check('resume completes the download', res.state.state === 'installed');
  check('resume did not start from zero', served - before < 16 * MB * 0.8, `${((served - before) / MB).toFixed(1)} MB re-fetched of ${(res.plan.totalBytes / MB).toFixed(0)} MB`);
  st = (await store.listInstalled(root))['flux2-klein-4b'];
  check('complete model reports installed + paths for every component', st.state === 'installed' && ['diffusion', 'vae', 'llm'].every((k) => fs.existsSync(st.paths[k])));
  check('files byte-identical (SHA-256 verified by the engine)', sha(fs.readFileSync(st.paths.diffusion)) === sha(repos['leejet/FLUX.2-klein-4B-GGUF']['flux-2-klein-4b-Q8_0.gguf']));
  check('no .part files left', !fs.readdirSync(path.join(root, model.id), { recursive: true }).some((f) => /\.part/.test(f)));

  // damage: delete one file -> partial again, repair by downloading again
  fs.rmSync(st.paths.vae);
  st = (await store.listInstalled(root))['flux2-klein-4b'];
  check('a deleted file is detected', st.state === 'partial' && /flux2-vae/.test(st.missing[0]));
  const b2 = served;
  await store.download({ root, model });
  check('repair fetches only the missing file', served - b2 < 1.2 * MB, `${((served - b2) / MB).toFixed(2)} MB`);
  check('repaired model installed again', (await store.listInstalled(root))['flux2-klein-4b'].state === 'installed');

  // switch quantization: old file removed, new one downloaded
  await store.download({ root, model, choices: { quants: { diffusion: 'Q4_0' } } });
  const files = fs.readdirSync(path.join(root, model.id, 'diffusion'));
  check('switching to Q4_0 replaces the Q8_0 file (no wasted disk)', files.join() === 'flux-2-klein-4b-Q4_0.gguf', files.join());
  check('disk usage reported', (await store.diskUsage(root)) > 5 * MB);

  // custom model
  const custom = path.join(root, 'my.gguf'); fs.writeFileSync(custom, 'x');
  const list = await store.listInstalled(root, [{ id: 'custom-1', files: { diffusion: custom } }, { id: 'custom-2', files: { diffusion: path.join(root, 'gone.gguf') } }]);
  check('custom local models: present = installed, missing file = partial', list['custom-1'].state === 'installed' && list['custom-2'].state === 'partial');

  // delete
  await store.remove(root, model.id);
  check('delete frees the model', (await store.listInstalled(root))['flux2-klein-4b'].state === 'none');

  server.close(); fs.rmSync(root, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
});
