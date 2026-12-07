'use strict';
const cat = require('../electron/catalog.cjs');
let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const f = (p, gb = 1) => ({ path: p, size: Math.round(gb * 1024 ** 3), sha256: 'a'.repeat(64) });

// ---- catalog integrity
const problems = cat.validateCatalog();
check('catalog is valid (ids, regexes, licences, defaults)', problems.length === 0, problems.join('; '));
check('10 curated models (incl. MOSS-Image and Qwen-Image Edit 2511), all commercial-use', cat.catalog.models.length === 10 && cat.catalog.models.every((m) => m.license.commercial === true) && Boolean(cat.getModel('qwen-image-edit-2511')));
check('non-commercial models were removed (FLUX.2 dev, FLUX.2 klein 9B, Qwen-Image 2.1)', ['flux2-dev', 'flux2-klein-9b', 'qwen-image-2.1', 'qwen-image-2.1-uncensored'].every((id) => !cat.getModel(id)));
check('every model has a licence summary, conditions, licence link and usage text', cat.catalog.models.every((m) => m.license.summary && m.license.conditions.length > 0 && /^https:\/\//.test(m.license.url) && m.usage && m.usage.length > 20));
check('no model downloads its VAE from the gated FLUX.1-schnell repo (HTTP 401 without a token)', cat.catalog.models.every((m) => Object.values(m.components).every((c) => c.repo !== 'black-forest-labs/FLUX.1-schnell' || c.kind !== 'vae')));
check('friendly message for HTTP 401 on a gated file', (() => { const e = require('../electron/modelStore.cjs').friendlyDownloadError(new Error('HTTP 401 for https://huggingface.co/black-forest-labs/FLUX.1-schnell/resolve/main/ae.safetensors?download=true')); return /ae\.safetensors/.test(e) && /token/i.test(e) && /kept/.test(e); })());
check('Ovis-Image 7B and Chroma1-HD are Apache-2.0 + commercial OK', ['ovis-image-7b', 'chroma1-hd'].every((id) => { const m = cat.getModel(id); return m && /Apache/.test(m.license.name) && m.license.commercial === true; }));
check('Ovis-Image plan: GGUF + FLUX VAE + Ovis 2.5 encoder (real file names)', (() => { const o = cat.buildPlan(cat.getModel('ovis-image-7b'), {}, { 'leejet/Ovis-Image-7B-GGUF': [f('ovis_image-Q8_0.gguf', 7.33), f('ovis_image-Q4_0.gguf', 3.91), f('README.md', 0.001)], 'Comfy-Org/z_image_turbo': [f('split_files/vae/ae.safetensors', 0.34)], 'Comfy-Org/Ovis-Image': [f('split_files/text_encoders/ovis_2.5.safetensors', 4.79)] }); return o.files.map((x) => x.path).join('|') === 'ovis_image-Q8_0.gguf|split_files/vae/ae.safetensors|split_files/text_encoders/ovis_2.5.safetensors'; })());
check('Ovis-Image server args use --diffusion-model, --vae, --llm', (() => { const a = cat.buildServerArgs(cat.getModel('ovis-image-7b'), { diffusion: '/m/o.gguf', vae: '/m/ae.safetensors', llm: '/m/ovis.safetensors' }, { port: 1 }); return a.includes('--llm') && a.includes('--vae') && a.includes('--diffusion-model'); })());
check('Chroma1-HD plan picks Q5_K_M + T5-XXL fp8 and passes --t5xxl', (() => { const c = cat.getModel('chroma1-hd'); const p = cat.buildPlan(c, {}, { 'silveroxides/Chroma1-HD-GGUF': [f('Chroma1-HD-Q5_K_M.gguf', 6.19), f('Chroma1-HD-Q4_K_M.gguf', 5.18)], 'Comfy-Org/z_image_turbo': [f('split_files/vae/ae.safetensors', 0.34)], 'comfyanonymous/flux_text_encoders': [f('t5xxl_fp8_e4m3fn.safetensors', 4.9), f('t5xxl_fp16.safetensors', 9.8)] }); const a = cat.buildServerArgs(c, { diffusion: '/m/c.gguf', vae: '/m/v', t5xxl: '/m/t5' }, { port: 1 }); return p.files[0].path === 'Chroma1-HD-Q5_K_M.gguf' && p.files[2].path === 't5xxl_fp8_e4m3fn.safetensors' && a.includes('--t5xxl'); })());
check('every model states commercial yes/no', cat.catalog.models.every((m) => typeof m.license.commercial === 'boolean'));
check('Chroma carries a responsibility note (little built-in content filter)', /responsible/i.test(cat.getModel('chroma1-hd').contentNote));

// ---- user's repository: real file names from its README, plus look-alike decoys
const ucRepo = [
  f('qwen-image-2.1-UC-Q4_0.gguf', 4.2), f('qwen-image-2.1-UC-Q4_K_M.gguf', 4.6), f('qwen-image-2.1-UC-Q5_K_M.gguf', 5.2),
  f('qwen-image-2.1-UC-Q6_K.gguf', 5.9), f('qwen-image-2.1-UC-Q8_0.gguf', 7.6), f('qwen-image-2.1-UC-BF16.gguf', 14.2),
  f('qwen-image-2.1-UC-bf16.safetensors', 14.2), f('qwen-image-2.1-UC-fp8.safetensors', 7.1), f('qwen-image-2.1-UC-int8_convrot.safetensors', 7.4),
  f('qwen-image-2.1-uncensored-lora.safetensors', 0.03), f('vae/qwen_image_2.1_vae_bf16.safetensors', 0.68),
  f('text_encoders/qwen3vl_8b_int8_convrot.safetensors', 9.35), f('README.md', 0.001),
];
const qwenVL = [f('Qwen3VL-8B-Instruct-Q4_K_M.gguf', 5.0), f('Qwen3VL-8B-Instruct-Q8_0.gguf', 8.7), f('Qwen3VL-8B-Instruct-Q4_K_S.gguf', 4.8), f('mmproj-Qwen3VL-8B-Instruct-F16.gguf', 1.2), f('mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf', 0.7)];
// The catalogue no longer ships this model, but its layout (per-option repos, optional parts, decoy files) is what these tests exercise.
const m = {"id": "fixture-multi-repo", "name": "Test fixture (not in the catalogue)", "tagline": "Community variant of Qwen-Image 2.1 with no built-in content filter. Same requirements.", "vendor": "abenzerps (community)", "family": "qwen-image-2.1", "tasks": ["txt2img", "img2img", "edit"], "license": {"name": "Qwen Research License", "commercial": false}, "badges": ["Community", "Unfiltered", "Editing"], "contentNote": "This community build has no content filter. You are responsible for what you generate and for following the law and the Qwen Research License (non-commercial use).", "hardware": {"minVramGB": 8, "recVramGB": 12, "minRamGB": 16}, "defaults": {"steps": 20, "cfg": 6.0, "sampler": "euler", "width": 1024, "height": 1024, "strength": 0.7, "negativePrompt": true}, "flags": ["--diffusion-fa"], "components": {"diffusion": {"kind": "diffusion", "label": "Diffusion model (GGUF)", "repo": "abenzerps/Qwen-Image-2.1-Uncensored-GGUF", "default": "Q4_K_M", "quants": [{"id": "BF16", "match": "^qwen-image-2\\.1-UC-BF16\\.gguf$", "gb": 14.2, "note": "Full precision"}, {"id": "Q8_0", "match": "^qwen-image-2\\.1-UC-Q8_0\\.gguf$", "gb": 7.6}, {"id": "Q6_K", "match": "^qwen-image-2\\.1-UC-Q6_K\\.gguf$", "gb": 5.9}, {"id": "Q5_K_M", "match": "^qwen-image-2\\.1-UC-Q5_K_M\\.gguf$", "gb": 5.2}, {"id": "Q4_K_M", "match": "^qwen-image-2\\.1-UC-Q4_K_M\\.gguf$", "gb": 4.6, "note": "Recommended"}, {"id": "Q4_0", "match": "^qwen-image-2\\.1-UC-Q4_0\\.gguf$", "gb": 4.2, "note": "Smallest"}]}, "vae": {"kind": "vae", "label": "VAE", "repo": "abenzerps/Qwen-Image-2.1-Uncensored-GGUF", "file": "vae/qwen_image_2.1_vae_bf16.safetensors", "gb": 0.68}, "llm": {"kind": "llm", "label": "Text encoder (Qwen3-VL-8B)", "repo": "Qwen/Qwen3-VL-8B-Instruct-GGUF", "default": "Q4_K_M", "quants": [{"id": "Q4_K_M", "match": "^Qwen3VL-8B-Instruct-Q4_K_M\\.gguf$", "gb": 5.0}, {"id": "Q8_0", "match": "^Qwen3VL-8B-Instruct-Q8_0\\.gguf$", "gb": 8.7, "note": "Higher precision"}, {"id": "INT8", "repo": "abenzerps/Qwen-Image-2.1-Uncensored-GGUF", "match": "^text_encoders/qwen3vl_8b_int8_convrot\\.safetensors$", "gb": 9.35, "note": "Matches the original release"}]}, "llm_vision": {"kind": "llm_vision", "label": "Vision encoder (needed for image editing)", "repo": "Qwen/Qwen3-VL-8B-Instruct-GGUF", "optional": true, "default": "F16", "quants": [{"id": "F16", "match": "^mmproj-Qwen3VL-8B-Instruct-F16\\.gguf$", "gb": 1.2}]}}};
const trees = { 'abenzerps/Qwen-Image-2.1-Uncensored-GGUF': ucRepo, 'Qwen/Qwen3-VL-8B-Instruct-GGUF': qwenVL };

let plan = cat.buildPlan(m, {}, trees);
const byComp = Object.fromEntries(plan.files.map((x) => [x.component, x]));
check('default quant Q4_K_M picks the GGUF, not a safetensors decoy', byComp.diffusion.path === 'qwen-image-2.1-UC-Q4_K_M.gguf', byComp.diffusion.path);
check('VAE comes from the vae/ folder of the same repo', byComp.vae.path === 'vae/qwen_image_2.1_vae_bf16.safetensors');
check('text encoder default is Q4_K_M (not Q4_K_S/Q8)', byComp.llm.path === 'Qwen3VL-8B-Instruct-Q4_K_M.gguf');
check('vision encoder picks the F16 mmproj', byComp.llm_vision.path === 'mmproj-Qwen3VL-8B-Instruct-F16.gguf');
check('plan total is about 11.5 GB', Math.abs(plan.totalGB - (4.6 + 0.68 + 5.0 + 1.2)) < 0.01, plan.totalGB.toFixed(2) + ' GB');
check('files land in per-component folders (no name clashes)', new Set(plan.files.map((x) => x.rel)).size === plan.files.length && plan.files.every((x) => x.rel.includes('/')));

plan = cat.buildPlan(m, { quants: { diffusion: 'BF16', llm: 'INT8' }, optional: { llm_vision: false } }, trees);
const p2 = Object.fromEntries(plan.files.map((x) => [x.component, x]));
check('BF16 choice selects the 14 GB GGUF', p2.diffusion.path === 'qwen-image-2.1-UC-BF16.gguf');
check('INT8 text encoder is fetched from the Uncensored repo (per-option repo)', p2.llm.repo === 'abenzerps/Qwen-Image-2.1-Uncensored-GGUF' && p2.llm.path === 'text_encoders/qwen3vl_8b_int8_convrot.safetensors');
check('optional vision encoder can be skipped', !p2.llm_vision);
check('reposFor lists exactly the repos needed', cat.reposFor(m, { quants: { llm: 'INT8' }, optional: { llm_vision: false } }).sort().join() === 'abenzerps/Qwen-Image-2.1-Uncensored-GGUF');

// ---- renamed repo => clear, actionable error with the real file list
let err = null;
try { cat.buildPlan(m, {}, { ...trees, 'abenzerps/Qwen-Image-2.1-Uncensored-GGUF': [f('model-q4.gguf')] }); } catch (e) { err = e; }
check('changed file names -> error listing what IS there', err && err.code === 'no-match' && err.available.includes('model-q4.gguf'), err && err.message);

// ---- other families
const klein = cat.getModel('flux2-klein-4b');
const leejet = [f('flux-2-klein-4b-Q8_0.gguf', 4.3), f('flux-2-klein-4b-Q4_0.gguf', 2.46)];
const kp = cat.buildPlan(klein, {}, { 'leejet/FLUX.2-klein-4B-GGUF': leejet, 'Comfy-Org/vae-text-encorder-for-flux-klein-4b': [f('split_files/vae/flux2-vae.safetensors', 0.34)], 'unsloth/Qwen3-4B-GGUF': [f('Qwen3-4B-Q4_K_M.gguf', 2.5), f('Qwen3-4B-Q8_0.gguf', 4.3)] });
check('klein plan: Q8_0 + VAE + Qwen3-4B', kp.files.map((x) => x.path).join('|') === 'flux-2-klein-4b-Q8_0.gguf|split_files/vae/flux2-vae.safetensors|Qwen3-4B-Q4_K_M.gguf');
const opts = cat.describeOptions(klein, { 'leejet/FLUX.2-klein-4B-GGUF': leejet });
check('describeOptions reports live sizes + availability', opts.diffusion.options.length === 2 && opts.diffusion.options.every((o) => o.available) && Math.abs(opts.diffusion.options[0].gb - 4.3) < 0.01);

// ---- engine command
const paths = { diffusion: '/m/d.gguf', vae: '/m/v.safetensors', llm: '/m/l.gguf', llm_vision: '/m/mm.gguf' };
const args = cat.buildServerArgs(m, paths, { port: 5555 });
const flag = (n) => args[args.indexOf(n) + 1];
check('server args: loopback + port', flag('--listen-ip') === '127.0.0.1' && flag('--listen-port') === '5555');
check('server args map components to engine flags', flag('--diffusion-model') === '/m/d.gguf' && flag('--vae') === '/m/v.safetensors' && flag('--llm') === '/m/l.gguf' && flag('--llm_vision') === '/m/mm.gguf');
check('auto memory mode keeps the engine auto-fit (no forced offload)', !args.includes('--offload-to-cpu') && args.includes('--diffusion-fa'));
const low = cat.buildServerArgs(cat.getModel('sdxl-base'), { model: '/m/sdxl.safetensors', vae: '/m/vae.safetensors' }, { port: 1, memoryMode: 'low' });
check('SDXL uses -m (full checkpoint), low mode adds offload + tiling once', low[low.indexOf('-m') + 1] === '/m/sdxl.safetensors' && low.filter((a) => a === '--vae-tiling').length === 1 && low.includes('--offload-to-cpu'));
check('high memory mode drops tiling', !cat.buildServerArgs(cat.getModel('sdxl-base'), { model: 'x' }, { port: 1, memoryMode: 'high' }).includes('--vae-tiling'));

// ---- request body
let body = cat.buildGenerateRequest(klein, { prompt: '  a red fox  ', width: 1000, height: 600, count: 3 });
check('txt2img body: snapped size, distilled defaults', body.width === 1024 && body.height === 576 + 0 || body.height === 640 || body.height === 576, `${body.width}x${body.height}`);
check('txt2img body: steps/cfg from the model', body.sample_params.sample_steps === 4 && body.sample_params.guidance.txt_cfg === 1 && body.batch_count === 3 && body.prompt === 'a red fox');
check('no negative prompt sent to models that ignore it', !('negative_prompt' in cat.buildGenerateRequest(klein, { prompt: 'x', negative: 'blurry' })));
check('negative prompt sent to models that use it', cat.buildGenerateRequest(cat.getModel('sdxl-base'), { prompt: 'x', negative: ' blurry ' }).negative_prompt === 'blurry');
body = cat.buildGenerateRequest(cat.getModel('sdxl-base'), { mode: 'img2img', prompt: 'x', initImage: 'data:image/png;base64,AAAA', strength: 5 });
check('img2img: init_image without data: prefix, strength clamped', body.init_image === 'AAAA' && body.strength === 1);
body = cat.buildGenerateRequest(cat.getModel('sdxl-base'), { mode: 'img2img', prompt: 'remove it', initImage: 'data:image/png;base64,AAAA', maskImage: 'data:image/png;base64,MMMM', strength: 1 });
check('inpaint: mask_image is sent (base64 only) with img2img', body.mask_image === 'MMMM' && body.init_image === 'AAAA');
check('no mask_image unless a mask is given', !('mask_image' in cat.buildGenerateRequest(cat.getModel('sdxl-base'), { mode: 'img2img', prompt: 'x', initImage: 'AAAA' })));
body = cat.buildGenerateRequest(klein, { mode: 'edit', prompt: 'make it night', refImages: ['data:image/png;base64,QQ==', 'RR=='] });
check('edit: reference images sent as ref_images', JSON.stringify(body.ref_images) === '["QQ==","RR=="]' && !('init_image' in body));
let e1 = null; try { cat.buildGenerateRequest(cat.getModel('sdxl-base'), { mode: 'edit', prompt: 'x', refImages: ['A'] }); } catch (e) { e1 = e; }
check('edit on a model without edit support -> helpful error', e1 && /Image to Image instead/.test(e1.message));
let e2 = null; try { cat.buildGenerateRequest(klein, { mode: 'img2img', prompt: 'x' }); } catch (e) { e2 = e; }
check('img2img without an image -> error', e2 && /input image/.test(e2.message));

// ---- hardware fit
const pc = (vramGB, ramGB, unified = false) => ({ gpus: vramGB ? [{ name: 'GPU', vramMB: vramGB * 1024 }] : [], ramGB, unified });
check('klein 4B on a 12 GB GPU: runs fast', cat.estimateFit(klein, null, pc(12, 32)).level === 'great');
check('klein 4B on a 6 GB GPU with 16 GB RAM: works', cat.estimateFit(klein, null, pc(6, 16)).level === 'ok');
check('no GPU, 16 GB RAM, klein 4B: slow but possible', cat.estimateFit(klein, null, pc(0, 16)).level === 'slow');
check('Ovis-Image on a 2 GB GPU / 8 GB RAM: too heavy', cat.estimateFit(cat.getModel('ovis-image-7b'), null, pc(2, 8)).level === 'no');
check('Apple unified memory 32 GB runs klein fast', cat.estimateFit(klein, null, pc(0, 32, true)).level === 'great');

// ---- MOSS-Image + realism options (v20)
const moss = cat.getModel('moss-image-sft');
check('MOSS-Image is Apache-2.0, commercial OK, names its dependencies and needs engine build 982+', moss && /Apache/.test(moss.license.name) && moss.license.commercial === true && /Qwen3\.5/.test(moss.license.conditions.join(' ')) && moss.minEngineBuild === 982);
const mossTrees = {
  'leejet/MOSS-Image-SFT-GGUF': ['Q2_K', 'Q3_K', 'Q4_0', 'Q4_K', 'Q5_K', 'Q6_K', 'Q8_0'].map((q, i) => f(`MOSS-Image-SFT-${q}.gguf`, 2 + i * 0.6)).concat([f('README.md', 0.001)]),
  'Comfy-Org/MOSS-Image': [f('vae/flux2-vae.safetensors', 0.34), f('vae/flux2-vae_small.safetensors', 0.25), f('diffusion_models/moss_image_sft_bf16.safetensors', 10)],
  'unsloth/Qwen3.5-9B-GGUF': [f('Qwen3.5-9B-Q3_K_M.gguf', 4.67), f('Qwen3.5-9B-Q4_K_M.gguf', 5.6), f('Qwen3.5-9B-Q4_K_S.gguf', 5.4)],
  'OpenMOSS-Team/MOSS-Image-Base': [f('tokenizer/tokenizer.json', 0.02), f('tokenizer/tokenizer_config.json', 0.001)],
};
const mp = cat.buildPlan(moss, {}, mossTrees);
check('MOSS plan: Q8_0 GGUF + small Flux 2 VAE (not the big one) + Qwen3.5 Q4_K_M + tokenizer.json', mp.files.map((x) => x.path).join('|') === 'MOSS-Image-SFT-Q8_0.gguf|vae/flux2-vae_small.safetensors|Qwen3.5-9B-Q4_K_M.gguf|tokenizer/tokenizer.json', mp.files.map((x) => x.path).join('|'));
const ma = cat.buildServerArgs(moss, { diffusion: '/m/d.gguf', vae: '/m/v.safetensors', llm: '/m/q.gguf', tokenizer: '/m/tok.json' }, { port: 1 });
check('MOSS server args pass --tokenizer along with --diffusion-model, --vae and --llm', ma.includes('--tokenizer') && ma[ma.indexOf('--tokenizer') + 1] === '/m/tok.json' && ma.includes('--llm') && ma.includes('--vae') && ma.includes('--diffusion-model'));
check('engine build parsed from the release tag; custom/unknown engines are never blocked', cat.engineBuild('master-982-0518b34') === 982 && cat.engineBuild('') === null && cat.engineProblem(moss, 'custom') === null);
check('MOSS refuses the old tested engine (build 929) with a plain-language fix, accepts 982 and 1017', /build 982/.test(cat.engineProblem(moss, 'master-929-3f8527a')) && /Latest/.test(cat.engineProblem(moss, 'master-929-3f8527a')) && cat.engineProblem(moss, 'master-982-0518b34') === null && cat.engineProblem(moss, 'master-1017-be48649') === null);
check('models without minEngineBuild are never blocked', cat.engineProblem(cat.getModel('ovis-image-7b'), 'master-929-3f8527a') === null);
check('every preset is valid (sampler known, refine within limits)', cat.catalog.models.every((m) => (m.presets || []).every((p) => p.steps > 0 && cat.catalog.samplers.includes(p.sampler))));
check('Ovis and MOSS both offer a "Realistic detail" preset with a refine pass', ['ovis-image-7b', 'moss-image-sft'].every((id) => { const p = cat.getModel(id).presets.find((x) => x.id === 'realistic'); return p && p.hires && p.hires.scale > 1; }));

const base = { prompt: 'a cafe sign that reads "OPEN"', width: 1024, height: 1024 };
let rq = cat.buildGenerateRequest(moss, base);
check('no refine/VAE fields are sent unless asked for', !rq.hires && !rq.vae_tiling_params && !rq.sample_params.scheduler);
rq = cat.buildGenerateRequest(moss, { ...base, hires: { enabled: true, scale: 1.5, denoise: 0.35, steps: 15, upscaler: 'Lanczos' }, vaeMode: 'tiled', scheduler: 'karras' });
check('refine pass maps to the engine hires fields', rq.hires && rq.hires.enabled === true && rq.hires.scale === 1.5 && rq.hires.denoising_strength === 0.35 && rq.hires.steps === 15 && rq.hires.upscaler === 'Lanczos');
check('tiled VAE and scheduler map to engine fields', rq.vae_tiling_params.enabled === true && rq.sample_params.scheduler === 'karras');
check('"full" VAE explicitly turns tiling off; "default" scheduler sends nothing', cat.buildGenerateRequest(moss, { ...base, vaeMode: 'full', scheduler: 'default' }).vae_tiling_params.enabled === false && !cat.buildGenerateRequest(moss, { ...base, scheduler: 'default' }).sample_params.scheduler);
check('finished size accounts for the refine pass', (() => { const o = cat.outputSize(rq); return o.width === 1536 && o.height === 1536; })());
rq = cat.buildGenerateRequest(moss, { ...base, width: 2048, height: 1280, hires: { enabled: true, scale: 3, denoise: 0.3, upscaler: 'Lanczos' } });
check('refine scale is reduced so the result never exceeds 4096 px', Math.max(cat.outputSize(rq).width, cat.outputSize(rq).height) <= 4096 && rq.hires.scale < 3, JSON.stringify(cat.outputSize(rq)));
check('denoise is clamped to a safe range', cat.buildGenerateRequest(moss, { ...base, hires: { enabled: true, denoise: 5, upscaler: 'Lanczos' } }).hires.denoising_strength === 0.8);
check('unknown scheduler / refine upscaler are rejected, not passed to the engine', (() => { let a = false, b = false; try { cat.buildGenerateRequest(moss, { ...base, scheduler: 'evil' }); } catch { a = true; } try { cat.buildGenerateRequest(moss, { ...base, hires: { enabled: true, upscaler: 'x' } }); } catch { b = true; } return a && b; })());
check('refine pass is ignored for image-to-image (only text-to-image uses it)', !cat.buildGenerateRequest(cat.getModel('ovis-image-7b'), { ...base, mode: 'img2img', initImage: 'AAAA', hires: { enabled: true, upscaler: 'Lanczos' } }).hires);

// ---- progress parsing
const pr = cat.parseProgressLine('  |==========>                                       | 7/20 - 1.52s/it');
check('progress line parsed (step, total, ETA)', pr && pr.step === 7 && pr.total === 20 && Math.abs(pr.etaSeconds - 13 * 1.52) < 0.01);
check('it/s style also parsed', cat.parseProgressLine('| 2/4 - 2.00it/s').secPerIt === 0.5);
check('non-progress lines ignored', cat.parseProgressLine('loading tensors: 100%') === null);
process.exit(ok ? 0 : 1);
