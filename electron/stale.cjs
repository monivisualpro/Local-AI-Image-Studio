'use strict';
/**
 * If the app crashes, the engine process could keep the model in GPU memory. We remember its PID and,
 * on the next start, stop it - but only if that PID is still an "sd-server" process (PIDs get reused).
 */
const fs = require('fs');
const { execFile } = require('child_process');

function processName(pid) {
  return new Promise((resolve) => {
    if (process.platform === 'win32') execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 8000 }, (e, out) => resolve(e ? '' : String(out)));
    else execFile('ps', ['-p', String(pid), '-o', 'comm='], { timeout: 8000 }, (e, out) => resolve(e ? '' : String(out)));
  });
}

function record(file, pid) { try { fs.writeFileSync(file, JSON.stringify({ pid, at: Date.now() })); } catch { /* best effort */ } }
function forget(file) { try { fs.rmSync(file, { force: true }); } catch { /* ignore */ } }

/** @returns {Promise<boolean>} true when a stale engine was stopped */
async function killStale(file) {
  let rec = null;
  try { rec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return false; }
  forget(file);
  if (!rec || !Number.isInteger(rec.pid) || rec.pid <= 1) return false;
  const name = await processName(rec.pid);
  if (!/sd-server/i.test(name)) return false;
  try { process.kill(rec.pid); return true; } catch { return false; }
}

module.exports = { record, forget, killStale };
