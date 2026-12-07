'use strict';
// Serves dist/ on 127.0.0.1:3000 and runs the real-Electron Editor test (Linux needs xvfb-run). Downloads the 4.6 MB U2-Net-P model from GitHub.
// Optional: EDITOR_TEST_IMAGE=<photo> to also test background removal; EDITOR_TEST_MODELS=<folder of .onnx files> to also test AI select.
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
const server = spawn('python3', ['-m', 'http.server', '3000', '--bind', '127.0.0.1', '-d', 'dist'], { cwd: root, stdio: 'ignore' });
setTimeout(() => {
  const electron = path.join(root, 'node_modules', 'electron', 'dist', 'electron');
  const args = ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', path.join(__dirname, 'electron-editor.main.cjs')];
  const r = process.platform === 'linux' ? spawnSync('xvfb-run', ['-a', electron, ...args], { stdio: 'inherit' }) : spawnSync(electron, args.slice(3), { stdio: 'inherit' });
  server.kill();
  process.exit(r.status || 0);
}, 1000);
