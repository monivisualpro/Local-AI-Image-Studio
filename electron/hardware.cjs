'use strict';
/** What this PC can run: GPUs (NVIDIA via nvidia-smi, others via the OS), RAM, CPU. Cached for 5 minutes. */
const os = require('os');
const { execFile } = require('child_process');

function run(cmd, args, timeoutMs = 6000) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : String(stdout || '')));
    } catch {
      resolve(null);
    }
  });
}

async function nvidia() {
  const csv = await run('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits']);
  if (!csv) return [];
  return csv.split(/\r?\n/).filter((l) => l.trim()).map((l) => {
    const [name, mem, driver] = l.split(',').map((s) => s.trim());
    return { vendor: 'nvidia', name, vramMB: Number(mem) || 0, driver };
  });
}

async function windowsGpus() {
  const json = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress'], 10000);
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return (Array.isArray(parsed) ? parsed : [parsed]).map((g) => ({ vendor: vendorOf(g.Name), name: g.Name, vramMB: g.AdapterRAM && g.AdapterRAM < 4294967295 ? Math.round(g.AdapterRAM / 1048576) : 0 }));
  } catch { return []; }
}

async function linuxGpus() {
  const out = await run('lspci', ['-mm']);
  if (!out) return [];
  return out.split('\n').filter((l) => /VGA|3D controller|Display/i.test(l)).map((l) => {
    const parts = [...l.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    const name = parts.slice(2, 4).join(' ').trim() || l;
    return { vendor: vendorOf(name), name, vramMB: 0 };
  });
}

function vendorOf(name = '') {
  if (/nvidia|geforce|rtx|gtx|quadro/i.test(name)) return 'nvidia';
  if (/amd|radeon|ati\b/i.test(name)) return 'amd';
  if (/intel/i.test(name)) return 'intel';
  if (/apple/i.test(name)) return 'apple';
  return 'other';
}

let cache = null;
async function detect(force = false) {
  if (!force && cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.value;
  const platform = process.platform;
  const ramGB = os.totalmem() / 1024 ** 3;
  let gpus = await nvidia();
  if (platform === 'win32') {
    const all = await windowsGpus();
    for (const g of all) if (!(g.vendor === 'nvidia' && gpus.length) && !/microsoft basic|remote display|virtual/i.test(g.name || '')) gpus.push(g);
  } else if (platform === 'linux') {
    for (const g of await linuxGpus()) if (!(g.vendor === 'nvidia' && gpus.length)) gpus.push(g);
  } else if (platform === 'darwin') {
    gpus = [{ vendor: 'apple', name: `Apple GPU (${os.cpus()[0] ? os.cpus()[0].model : 'Apple Silicon'})`, vramMB: 0 }];
  }
  const unified = platform === 'darwin' && process.arch === 'arm64';
  const value = {
    platform, arch: process.arch,
    cpu: os.cpus()[0] ? os.cpus()[0].model.trim() : 'CPU', cores: os.cpus().length,
    ramGB: Math.round(ramGB * 10) / 10, unified, gpus,
    bestVramGB: gpus.reduce((m, g) => Math.max(m, (g.vramMB || 0) / 1024), 0),
  };
  cache = { at: Date.now(), value };
  return value;
}

module.exports = { detect, vendorOf };
