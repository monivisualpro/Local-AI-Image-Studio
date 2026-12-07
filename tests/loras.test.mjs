import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadLoras, saveLoras, addLora, activeLoras, clampStrength, nameOf } from '../src/services/loras.ts';
const cat = createRequire(import.meta.url)('../electron/catalog.cjs');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const ok = () => true;
t('sanitize keeps good files, clamps strength, caps at 4', () => {
  const r = cat.sanitizeLoras(Array.from({ length: 6 }, (_, i) => ({ path: `/m/l${i}.safetensors`, multiplier: i === 0 ? 9 : 0.5 })), ok);
  assert.equal(r.loras.length, 4); assert.equal(r.loras[0].multiplier, 2); assert.equal(r.dropped.length, 2);
});
t('sanitize drops wrong extension, relative paths and missing files', () => {
  const r = cat.sanitizeLoras([{ path: '/m/a.exe' }, { path: 'rel/a.safetensors' }, { path: '/m/gone.gguf' }, { path: 5 }, null], p => !p.includes('gone'));
  assert.equal(r.loras.length, 0); assert.equal(r.dropped.length, 5);
});
t('bad multiplier falls back to 1', () => assert.equal(cat.sanitizeLoras([{ path: '/m/a.sft', multiplier: 'x' }], ok).loras[0].multiplier, 1));
t('request body carries lora and refuses a bad file with a readable error', () => {
  const model = cat.allModels().find(m => m.tasks.includes('txt2img')) ?? cat.allModels()[0];
  const real = process.argv[1];   // an existing file with a wrong extension must fail
  assert.throws(() => cat.buildGenerateRequest(model, { prompt: 'x', loras: [{ path: real, multiplier: 1 }] }), /LoRA problem/);
  assert.throws(() => cat.buildGenerateRequest(model, { prompt: 'x', loras: [{ path: '/nope/none.safetensors', multiplier: 1 }] }), /file not found/);
  assert.equal(cat.buildGenerateRequest(model, { prompt: 'x' }).lora, undefined);
});
t('library: add, dedupe, reject non-LoRA, persist, switch on', () => {
  let l = addLora([], 'C:\\loras\\Style One.safetensors'); l = addLora(l, 'C:\\loras\\Style One.safetensors');
  assert.equal(l.length, 1); assert.equal(l[0].name, 'Style One'); assert.equal(l[0].on, false);
  assert.throws(() => addLora(l, 'C:\\x.txt'));
  l[0].on = true; l[0].strength = 0.8; const s = mem(); saveLoras(l, s);
  assert.deepEqual(loadLoras(s), l); assert.deepEqual(activeLoras(l), [{ path: 'C:\\loras\\Style One.safetensors', multiplier: 0.8 }]);
});
t('corrupt storage gives an empty list; strength clamps', () => {
  assert.deepEqual(loadLoras({ getItem: () => '{oops', setItem() {} }), []); assert.equal(clampStrength(7), 2); assert.equal(clampStrength('a'), 1); assert.equal(nameOf('/a/b/c.gguf'), 'c');
});
console.log(n + ' passed');
