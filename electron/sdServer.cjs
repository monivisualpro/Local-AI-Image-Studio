'use strict';
/**
 * electron/sdServer.cjs
 * Runs stable-diffusion.cpp's `sd-server` and talks to its native async API (/sdcpp/v1/...).
 * The model stays loaded between images, so only the first picture pays the loading time.
 * Loopback traffic uses Node's own fetch on purpose: it must never be routed through a proxy.
 */
const { spawn } = require('child_process');
const net = require('net');
const crypto = require('crypto');
const { parseProgressLine } = require('./catalog.cjs');
const stale = require('./stale.cjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

/** Plain-language explanation for the engine's real error output. */
function explainEngineError(log) {
  const text = String(log || '');
  const lines = text.split(/\r?\n/).filter((l) => /\[ERROR|\bERROR\b|error:|failed/i.test(l)).slice(-4);
  const tail = lines.join(' | ').replace(/\[(ERROR|WARN)\s*\]\s*[\w.]+:\d+\s*-\s*/g, '').slice(0, 240);
  let hint = '';
  if (/cannot inspect model source|No such file/i.test(text)) hint = 'A model file is missing. Open Models and press Download (or Repair) for this model.';
  else if (/unknown format|get sd version from file failed|init model loader/i.test(text)) hint = 'The engine does not recognise one of the model files (corrupt download or the wrong kind of file). Open Models and Repair the download.';
  else if (/out of memory|OOM|cudaMalloc|failed to allocate|alloc.*failed|VK_ERROR_OUT_OF/i.test(text)) hint = 'Not enough memory. In Settings set Memory mode to "Low memory", or download a smaller version (for example Q4) of this model.';
  else if (/ggml_cuda_init|no CUDA-capable|CUDA driver|cudart|nvcuda/i.test(text)) hint = 'The NVIDIA/CUDA engine could not start. Update your NVIDIA driver, or reinstall the engine with the "GPU (Vulkan)" build in Settings.';
  else if (/vulkan/i.test(text) && /fail|error|not found/i.test(text)) hint = 'The Vulkan GPU engine could not start. Update your graphics driver, or reinstall the engine with the "CPU only" build in Settings.';
  return { hint, tail };
}

class SdServer {
  /**
   * @param {{emit?:Function, command?:string, prefixArgs?:string[]}} o  command/prefixArgs let tests run a mock.
   */
  constructor({ emit, command, prefixArgs, pidFile } = {}) {
    this.pidFile = pidFile || null;
    this.emitFn = emit || (() => {});
    this.command = command || null;
    this.prefixArgs = prefixArgs || [];
    this.proc = null;
    this.port = 0;
    this.signature = '';
    this.state = 'stopped';
    this.modelId = null;
    this.log = '';
    this.progress = null;
    this.idleTimer = null;
    this.idleMinutes = 15;
    this.currentJob = null;
    this.starting = null;
  }

  emit(evt) { this.emitFn(evt); }
  setState(state, extra = {}) { this.state = state; this.emit({ type: 'server', state, modelId: this.modelId, ...extra }); }
  info() { return { state: this.state, modelId: this.modelId, port: this.port, busy: Boolean(this.currentJob) }; }

  clearIdle() { if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; } }
  armIdle() {
    this.clearIdle();
    if (!this.idleMinutes || this.idleMinutes <= 0 || this.state !== 'ready') return;
    this.idleTimer = setTimeout(() => { if (!this.currentJob) void this.stop('idle'); }, this.idleMinutes * 60000);
  }

  /** Starts (or reuses) the server for this exact model configuration. */
  async ensure({ serverPath, modelId, args, signature, startTimeoutMs = 10 * 60 * 1000 }) {
    this.clearIdle();
    if (this.starting) await this.starting.catch(() => {});
    if (this.proc && this.state === 'ready' && this.signature === signature) return this.info();
    if (this.currentJob) throw new Error('An image is being generated. Wait for it to finish or cancel it first.');
    await this.stop('switch');
    this.starting = this.start({ serverPath, modelId, args, signature, startTimeoutMs });
    try { return await this.starting; } finally { this.starting = null; }
  }

  async start({ serverPath, modelId, args, signature, startTimeoutMs }) {
    this.modelId = modelId;
    this.signature = signature;
    this.log = '';
    this.setState('loading', { message: 'Loading the model...' });
    const port = await freePort();
    this.port = port;
    const fullArgs = [...this.prefixArgs, ...args];
    const idx = fullArgs.indexOf('--listen-port');
    if (idx >= 0) fullArgs[idx + 1] = String(port); // the real port is chosen here, not by the caller
    const command = this.command || serverPath;
    const child = spawn(command, fullArgs, { windowsHide: true, cwd: undefined, env: { ...process.env } });
    this.proc = child;
    if (this.pidFile && child.pid) stale.record(this.pidFile, child.pid);
    let exited = false, exitCode = null;
    const onData = (d) => {
      const text = d.toString();
      this.log = (this.log + text).slice(-20000);
      for (const line of text.split(/[\r\n]+/)) {
        const p = parseProgressLine(line);
        if (p && this.currentJob) {
          this.progress = p;
          this.emit({ type: 'progress', jobId: this.currentJob.id, stage: 'sampling', ...p });
          if (this.stageCb) this.stageCb({ stage: 'sampling', step: p.step, total: p.total, etaSeconds: p.etaSeconds }); // instant, independent of polling
        }
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => { this.log += `\n${err.message}`; exited = true; exitCode = -1; });
    child.on('exit', (code) => {
      exited = true; exitCode = code;
      if (this.pidFile && this.proc === child) stale.forget(this.pidFile);
      if (this.proc === child) {
        this.proc = null;
        if (this.state !== 'stopped') this.setState(this.state === 'loading' ? 'error' : 'stopped', { message: 'The engine stopped.' });
      }
    });

    const deadline = Date.now() + startTimeoutMs;
    while (Date.now() < deadline) {
      if (exited) {
        const { hint, tail } = explainEngineError(this.log);
        this.proc = null;
        const err = new Error(hint || `The engine stopped while loading the model${tail ? `: ${tail}` : '.'}`);
        err.code = 'engine-exited';
        err.detail = tail;
        err.exitCode = exitCode;
        this.setState('error', { message: err.message });
        throw err;
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/sdcpp/v1/capabilities`, { signal: AbortSignal.timeout(2500) });
        if (res.ok) {
          this.caps = await res.json().catch(() => null);
          this.setState('ready', { message: 'Model loaded.' });
          this.armIdle();
          return this.info();
        }
      } catch { /* not listening yet */ }
      await sleep(400);
    }
    await this.stop('timeout');
    const err = new Error('The model took too long to load (over 10 minutes). Try a smaller version of the model or Low memory mode.');
    err.code = 'start-timeout';
    throw err;
  }

  async stop(reason = 'stop') {
    this.clearIdle();
    const child = this.proc;
    if (!child) { if (this.state !== 'stopped') this.setState('stopped', { reason }); return; }
    this.state = 'stopped';
    this.proc = null;
    await new Promise((resolve) => {
      const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } resolve(); }, 4000);
      child.once('exit', () => { clearTimeout(t); resolve(); });
      try { child.kill(); } catch { clearTimeout(t); resolve(); }
    });
    this.emit({ type: 'server', state: 'stopped', modelId: this.modelId, reason });
  }

  /**
   * Generates images. Resolves with { images: Buffer[], seconds }.
   * onStage receives { stage:'queued'|'loading'|'sampling'|'decoding', ... } updates.
   */
  async generate(body, { signal, onStage } = {}) {
    if (this.state !== 'ready' || !this.port) throw new Error('The model is not loaded yet.');
    this.clearIdle();
    const base = `http://127.0.0.1:${this.port}`;
    const started = Date.now();
    const job = { id: null, cancelled: false };
    this.currentJob = job;
    this.progress = null;
    this.setState('generating');
    const stage = (s) => { if (onStage) onStage(s); };
    this.stageCb = onStage || null;
    try {
      stage({ stage: 'queued' });
      const res = await fetch(`${base}/sdcpp/v1/img_gen`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
      if (res.status === 429) throw new Error('The engine is busy with another image. Try again in a moment.');
      if (!res.ok) throw new Error(`The engine rejected the request (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
      const submitted = await res.json();
      job.id = submitted.id;
      this.currentJob = job;
      const cancel = () => {
        job.cancelled = true;
        fetch(`${base}/sdcpp/v1/jobs/${job.id}/cancel`, { method: 'POST' }).catch(() => {});
      };
      if (signal) { if (signal.aborted) cancel(); else signal.addEventListener('abort', cancel, { once: true }); }

      let lastStage = '';
      for (;;) {
        await sleep(350);
        let jr;
        try { jr = await fetch(`${base}/sdcpp/v1/jobs/${job.id}`, { signal: AbortSignal.timeout(8000) }); }
        catch (err) { if (!this.proc) throw new Error(`The engine stopped unexpectedly. ${explainEngineError(this.log).hint || ''}`.trim()); continue; }
        if (!jr.ok) throw new Error(`The engine lost track of the job (HTTP ${jr.status}).`);
        const j = await jr.json();
        if (j.status === 'queued') { if (lastStage !== 'queued') stage({ stage: 'queued', position: j.queue_position }); lastStage = 'queued'; }
        else if (j.status === 'generating') {
          const s = this.progress ? 'sampling' : 'loading';
          if (s !== lastStage) stage({ stage: s });
          lastStage = s;
        } else if (j.status === 'completed') {
          stage({ stage: 'decoding' });
          const images = ((j.result && j.result.images) || []).map((im) => Buffer.from(im.b64_json, 'base64'));
          if (!images.length) throw new Error('The engine finished but returned no image.');
          return { images, seconds: (Date.now() - started) / 1000 };
        } else if (j.status === 'cancelled' || (j.error && j.error.code === 'cancelled')) {
          const e = new Error('Cancelled.'); e.aborted = true; throw e;
        } else if (j.status === 'failed') {
          const { hint } = explainEngineError(`${j.error && j.error.message} ${this.log.slice(-4000)}`);
          throw new Error(hint || (j.error && j.error.message) || 'The engine could not create the image.');
        }
      }
    } catch (err) {
      if (signal && signal.aborted && !(err && err.aborted)) { const e = new Error('Cancelled.'); e.aborted = true; throw e; }
      throw err;
    } finally {
      this.currentJob = null;
      this.stageCb = null;
      if (this.state === 'generating') this.setState('ready');
      this.armIdle();
    }
  }

  /** What the engine is doing right now, for the "why is it slow?" panel. */
  diagnose() {
    const log = this.log || '';
    let backend = 'unknown';
    if (/ggml_cuda_init: found \d+ CUDA|CUDA0|using CUDA/i.test(log)) backend = 'cuda';
    else if (/ggml_vulkan: Found \d+ Vulkan|Vulkan0|using Vulkan/i.test(log)) backend = 'vulkan';
    else if (/Metal|MTL0/i.test(log)) backend = 'metal';
    else if (/using CPU backend|CPU backend|backend: CPU/i.test(log)) backend = 'cpu';
    const dev = /(?:Device \d+:|found \d+ (?:CUDA|Vulkan) devices?:?)\s*([^\r\n]+)/i.exec(log);
    const lines = log.split(/\r?\n/).filter((l) => l.trim());
    return { state: this.state, busy: Boolean(this.currentJob), backend, device: dev ? dev[1].trim().slice(0, 120) : '', progress: this.progress, tail: lines.slice(-25).join('\n') };
  }

  signatureOf(model, paths, memoryMode, extra = []) {
    return crypto.createHash('sha1').update(JSON.stringify([model.id, paths, memoryMode, extra])).digest('hex');
  }
}

module.exports = { SdServer, explainEngineError, freePort };
