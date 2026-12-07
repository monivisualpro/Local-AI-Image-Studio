/** Shared state of the AI controls (floating Generative Fill bar and the AI Tools dock use the same prompt, model and settings). */
export interface AiSessionState {
  modelId: string; refModelId: string; prompt: string; strength: number; grow: number; feather: number;
  working: string | null; lastAi: boolean;
}
type L = () => void;
export class AiSession {
  private s: AiSessionState = { modelId: '', refModelId: '', prompt: '', strength: 0.75, grow: 8, feather: 6, working: null, lastAi: false };
  private ls = new Set<L>();
  get = () => this.s;
  subscribe = (f: L) => { this.ls.add(f); return () => { this.ls.delete(f); }; };
  set(p: Partial<AiSessionState>) { this.s = { ...this.s, ...p }; this.ls.forEach(f => f()); }
}
export const aiSession = new AiSession();
