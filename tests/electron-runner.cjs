'use strict';
// Serves dist/ on 127.0.0.1:3000 (what the app loads in dev mode) and runs the headless Electron test. Linux needs xvfb-run.
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
const server = spawn('python3', ['-m', 'http.server', '3000', '--bind', '127.0.0.1', '-d', 'dist'], { cwd: root, stdio: 'ignore' });
setTimeout(() => {
  const electron = path.join(root, 'node_modules', 'electron', 'dist', 'electron');
  const args = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', path.join(__dirname, 'electron-smoke.main.cjs')];
  const r = process.platform === 'linux' ? spawnSync('xvfb-run', ['-a', electron, ...args], { stdio: 'inherit' }) : spawnSync(electron, args.slice(3), { stdio: 'inherit' });
  server.kill();
  process.exit(r.status || 0);
}, 1000);
