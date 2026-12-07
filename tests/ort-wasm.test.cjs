'use strict';
// The selection / background-removal models need the ONNX Runtime .wasm file. A missing file made the app answer
// "Not found", which the browser reported as: "expected magic word 00 61 73 6d, found 4e 6f 74 20".
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), name = 'ort-wasm-simd-threaded.wasm';
const isWasm = (f) => { const b = Buffer.alloc(4); const fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); return b.equals(Buffer.from([0x00, 0x61, 0x73, 0x6d])); };
const src = path.join(root, 'node_modules', 'onnxruntime-web', 'dist', name);
assert(fs.existsSync(src) && isWasm(src), 'onnxruntime-web wasm missing: run npm install');
console.log('PASS  onnxruntime-web ships a valid wasm');
const built = path.join(root, 'dist', 'ort', name);
if (fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  assert(fs.existsSync(built) && isWasm(built), 'dist/ort wasm missing after vite build');
  console.log('PASS  vite build copies a valid wasm to dist/ort (packaged app can serve studio://ort/)');
} else console.log('SKIP  dist/ not built yet');
const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
assert(/node_modules.*onnxruntime-web/.test(main) && /'dist', 'ort'/.test(main), 'main.cjs must look in dist/ort');
console.log('PASS  protocol handler looks in dist/ort with fallbacks');
console.log('All ort wasm tests passed');
