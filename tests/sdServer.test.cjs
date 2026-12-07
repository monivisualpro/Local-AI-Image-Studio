'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { SdServer } = require('../electron/sdServer.cjs');
const cat = require('../electron/catalog.cjs');
let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const dump = path.join(os.tmpdir(), `mock-dump-${process.pid}.json`);
process.env.MOCK_DUMP = dump;
const klein = cat.getModel('flux2-klein-4b');
const MOCK = path.join(__dirname, 'mock-sd-server.cjs');
const isPng = (b) => b.length > 20 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const launch = (srv, model, p, mode = 'auto') => srv.ensure({ serverPath: 'unused', modelId: model.id, args: cat.buildServerArgs(model, p, { port: 1, memoryMode: mode }), signature: srv.signatureOf(model, p, mode), startTimeoutMs: 15000 });
const good = { diffusion: '/m/d.gguf', vae: '/m/v.safetensors', llm: '/m/l.gguf' };

(async () => {
  const events = [];
  const srv = new SdServer({ emit: (e) => events.push(e), command: process.execPath, prefixArgs: [MOCK] });

  // start
  const info = await launch(srv, klein, good);
  check('server starts and reports ready', info.state === 'ready' && info.port > 0 && events.some((e) => e.type === 'server' && e.state === 'loading'));
  const pid1 = srv.proc.pid;

  // txt2img with progress
  const stages = [];
  const body = cat.buildGenerateRequest(klein, { prompt: 'a red fox', width: 512, height: 512, steps: 6, count: 1, seed: 42 });
  const r = await srv.generate(body, { onStage: (s) => stages.push(s) });
  check('txt2img returns a valid PNG', r.images.length === 1 && isPng(r.images[0]));
  const sent = JSON.parse(fs.readFileSync(dump, 'utf8'));
  check('engine received the exact request (prompt, size, seed, steps, cfg)', sent.prompt === 'a red fox' && sent.width === 512 && sent.seed === 42 && sent.sample_params.sample_steps === 6 && sent.sample_params.guidance.txt_cfg === 1);
  const samp = stages.filter((s) => s.stage === 'sampling' && s.step);
  check('live progress parsed from the engine log (step x of y + ETA)', samp.length >= 1 && samp.every((s) => s.total === 6) && samp.some((s) => s.step >= 2) && typeof samp[0].etaSeconds === 'number', `${samp.length} updates, last ${samp.length ? samp[samp.length - 1].step : '-'}/6`);
  check('stages move queued -> sampling -> decoding', stages[0].stage === 'queued' && stages[stages.length - 1].stage === 'decoding');
  check('server returns to ready after a job', srv.state === 'ready');

  // batch
  const rb = await srv.generate(cat.buildGenerateRequest(klein, { prompt: 'x', steps: 2, count: 3 }));
  check('batch of 3 returns 3 distinct images', rb.images.length === 3 && new Set(rb.images.map((b) => b.toString('base64'))).size === 3);

  // image-to-image / edit payloads reach the engine intact
  await srv.generate(cat.buildGenerateRequest(klein, { mode: 'img2img', prompt: 'y', steps: 2, initImage: 'data:image/png;base64,AAAA', strength: 0.5 }));
  let s2 = JSON.parse(fs.readFileSync(dump, 'utf8'));
  check('img2img: init_image + strength delivered', s2.init_image === 'AAAA' && s2.strength === 0.5);
  await srv.generate(cat.buildGenerateRequest(klein, { mode: 'edit', prompt: 'z', steps: 2, refImages: ['QQ==', 'Qg=='] }));
  s2 = JSON.parse(fs.readFileSync(dump, 'utf8'));
  check('edit: ref_images delivered', JSON.stringify(s2.ref_images) === '["QQ==","Qg=="]');

  // reuse vs restart
  await launch(srv, klein, good);
  check('same model + settings: server is reused (no reload)', srv.proc.pid === pid1);
  await launch(srv, klein, good, 'low');
  check('changed memory mode: server restarts', srv.proc.pid !== pid1 && srv.state === 'ready');

  // failure inside the engine
  let fail = null; try { await srv.generate(cat.buildGenerateRequest(klein, { prompt: 'please FAIL', steps: 2 })); } catch (e) { fail = e; }
  check('failed job surfaces an error and the server stays usable', fail && /could not create|generate_image failed/i.test(fail.message) && srv.state === 'ready');

  // cancel mid-generation
  const ac = new AbortController();
  const slow = srv.generate(cat.buildGenerateRequest(klein, { prompt: 'SLOW one', steps: 200 }), { signal: ac.signal, onStage: (s) => { if (s.stage === 'sampling' && s.step > 2) ac.abort(); } });
  let cancelled = null; const t0 = Date.now(); try { await slow; } catch (e) { cancelled = e; }
  check('cancel stops the job quickly (not after 200 steps)', cancelled && cancelled.aborted === true && Date.now() - t0 < 6000, `${Date.now() - t0} ms`);
  const again = await srv.generate(cat.buildGenerateRequest(klein, { prompt: 'after cancel', steps: 2 }));
  check('server still works after a cancel', again.images.length === 1 && srv.state === 'ready');

  // model files problems -> plain-language messages
  const bad = new SdServer({ command: process.execPath, prefixArgs: [MOCK] });
  let e1 = null; try { await launch(bad, klein, { ...good, diffusion: '/m/broken.gguf' }); } catch (e) { e1 = e; }
  check('missing model file -> "open Models and Download/Repair"', e1 && /missing/i.test(e1.message) && /Models/.test(e1.message) && bad.state === 'error', e1 && e1.message.slice(0, 80));
  let e2 = null; try { await launch(bad, klein, { ...good, diffusion: '/m/oom.gguf' }); } catch (e) { e2 = e; }
  check('out of memory -> suggests Low memory mode / smaller model', e2 && /Low memory|smaller/i.test(e2.message), e2 && e2.message.slice(0, 80));

  // idle unload
  srv.idleMinutes = 0.01; srv.armIdle();
  await new Promise((r) => setTimeout(r, 1200));
  check('idle timeout unloads the model (frees VRAM)', srv.state === 'stopped' && !srv.proc && events.some((e) => e.type === 'server' && e.state === 'stopped' && e.reason === 'idle'));

  // engine crash during a job
  srv.idleMinutes = 0;
  await launch(srv, klein, good);
  const dying = srv.generate(cat.buildGenerateRequest(klein, { prompt: 'SLOW crash', steps: 200 }), { onStage: (s) => { if (s.stage === 'sampling' && s.step > 1) srv.proc.kill('SIGKILL'); } });
  let crash = null; try { await dying; } catch (e) { crash = e; }
  check('engine crash mid-job -> clear error (no hang)', crash && /stopped unexpectedly/i.test(crash.message), crash && crash.message.slice(0, 70));
  await srv.stop();

  // REAL sd-server binary: bad / missing model files
  const real = '/tmp/sdcpp/bin/sd-server';
  if (fs.existsSync(real)) {
    const rs = new SdServer({});
    fs.writeFileSync('/tmp/garbage.gguf', 'not a model');
    let r1 = null; try { await rs.ensure({ serverPath: real, modelId: 'x', args: ['--listen-port', '1', '--diffusion-model', '/tmp/garbage.gguf'], signature: 'a', startTimeoutMs: 20000 }); } catch (e) { r1 = e; }
    check('REAL engine: corrupt model file -> "Repair the download" message', r1 && /does not recognise|Repair/i.test(r1.message), r1 && r1.message.slice(0, 90));
    let r2 = null; try { await rs.ensure({ serverPath: real, modelId: 'x', args: ['--listen-port', '1', '--diffusion-model', '/tmp/not-there.gguf'], signature: 'b', startTimeoutMs: 20000 }); } catch (e) { r2 = e; }
    check('REAL engine: missing file -> "press Download" message', r2 && /missing/i.test(r2.message) && /Download/.test(r2.message), r2 && r2.message.slice(0, 90));
  }
  fs.rmSync(dump, { force: true });
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
