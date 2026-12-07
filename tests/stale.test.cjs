'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const stale = require('../electron/stale.cjs');
let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-'));
  const file = path.join(dir, 'server.pid');
  // a leftover process really named "sd-server"
  const fake = path.join(dir, 'sd-server'); fs.copyFileSync('/bin/sleep', fake); fs.chmodSync(fake, 0o755);
  const orphan = spawn(fake, ['60'], { stdio: 'ignore', detached: true }); orphan.unref();
  stale.record(file, orphan.pid);
  check('leftover sd-server is stopped on next start', (await stale.killStale(file)) === true);
  await new Promise((r) => setTimeout(r, 300));
  check('process is really gone and the pid file removed', !alive(orphan.pid) || false, `pid ${orphan.pid}`);
  check('pid file removed', !fs.existsSync(file));
  // a PID that now belongs to some other program must NOT be killed
  const other = spawn('sleep', ['30'], { stdio: 'ignore' });
  stale.record(file, other.pid);
  check('a reused PID of a different program is left alone', (await stale.killStale(file)) === false && alive(other.pid));
  other.kill();
  check('no pid file -> nothing happens', (await stale.killStale(file)) === false);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})();
