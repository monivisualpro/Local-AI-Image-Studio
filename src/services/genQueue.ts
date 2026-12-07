/** Generation queue: runs jobs one after another. Pure decision logic so it can be tested without the engine. */
import type { GenParams } from '../types/studio';
export interface QueueJob { id: number; modelId: string; modelName: string; params: GenParams; label: string; /** small preview pictures (data URLs, about 48 px) of the job's start / reference / mask pictures */ thumbs?: string[] }
export const MAX_QUEUE = 10;
export type QueueState = { jobs: QueueJob[]; paused: boolean; note?: string };
export const emptyQueue: QueueState = { jobs: [], paused: false };

export function enqueue(q: QueueState, job: Omit<QueueJob, 'id'>, nextId: number): QueueState {
  if (q.jobs.length >= MAX_QUEUE) throw new Error(`The queue holds at most ${MAX_QUEUE} jobs.`);
  return { ...q, jobs: [...q.jobs, { ...job, id: nextId }] };
}
export const removeJob = (q: QueueState, id: number): QueueState => ({ ...q, jobs: q.jobs.filter(j => j.id !== id) });
export const moveJob = (q: QueueState, id: number, dir: -1 | 1): QueueState => {
  const i = q.jobs.findIndex(j => j.id === id), k = i + dir; if (i < 0 || k < 0 || k >= q.jobs.length) return q;
  const jobs = [...q.jobs]; [jobs[i], jobs[k]] = [jobs[k], jobs[i]]; return { ...q, jobs };
};
/** What to do when the engine becomes free: start the next job, or pause the queue after a failure or a cancel (jobs are kept). */
export function afterRun(q: QueueState, stage: string): { q: QueueState; start?: QueueJob } {
  if (stage === 'error' || stage === 'cancelled') return { q: q.jobs.length ? { ...q, paused: true } : q };
  if (q.paused || !q.jobs.length) return { q };
  const [start, ...rest] = q.jobs; return { q: { ...q, jobs: rest }, start };
}
/** "Resume" starts the first waiting job right away. */
export function resume(q: QueueState): { q: QueueState; start?: QueueJob } {
  if (!q.jobs.length) return { q: { ...q, paused: false } };
  const [start, ...rest] = q.jobs; return { q: { jobs: rest, paused: false }, start };
}

export const QUEUE_KEY = 'studio.queue';
/** the pictures of a job, in the order they are shown as thumbnails: start picture, references, mask */
export const jobPictures = (p: GenParams): string[] => [p.initImage, ...(p.refImages ?? []), p.maskImage].filter((x): x is string => Boolean(x));
const hasPictures = (p: GenParams) => Boolean(p.initImage || p.maskImage || (p.refImages && p.refImages.length));
/** What is written to storage: jobs without pictures only (pictures are too big for browser storage). */
export function serializeQueue(q: QueueState, opts: { pictures?: boolean } = {}): { json: string; dropped: number } {
  // pictures only go to a store that can hold them (IndexedDB); browser local storage is too small
  const keep = opts.pictures ? q.jobs : q.jobs.filter(j => !hasPictures(j.params));
  return { json: JSON.stringify({ jobs: keep, dropped: q.jobs.length - keep.length }), dropped: q.jobs.length - keep.length };
}
/** After a restart: the saved jobs come back PAUSED (nothing starts by itself) with a note on what was lost. */
export function restoreQueue(raw: string | null): QueueState {
  try {
    const o = JSON.parse(raw || 'null'); const arr = Array.isArray(o?.jobs) ? o.jobs : [];
    const jobs: QueueJob[] = arr.filter((j: QueueJob) => j && Number.isFinite(j.id) && typeof j.modelId === 'string' && j.params && typeof j.params.prompt === 'string').slice(0, MAX_QUEUE);
    const dropped = Number.isFinite(o?.dropped) ? Number(o.dropped) : 0;
    if (!jobs.length) return emptyQueue;
    return { jobs, paused: true, note: `Restored ${jobs.length} job${jobs.length === 1 ? '' : 's'} from your last session. Nothing runs until you press Resume.${dropped ? ` ${dropped} job(s) with pictures could not be kept.` : ''}` };
  } catch { return emptyQueue; }
}
