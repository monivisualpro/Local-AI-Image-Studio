import assert from 'node:assert/strict';
import { createLiveRunner } from '../src/services/liveRunner.ts';
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
// fake clock
const clock = () => { let now = 0, id = 0; const q = new Map(); return { setTimer: (f, ms) => { const i = ++id; q.set(i, { at: now + ms, f }); return i; }, clearTimer: i => q.delete(i), advance: async ms => { const end = now + ms; for (;;) { const next = [...q.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; now = next[1].at; q.delete(next[0]); next[1].f(); await Promise.resolve(); await Promise.resolve(); } now = end; }, size: () => q.size }; };
const defer = () => { let res; const p = new Promise(r => { res = r; }); return { p, res }; };
await t('many pokes inside the delay produce one run, after the delay', async () => { const c = clock(); let runs = 0; const r = createLiveRunner({ delayMs: 800, run: async () => { runs++; }, ...c });
  r.poke(); await c.advance(400); r.poke(); await c.advance(400); r.poke(); await c.advance(799); assert.equal(runs, 0); await c.advance(2); assert.equal(runs, 1); });
await t('a poke during a run does not start a parallel run; exactly one follow-up run happens afterwards', async () => { const c = clock(); let runs = 0, parallel = 0, maxPar = 0; const gate = [defer(), defer()];
  const r = createLiveRunner({ delayMs: 100, run: async () => { parallel++; maxPar = Math.max(maxPar, parallel); const g = gate[runs++]; await g.p; parallel--; }, ...c });
  r.poke(); await c.advance(100); assert.equal(runs, 1); assert.ok(r.running); r.poke(); r.poke(); await c.advance(500); assert.equal(runs, 1, 'no second run while the first is busy');
  gate[0].res(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await c.advance(100); assert.equal(runs, 2, 'one follow-up'); gate[1].res(); await Promise.resolve(); await Promise.resolve(); await c.advance(1000); assert.equal(runs, 2); assert.equal(maxPar, 1); });
await t('stop cancels a waiting run and ignores later pokes', async () => { const c = clock(); let runs = 0; const r = createLiveRunner({ delayMs: 100, run: async () => { runs++; }, ...c }); r.poke(); r.stop(); await c.advance(1000); r.poke(); await c.advance(1000); assert.equal(runs, 0); assert.equal(r.active, false); });
await t('runNow skips the wait and cancels the pending timer', async () => { const c = clock(); let runs = 0; const r = createLiveRunner({ delayMs: 5000, run: async () => { runs++; }, ...c }); r.poke(); r.runNow(); await Promise.resolve(); await Promise.resolve(); assert.equal(runs, 1); await c.advance(10000); assert.equal(runs, 1); });
await t('a failing run is reported and does not break later runs', async () => { const c = clock(); let runs = 0; const errs = []; const r = createLiveRunner({ delayMs: 10, run: async () => { runs++; if (runs === 1) throw new Error('boom'); }, onError: e => errs.push(e.message), ...c });
  r.poke(); await c.advance(10); await Promise.resolve(); await Promise.resolve(); assert.deepEqual(errs, ['boom']); assert.equal(r.running, false); r.poke(); await c.advance(10); assert.equal(runs, 2); });
console.log(n + ' passed');
