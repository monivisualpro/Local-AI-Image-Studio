'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const E = require('../electron/sdEngine.cjs');
const dl = require('../electron/downloadEngine.cjs');
let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const hw = (platform, arch, gpus) => ({ platform, arch, gpus: gpus.map((v) => ({ vendor: v })) });
const ids = (h) => E.recommendVariants(h).map((v) => v.id).join('>');

(async () => {
  // ---- which build for which PC
  check('Windows + NVIDIA: CUDA, then Vulkan, then CPU', ids(hw('win32', 'x64', ['nvidia'])) === 'cuda12>vulkan>cpu');
  check('Windows + AMD/Intel: Vulkan then CPU', ids(hw('win32', 'x64', ['amd'])) === 'vulkan>cpu' && ids(hw('win32', 'x64', ['intel'])) === 'vulkan>cpu');
  check('Windows without GPU: CPU', ids(hw('win32', 'x64', [])) === 'cpu');
  check('Linux with GPU: Vulkan then CPU; without: CPU', ids(hw('linux', 'x64', ['nvidia'])) === 'vulkan>cpu' && ids(hw('linux', 'x64', [])) === 'cpu');
  check('Apple Silicon: Metal', ids(hw('darwin', 'arm64', ['apple'])) === 'metal');
  check('unsupported systems get no build (clear error later)', ids(hw('darwin', 'x64', [])) === '' && ids(hw('win32', 'arm64', [])) === '');

  // ---- release page parsing (saved copy of the real GitHub page)
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'release-assets.html'), 'utf8');
  const assets = E.parseAssetsHtml(html, 'master-929-3f8527a');
  check('release page: 9 assets, each with its SHA-256', assets.length === 9 && assets.every((a) => /^[0-9a-f]{64}$/.test(a.sha256)), assets.map((a) => a.name.replace('sd-master-3f8527a-bin-', '')).join(', ').slice(0, 90));
  const pick = (v, p) => E.pickAssets(v, p, assets).map((a) => a.name.replace('sd-master-3f8527a-bin-', ''));
  check('CUDA build also fetches the CUDA runtime zip', pick('cuda12', 'win32').join('|') === 'win-cuda12-x64.zip|cudart-sd-bin-win-cu12-x64.zip');
  check('Windows Vulkan / CPU / Linux / Mac picks are exact', pick('vulkan', 'win32')[0] === 'win-vulkan-x64.zip' && pick('cpu', 'win32')[0] === 'win-cpu-x64.zip' && pick('cpu', 'linux')[0] === 'Linux-Ubuntu-24.04-x86_64.zip' && pick('vulkan', 'linux')[0] === 'Linux-Ubuntu-24.04-x86_64-vulkan.zip' && /^Darwin-macOS-.*-arm64\.zip$/.test(pick('metal', 'darwin')[0]));
  check('Linux CPU pick does not grab the rocm/vulkan zips', !/rocm|vulkan/.test(pick('cpu', 'linux')[0]));
  let miss = null; try { E.pickAssets('cuda12', 'win32', assets.filter((a) => !/cudart/.test(a.name))); } catch (e) { miss = e; }
  check('missing asset -> clear error', miss && /no .* build/i.test(miss.message));

  // ---- offline: falls back to the pinned, checksummed release
  dl.setFetch(async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }); });
  const pinned = await E.resolveRelease();
  dl.setFetch(null);
  check('offline -> pinned release with checksums', pinned.source === 'pinned' && pinned.assets.length === 9 && pinned.assets.every((a) => a.sha256) && /GitHub/.test(pinned.note));

  const tested = await E.resolveRelease(undefined, 'tested');
  check('default channel = the tested release, with checksums, no network needed', tested.tag === E.TESTED_TAG && tested.source === 'tested' && tested.assets.every((a) => a.sha256));

  // ---- REAL end-to-end install of the Linux CPU engine from GitHub
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eng-'));
  const events = [];
  const mgr = new E.EngineManager({ root, maxBytesPerSec: 12 * 1048576, emit: (e) => events.push(e) }); // throttled so the pause below is deterministic
  const pc = { platform: 'linux', arch: 'x64', gpus: [] };

  // pause part-way, then resume (no restart from zero)
  let pausedAt = 0;
  const paused = mgr.install({ hw: pc, channel: 'latest' });
  const t = setInterval(() => { const last = events.filter((e) => e.type === 'progress').pop(); if (last && last.step === 'download' && last.percent > 25 && !pausedAt) { pausedAt = last.downloadedBytes; mgr.pause(); } }, 50);
  const r1 = await paused; clearInterval(t);
  check('pause during the engine download is clean', r1.paused === true && !r1.error, `paused at ${(pausedAt / 1048576).toFixed(0)} MB`);
  check('nothing is installed while paused', mgr.paths() === null);
  events.length = 0;
  const r2 = await mgr.install({ hw: pc, channel: 'latest' });
  check('resume completes the install', r2.ok === true && r2.variant === 'cpu', r2.error || `tag ${r2.tag}`);
  const resumed = events.filter((e) => e.type === 'progress' && e.resumedBytes).pop();
  check('resume reused the already-downloaded part', resumed && resumed.resumedBytes > 5 * 1048576, resumed && `${(resumed.resumedBytes / 1048576).toFixed(0)} MB reused`);
  const st = await mgr.status(pc);
  check('status: installed with tag + build label', st.installed && st.installed.variant === 'cpu' && /CPU/.test(st.installed.variantLabel) && /^master-/.test(st.installed.tag), st.installed && st.installed.tag);
  const p = mgr.paths();
  check('sd-server and sd-cli exist and are executable', fs.existsSync(p.server) && fs.existsSync(p.cli) && (fs.statSync(p.server).mode & 0o111) !== 0);
  const devs = await mgr.listDevices();
  check('engine lists its compute devices', devs.length >= 1 && /CPU/.test(devs[0].backend), JSON.stringify(devs[0]));
  check('download archives were cleaned up', !fs.existsSync(path.join(root, 'downloads')) || fs.readdirSync(path.join(root, 'downloads')).filter((f) => f.endsWith('.zip')).length === 0);
  const up = await mgr.checkUpdate();
  check('update check compares installed vs latest', up.installed === st.installed.tag && typeof up.updateAvailable === 'boolean' && up.tested === E.TESTED_TAG);

  // ---- a build that cannot start -> automatic fallback to the next one
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'eng2-'));
  const tried = [];
  const mgr2 = new E.EngineManager({ root: root2, verify: async (exe) => { tried.push(path.basename(path.dirname(exe))); return tried.length === 1 ? { ok: false, out: 'libvulkan.so.1: cannot open shared object file' } : { ok: true, out: 'ok' }; } });
  const r3 = await mgr2.install({ hw: { platform: 'linux', arch: 'x64', gpus: [{ vendor: 'nvidia' }] } }); // tested channel (default)
  check('Vulkan build cannot start -> falls back to CPU build automatically', r3.ok && r3.variant === 'cpu' && r3.fellBackFrom === 'vulkan', `${r3.fellBackFrom} -> ${r3.variant}`);
  check('only the working build is kept on disk', fs.readdirSync(path.join(root2, 'bin')).length === 1);

  // ---- remove
  await mgr.remove();
  check('remove deletes the engine', mgr.paths() === null && !fs.existsSync(p.dir));

  fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(root2, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
