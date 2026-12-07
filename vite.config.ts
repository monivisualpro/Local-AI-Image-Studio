import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import {defineConfig} from 'vite';

/** The ONNX Runtime WebAssembly file must ship inside dist/ort: the desktop app serves it as studio://ort/ (selection + background removal). */
const copyOrtWasm = () => ({
  name: 'copy-ort-wasm',
  closeBundle() {
    const name = 'ort-wasm-simd-threaded.wasm';
    const from = path.resolve(__dirname, 'node_modules/onnxruntime-web/dist', name);
    if (!fs.existsSync(from)) throw new Error(`${name} not found. Run "npm install" so onnxruntime-web is installed.`);
    fs.mkdirSync(path.resolve(__dirname, 'dist/ort'), { recursive: true });
    fs.copyFileSync(from, path.resolve(__dirname, 'dist/ort', name));
  },
});

export default defineConfig(() => {
  return {
    // Relative base ('./') is REQUIRED for the packaged Electron app.
    // Electron loads dist/index.html over the file:// protocol, so absolute
    // '/assets/...' URLs would 404 and the desktop window would stay blank.
    base: './',
    plugins: [react(), tailwindcss(), copyOrtWasm()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
