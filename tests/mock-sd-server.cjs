'use strict';
// Faithful stand-in for stable-diffusion.cpp's `sd-server` (native async API) used by tests.
const http = require('http'), zlib = require('zlib'), fs = require('fs');
const args = process.argv.slice(2);
const val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const port = Number(val('--listen-port'));
const modelPath = val('--diffusion-model') || val('-m') || '';
const dump = process.env.MOCK_DUMP; // file where the last request body is written for assertions

if (/broken/.test(modelPath)) {
  console.log(`[INFO   ] diffusion_engine.cpp:732  - loading diffusion model from '${modelPath}'`);
  console.log(`[ERROR  ] model_loader_files.cpp:25   - cannot inspect model source '${modelPath}': No such file or directory`);
  console.log('[ERROR  ] main.cpp:93   - new_sd_ctx_t failed'); process.exit(1);
}
if (/oom/.test(modelPath)) { console.log('ggml_cuda_init: ok\nCUDA error: out of memory\n[ERROR  ] main.cpp:93   - new_sd_ctx_t failed'); process.exit(1); }

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, shade) {
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, shade)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const jobs = new Map(); let counter = 0;
const send = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) }); res.end(b); };

async function runJob(job, body) {
  const steps = (body.sample_params && body.sample_params.sample_steps) || 4;
  const slow = /SLOW/.test(body.prompt);
  job.status = 'generating'; job.started = Date.now();
  await new Promise((r) => setTimeout(r, 150));
  for (let i = 1; i <= steps; i++) {
    if (job.cancel) { job.status = 'cancelled'; job.error = { code: 'cancelled', message: 'job cancelled by client' }; return; }
    process.stdout.write(`  |${'='.repeat(i % 20)}>${' '.repeat(20 - (i % 20))}| ${i}/${steps} - 0.0${slow ? 5 : 1}s/it\r`);
    await new Promise((r) => setTimeout(r, slow ? 50 : 30));
  }
  if (/FAIL/.test(body.prompt)) { console.log('[ERROR  ] stable-diffusion.cpp:4001 - generate_image failed'); job.status = 'failed'; job.error = { code: 'generation_failed', message: 'generate_image failed' }; return; }
  job.status = 'completed'; job.completed = Date.now();
  job.result = { images: Array.from({ length: body.batch_count || 1 }, (_, i) => ({ index: i, b64_json: png(8, 8, 40 + i * 60).toString('base64') })) };
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' && url === '/sdcpp/v1/capabilities') return send(res, 200, { model: { name: 'mock', path: modelPath }, supported_modes: ['img_gen'], limits: { min_width: 64, max_width: 2048, max_batch_count: 8 } });
  if (req.method === 'POST' && url === '/sdcpp/v1/img_gen') {
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { return send(res, 400, { error: 'invalid json' }); }
      if (dump) fs.writeFileSync(dump, JSON.stringify(body));
      if (typeof body.prompt !== 'string' || !body.width || !body.height) return send(res, 400, { error: 'invalid parameters' });
      const id = `job_${++counter}`; const job = { id, kind: 'img_gen', status: 'queued', created: Date.now(), queue_position: 0, result: null, error: null };
      jobs.set(id, job); runJob(job, body); send(res, 202, { id, kind: 'img_gen', status: 'queued', poll_url: `/sdcpp/v1/jobs/${id}` });
    }); return;
  }
  let m = /^\/sdcpp\/v1\/jobs\/([^/]+)$/.exec(url);
  if (req.method === 'GET' && m) { const j = jobs.get(m[1]); return j ? send(res, 200, j) : send(res, 404, { error: 'not found' }); }
  m = /^\/sdcpp\/v1\/jobs\/([^/]+)\/cancel$/.exec(url);
  if (req.method === 'POST' && m) { const j = jobs.get(m[1]); if (j) j.cancel = true; return send(res, 200, { id: m[1], status: 'cancel_generating' }); }
  send(res, 404, { error: 'unknown' });
});
setTimeout(() => server.listen(port, '127.0.0.1', () => console.log(`[INFO   ] server listening on 127.0.0.1:${port}`)), Number(process.env.MOCK_START_MS || 250));
process.on('SIGTERM', () => process.exit(0));
