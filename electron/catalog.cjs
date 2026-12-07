'use strict';
/**
 * electron/catalog.cjs
 * ---------------------------------------------------------------------------
 * Pure logic around the model catalog (no electron, no network): easy to test.
 *
 *  - validateCatalog       sanity-checks the JSON (regexes compile, ids unique ...)
 *  - resolveComponent      finds the real file in a repository listing (patterns, not guesses)
 *  - buildPlan             everything that must be downloaded for one model + the user's choices
 *  - buildServerArgs       the stable-diffusion.cpp `sd-server` command line
 *  - buildGenerateRequest  the /sdcpp/v1/img_gen request body
 *  - estimateFit           will this model run well on this PC?
 * ---------------------------------------------------------------------------
 */

const path = require('path');
const catalog = require('./imageModels.json');

const COMPONENT_FLAGS = {
  diffusion: '--diffusion-model',
  model: '-m',
  vae: '--vae',
  llm: '--llm',
  llm_vision: '--llm_vision',
  clip_l: '--clip_l',
  clip_g: '--clip_g',
  t5xxl: '--t5xxl',
  tokenizer: '--tokenizer',
};

/** Stable CLI order: matters only for readability in logs. */
const COMPONENT_ORDER = ['model', 'diffusion', 'vae', 'llm', 'llm_vision', 'clip_l', 'clip_g', 't5xxl', 'tokenizer'];

function allModels(custom = []) {
  return [...catalog.models, ...custom];
}

function getModel(id, custom = []) {
  return allModels(custom).find((m) => m.id === id) || null;
}

/* ------------------------------ validation ------------------------------- */

function validateCatalog(cat = catalog) {
  const problems = [];
  const ids = new Set();
  for (const m of cat.models) {
    if (ids.has(m.id)) problems.push(`duplicate model id ${m.id}`);
    ids.add(m.id);
    if (!m.name || !m.family || !Array.isArray(m.tasks) || !m.tasks.includes('txt2img')) problems.push(`${m.id}: name/family/tasks incomplete`);
    if (!m.defaults || !(m.defaults.steps > 0) || !(m.defaults.width >= 256)) problems.push(`${m.id}: bad defaults`);
    for (const pr of m.presets || []) {
      if (!pr.id || !pr.label || !(pr.steps > 0) || !(pr.cfg >= 0) || !(cat.samplers || []).includes(pr.sampler)) problems.push(`${m.id}: preset ${pr.id || '?'} is incomplete or uses an unknown sampler`);
      if (pr.hires && !((cat.hiresUpscalers || []).includes(pr.hires.upscaler) && pr.hires.scale >= 1.25 && pr.hires.scale <= 3 && pr.hires.denoise >= 0.1 && pr.hires.denoise <= 0.8)) problems.push(`${m.id}: preset ${pr.id} has invalid refine settings`);
    }
    if (m.minEngineBuild != null && !(m.minEngineBuild > 0)) problems.push(`${m.id}: bad minEngineBuild`);
    if (!m.license || typeof m.license.commercial !== 'boolean') problems.push(`${m.id}: licence must state commercial yes/no`);
    const comps = m.components || {};
    if (!comps.diffusion && !comps.model) problems.push(`${m.id}: needs a "diffusion" or "model" component`);
    for (const [key, c] of Object.entries(comps)) {
      if (!COMPONENT_FLAGS[c.kind]) problems.push(`${m.id}.${key}: unknown kind ${c.kind}`);
      if (!c.repo) problems.push(`${m.id}.${key}: missing repo`);
      if (!c.file && !(Array.isArray(c.quants) && c.quants.length)) problems.push(`${m.id}.${key}: needs "file" or "quants"`);
      const seen = new Set();
      for (const q of c.quants || []) {
        if (seen.has(q.id)) problems.push(`${m.id}.${key}: duplicate quant ${q.id}`);
        seen.add(q.id);
        try { new RegExp(q.match, 'i'); } catch { problems.push(`${m.id}.${key}.${q.id}: invalid regex`); }
        if (!(q.gb > 0)) problems.push(`${m.id}.${key}.${q.id}: missing size`);
      }
      if (c.quants && c.default && !c.quants.some((q) => q.id === c.default)) problems.push(`${m.id}.${key}: default quant not in list`);
    }
  }
  return problems;
}

/* ----------------------- resolving files in a listing --------------------- */

/**
 * @param {object} spec   a component from the catalog
 * @param {string} choice quant id (ignored for single-file components)
 * @param {Record<string, Array<{path:string,size:number,sha256?:string}>>} trees  repo -> files
 * @returns {{kind, repo, path, size, sha256, quantId, gb}}
 */
function resolveComponent(spec, choice, trees) {
  let repo = spec.repo;
  let file = spec.file;
  let match = null;
  let quantId = null;
  if (!file) {
    const quant = (spec.quants || []).find((q) => q.id === (choice || spec.default)) || (spec.quants || [])[0];
    if (!quant) throw resolutionError('no-quant', spec, []);
    quantId = quant.id;
    repo = quant.repo || spec.repo;
    file = quant.file || null;
    match = quant.match ? new RegExp(quant.match, 'i') : null;
  }
  const tree = trees[repo];
  if (!tree) throw resolutionError('no-listing', spec, [], repo);

  let hit = null;
  if (file) {
    hit = tree.find((f) => f.path === file) || tree.find((f) => f.path.toLowerCase() === file.toLowerCase());
  } else if (match) {
    const hits = tree.filter((f) => match.test(f.path) && !/\.(md|txt|json)$/i.test(f.path));
    // prefer the shortest path (avoids "-imatrix", "-split" variants), then the largest file
    hits.sort((a, b) => a.path.length - b.path.length || b.size - a.size);
    hit = hits[0] || null;
  }
  if (!hit) {
    const available = tree.filter((f) => /\.(gguf|safetensors|sft|ckpt|pth|bin)$/i.test(f.path)).map((f) => f.path).slice(0, 40);
    throw resolutionError('no-match', spec, available, repo);
  }
  return { kind: spec.kind, repo, path: hit.path, size: hit.size || 0, sha256: hit.sha256, quantId, gb: spec.gb || 0 };
}

function resolutionError(code, spec, available, repo) {
  const err = new Error(
    code === 'no-listing'
      ? `Could not read the file list of ${repo}.`
      : code === 'no-quant'
        ? `${spec.label || spec.kind}: no variant is defined.`
        : `Could not find "${spec.label || spec.kind}" in ${repo}. The repository may have changed its file names.`
  );
  err.code = code;
  err.component = spec.kind;
  err.repo = repo;
  err.available = available;
  return err;
}

/** Repositories that must be listed to plan this model with these choices. */
function reposFor(model, choices = {}) {
  const repos = new Set();
  for (const [key, spec] of Object.entries(model.components || {})) {
    if (spec.optional && choices.optional && choices.optional[key] === false) continue;
    const quant = (spec.quants || []).find((q) => q.id === (choices.quants && choices.quants[key] || spec.default));
    repos.add((quant && quant.repo) || spec.repo);
  }
  return [...repos];
}

/**
 * choices: { quants: { diffusion: 'Q4_K' ... }, optional: { llm_vision: false } }
 * Returns { files:[{component, repo, path, size, sha256, rel}], totalBytes, totalGB }
 */
function buildPlan(model, choices = {}, trees = {}) {
  const files = [];
  for (const [key, spec] of Object.entries(model.components || {})) {
    if (spec.optional && choices.optional && choices.optional[key] === false) continue;
    const hit = resolveComponent(spec, choices.quants && choices.quants[key], trees);
    files.push({
      component: key,
      kind: spec.kind,
      repo: hit.repo,
      path: hit.path,
      size: hit.size,
      sha256: hit.sha256,
      quantId: hit.quantId,
      rel: `${key}/${path.posix.basename(hit.path)}`,
    });
  }
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  return { files, totalBytes, totalGB: totalBytes / 1024 ** 3 };
}

/** What the UI can offer for each component, using real sizes from the listing when available. */
function describeOptions(model, trees = {}) {
  const out = {};
  for (const [key, spec] of Object.entries(model.components || {})) {
    if (spec.file) {
      const tree = trees[spec.repo];
      const hit = tree && tree.find((f) => f.path === spec.file);
      out[key] = { label: spec.label, optional: Boolean(spec.optional), fixed: true, gb: hit ? hit.size / 1024 ** 3 : spec.gb, available: tree ? Boolean(hit) : null, options: [] };
      continue;
    }
    const options = (spec.quants || []).map((q) => {
      const tree = trees[q.repo || spec.repo];
      let hit = null;
      if (tree) {
        const re = new RegExp(q.match, 'i');
        hit = tree.filter((f) => re.test(f.path)).sort((a, b) => a.path.length - b.path.length)[0] || null;
      }
      return { id: q.id, note: q.note || '', gb: hit ? hit.size / 1024 ** 3 : q.gb, available: tree ? Boolean(hit) : null, file: hit ? hit.path : null };
    });
    out[key] = { label: spec.label, optional: Boolean(spec.optional), fixed: false, default: spec.default, options };
  }
  return out;
}

/* ----------------------------- engine command ----------------------------- */

/**
 * @param {object} model       catalog entry
 * @param {Record<string,string>} paths  component key -> absolute file path
 * @param {{port:number, memoryMode?:'auto'|'low'|'high', threads?:number, extra?:string[]}} opts
 */
function buildServerArgs(model, paths, opts) {
  const args = ['--listen-ip', '127.0.0.1', '--listen-port', String(opts.port)];
  const keys = Object.keys(paths).sort((a, b) => COMPONENT_ORDER.indexOf(model.components[a].kind) - COMPONENT_ORDER.indexOf(model.components[b].kind));
  for (const key of keys) {
    const kind = model.components[key].kind;
    args.push(COMPONENT_FLAGS[kind], paths[key]);
  }
  const flags = new Set(model.flags || []);
  const mode = opts.memoryMode || 'auto';
  if (mode === 'low') { flags.add('--offload-to-cpu'); flags.add('--vae-tiling'); }
  if (mode === 'high') { flags.delete('--vae-tiling'); flags.delete('--offload-to-cpu'); }
  // "auto" keeps the engine's automatic placement (auto-fit): weights go to the GPU, RAM or disk as needed.
  args.push(...flags);
  if (opts.threads > 0) args.push('-t', String(opts.threads));
  if (Array.isArray(opts.extra)) args.push(...opts.extra);
  return args;
}

/* --------------------------- engine version check -------------------------- */

/** "master-982-0518b34" -> 982; anything else (custom engine, unknown) -> null. */
function engineBuild(tag) {
  const m = /^master-(\d+)-/.exec(String(tag || ''));
  return m ? Number(m[1]) : null;
}

/**
 * Some models need a newer stable-diffusion.cpp than the tested build. Returns a plain-language problem, or null when
 * the installed engine is fine or cannot be judged (a custom engine you pointed the app at is never blocked).
 */
function engineProblem(model, tag) {
  const need = model && model.minEngineBuild;
  if (!need) return null;
  const have = engineBuild(tag);
  if (have == null || have >= need) return null;
  return `${model.name} needs a newer image engine (build ${need} or later; installed is build ${have}). Open Settings, set the engine channel to "Latest" and press Install engine, then try again.`;
}

/* ------------------------------ request body ------------------------------ */

const ROUND = 64;

function snap(v, step = ROUND, min = 256, max = 2048) {
  const n = Math.round(Number(v) / step) * step;
  return Math.max(min, Math.min(max, n || 1024));
}

/**
 * params: { mode:'txt2img'|'img2img'|'edit', prompt, negative, width, height, steps, cfg, sampler, scheduler?,
 *           seed (-1 = random), count, strength?, initImage?(b64), refImages?(b64[]), loras?:[{path,multiplier}] }
 */
function buildGenerateRequest(model, params) {
  const d = model.defaults;
  const body = {
    prompt: String(params.prompt || '').trim(),
    width: snap(params.width ?? d.width),
    height: snap(params.height ?? d.height),
    seed: Number.isFinite(Number(params.seed)) ? Math.trunc(Number(params.seed)) : -1,
    batch_count: Math.max(1, Math.min(8, Math.trunc(Number(params.count) || 1))),
    output_format: 'png',
    sample_params: {
      sample_method: params.sampler || d.sampler,
      sample_steps: Math.max(1, Math.trunc(Number(params.steps ?? d.steps))),
      guidance: { txt_cfg: Number(params.cfg ?? d.cfg) },
    },
  };
  if (params.scheduler && params.scheduler !== 'default') {
    if (!(catalog.schedulers || []).includes(params.scheduler)) throw new Error(`Unknown scheduler "${params.scheduler}".`);
    body.sample_params.scheduler = params.scheduler;
  }
  if (d.distilledGuidance && params.distilledGuidance == null) body.sample_params.guidance.distilled_guidance = d.distilledGuidance;
  if (params.distilledGuidance != null) body.sample_params.guidance.distilled_guidance = Number(params.distilledGuidance);
  if (d.negativePrompt && params.negative && params.negative.trim()) body.negative_prompt = params.negative.trim();

  const mode = params.mode || 'txt2img';
  if (mode === 'img2img') {
    if (!params.initImage) throw new Error('Image to Image needs an input image.');
    body.init_image = stripDataUrl(params.initImage);
    body.strength = clamp(Number(params.strength ?? d.strength), 0.05, 1);
    // Inpainting: white = redraw, black = keep (the Editor also pastes the result back inside the mask only).
    if (params.maskImage) body.mask_image = stripDataUrl(params.maskImage);
  } else if (mode === 'edit') {
    const refs = (params.refImages || []).map(stripDataUrl).filter(Boolean);
    if (!refs.length) throw new Error('Edit mode needs at least one reference image.');
    if (!model.tasks.includes('edit')) throw new Error(`${model.name} cannot edit images with instructions. Use Image to Image instead.`);
    body.ref_images = refs;
  }
  addQuality(body, params);
  if (Array.isArray(params.loras) && params.loras.length) {
    const { loras, dropped } = sanitizeLoras(params.loras);
    if (dropped.length) throw new Error(`LoRA problem: ${dropped.map((d) => `${require('path').basename(d.path || '?')} (${d.why})`).join('; ')}. Remove it or fix the file.`);
    if (loras.length) body.lora = loras;
  }
  if (!body.prompt) throw new Error('Write a prompt first.');
  return body;
}

const MAX_OUT = 4096;

/** LoRA list from the screen -> what is sent to the engine: at most 4, a real .safetensors/.gguf/.sft file, strength -2..2. Anything else is dropped (and reported). */
const MAX_LORAS = 4;
function sanitizeLoras(list, exists = (p) => require('fs').existsSync(p)) {
  const out = [], dropped = [];
  for (const l of Array.isArray(list) ? list : []) {
    const p = l && typeof l.path === 'string' ? l.path : '';
    const m = Number(l && l.multiplier);
    if (!p || !/\.(safetensors|gguf|sft)$/i.test(p) || !require('path').isAbsolute(p)) { dropped.push({ path: p, why: 'not an absolute path to a .safetensors, .gguf or .sft file' }); continue; }
    if (!exists(p)) { dropped.push({ path: p, why: 'file not found' }); continue; }
    if (out.length >= MAX_LORAS) { dropped.push({ path: p, why: `only ${MAX_LORAS} LoRAs at once` }); continue; }
    out.push({ path: p, multiplier: Number.isFinite(m) ? Math.max(-2, Math.min(2, m)) : 1 });
  }
  return { loras: out, dropped };
}

/**
 * "Realistic detail" refine pass (hires fix) and VAE decode mode.
 *  hires: { enabled, scale 1.25..3, denoise 0.1..0.8, steps 0 = engine default, upscaler }
 *  vaeMode: 'auto' (engine default) | 'tiled' (needs less memory, large pictures) | 'full' (no tiles, best seams, most memory)
 * The second pass enlarges the first picture and redraws it lightly (like ComfyUI's "upscale, VAE-encode, KSampler at low
 * denoise" workflow). The output size is width*scale, capped at 4096 px on the long side.
 */
function addQuality(body, params) {
  const h = (params.mode || 'txt2img') === 'txt2img' ? params.hires : null;   // the refine pass belongs to text-to-image
  if (h && h.enabled) {
    if (!(catalog.hiresUpscalers || []).includes(h.upscaler || 'Lanczos')) throw new Error(`Unknown refine upscaler "${h.upscaler}".`);
    let scale = clamp(Number(h.scale ?? 1.5), 1.25, 3);
    const longest = Math.max(body.width, body.height);
    if (longest * scale > MAX_OUT) scale = Math.max(1.25, Math.floor((MAX_OUT / longest) * 100) / 100);
    if (longest * scale > MAX_OUT) throw new Error(`The refine pass would make the picture larger than ${MAX_OUT} px. Choose a smaller size first.`);
    body.hires = {
      enabled: true,
      upscaler: h.upscaler || 'Lanczos',
      scale: Math.round(scale * 100) / 100,
      steps: Math.max(0, Math.min(60, Math.trunc(Number(h.steps) || 0))),
      denoising_strength: clamp(Number(h.denoise ?? 0.35), 0.1, 0.8),
    };
  }
  if (params.vaeMode === 'tiled') body.vae_tiling_params = { enabled: true };
  else if (params.vaeMode === 'full') body.vae_tiling_params = { enabled: false };
}

/** The size of the finished picture (after any refine pass), in pixels. */
function outputSize(body) {
  const k = body.hires && body.hires.enabled ? body.hires.scale : 1;
  return { width: Math.round(body.width * k), height: Math.round(body.height * k) };
}

function stripDataUrl(s) {
  return String(s || '').replace(/^data:[^;]+;base64,/, '');
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
}

/* ---------------------------- hardware estimates --------------------------- */

/**
 * hw: { gpus:[{name, vramMB}], ramGB, unified:boolean }
 * Returns { level:'great'|'ok'|'slow'|'no', label, detail }
 */
function estimateFit(model, plannedGB, hw) {
  const total = plannedGB || sumComponentGB(model);
  const diffGB = ((model.components.diffusion || model.components.model || {}).gb) || estimateDiffusionGB(model);
  const vram = hw && hw.gpus && hw.gpus.length ? Math.max(...hw.gpus.map((g) => g.vramMB || 0)) / 1024 : 0;
  const ram = (hw && hw.ramGB) || 0;
  const unified = Boolean(hw && hw.unified);
  const memory = unified ? ram : vram;

  if (memory >= diffGB * 1.25 + 2.5) return { level: 'great', label: 'Runs fast', detail: `Fits in ${unified ? 'memory' : 'GPU memory'} (${memory.toFixed(0)} GB).` };
  if (memory >= Math.max(4, (model.hardware && model.hardware.minVramGB) || 6) && ram >= total * 1.2) {
    return { level: 'ok', label: 'Works', detail: 'Parts are moved to system RAM as needed: somewhat slower.' };
  }
  if (ram >= total * 1.5 && ram >= ((model.hardware && model.hardware.minRamGB) || 12)) {
    return { level: 'slow', label: vram ? 'Slow (low GPU memory)' : 'Very slow (CPU)', detail: vram ? 'Your GPU memory is small for this model; it will lean on system RAM.' : 'No usable GPU found: runs on the CPU.' };
  }
  return { level: 'no', label: 'Too heavy', detail: `Needs about ${total.toFixed(0)} GB of memory in total.` };
}

function sumComponentGB(model) {
  let sum = 0;
  for (const spec of Object.values(model.components || {})) {
    if (spec.optional) continue;
    if (spec.file) sum += spec.gb || 0;
    else {
      const q = (spec.quants || []).find((x) => x.id === spec.default) || (spec.quants || [])[0];
      sum += q ? q.gb : 0;
    }
  }
  return sum;
}

function estimateDiffusionGB(model) {
  const spec = model.components.diffusion || model.components.model;
  if (!spec) return 0;
  if (spec.file) return spec.gb || 0;
  const q = (spec.quants || []).find((x) => x.id === spec.default) || (spec.quants || [])[0];
  return q ? q.gb : 0;
}

/** Progress lines printed by the engine, e.g. "  |=====>   | 7/20 - 1.52s/it". */
function parseProgressLine(line) {
  const m = /(\d+)\s*\/\s*(\d+)\s*-\s*([\d.]+)\s*(s\/it|it\/s)/.exec(String(line));
  if (!m) return null;
  const step = Number(m[1]);
  const total = Number(m[2]);
  const rate = Number(m[3]);
  const secPerIt = m[4] === 's/it' ? rate : rate > 0 ? 1 / rate : 0;
  return { step, total, secPerIt, etaSeconds: Math.max(0, (total - step) * secPerIt) };
}

module.exports = {
  catalog,
  COMPONENT_FLAGS,
  allModels,
  getModel,
  validateCatalog,
  resolveComponent,
  reposFor,
  buildPlan,
  describeOptions,
  buildServerArgs,
  buildGenerateRequest,
  sanitizeLoras,
  engineBuild,
  engineProblem,
  outputSize,
  estimateFit,
  sumComponentGB,
  parseProgressLine,
  snap,
};
