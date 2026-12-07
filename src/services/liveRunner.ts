/** Debounced "run after the user stops" scheduler for live painting. One run at a time; changes that arrive while a run is going
 *  trigger exactly one more run afterwards (with the latest state), never a pile-up. Timers are injectable so it can be tested. */
export interface LiveRunnerOpts { delayMs: number; run: () => Promise<void>; setTimer?: (f: () => void, ms: number) => unknown; clearTimer?: (t: unknown) => void; onError?: (e: unknown) => void }
export interface LiveRunner { poke(): void; runNow(): void; stop(): void; readonly running: boolean; readonly active: boolean }
export function createLiveRunner(o: LiveRunnerOpts): LiveRunner {
  const set = o.setTimer ?? ((f, ms) => setTimeout(f, ms)), clear = o.clearTimer ?? (t => clearTimeout(t as ReturnType<typeof setTimeout>));
  let timer: unknown = null, running = false, pending = false, active = true;
  const fire = async () => {
    timer = null; if (!active) return;
    if (running) { pending = true; return; }
    running = true;
    try { await o.run(); } catch (e) { o.onError?.(e); } finally { running = false; }
    if (pending && active) { pending = false; schedule(); }
  };
  const schedule = () => { if (timer != null) clear(timer); timer = set(() => { void fire(); }, o.delayMs); };
  return {
    poke() { if (!active) return; if (running) { pending = true; return; } schedule(); },
    runNow() { if (!active) return; if (timer != null) { clear(timer); timer = null; } void fire(); },
    stop() { active = false; pending = false; if (timer != null) { clear(timer); timer = null; } },
    get running() { return running; }, get active() { return active; },
  };
}
