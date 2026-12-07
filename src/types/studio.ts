import type { DesignMeta } from '../design/types';

export type Task = 'txt2img' | 'img2img' | 'edit';
export type Mode = Task;

export interface QuantOption { id: string; note: string; gb: number; available: boolean | null; file?: string | null }
export interface ComponentInfo { label: string; optional: boolean; fixed: boolean; gb?: number; available?: boolean | null; default?: string; options: QuantOption[] }

/** Second "refine" pass (hires fix): enlarge the first picture, then redraw it lightly. */
export interface Hires { enabled: boolean; scale: number; denoise: number; steps: number; upscaler: string }
export type VaeMode = 'auto' | 'tiled' | 'full';
export interface ModelPreset { id: string; label: string; steps: number; cfg: number; sampler: string; scheduler?: string; hires: { scale: number; denoise: number; steps: number; upscaler: string } | null; note: string }

export interface CatalogModel {
  id: string; name: string; tagline: string; vendor: string; family: string; custom?: boolean;
  tasks: Task[];
  maxRefs?: number;
  license: { name: string; commercial: boolean; url?: string; source?: string; summary?: string; conditions?: string[] };
  usage?: string;
  minEngineBuild?: number;
  presets?: ModelPreset[];
  badges: string[]; contentNote?: string;
  hardware: { minVramGB: number; recVramGB: number; minRamGB: number };
  defaults: { steps: number; cfg: number; sampler: string; width: number; height: number; strength: number; negativePrompt: boolean; distilledGuidance?: number };
  components: Record<string, { kind: string; label: string; optional?: boolean; default?: string; gb?: number; repo?: string; quants?: { id: string; gb: number; note?: string }[] }>;
  state: 'none' | 'partial' | 'installed';
  missing: string[]; bytes: number;
  choices: { quants?: Record<string, string>; optional?: Record<string, boolean> } | null;
  fit: { level: 'great' | 'ok' | 'slow' | 'no'; label: string; detail: string };
  downloading: boolean;
}

export interface Choices { quants?: Record<string, string>; optional?: Record<string, boolean> }

export interface InspectResult {
  options: Record<string, ComponentInfo>;
  plan: { files: { component: string; path: string; size: number; repo: string }[]; totalBytes: number; totalGB: number } | null;
  planError: { message: string; code?: string; available: string[] } | null;
  problems: { repo: string; code: string; message: string }[];
}

export interface TransferProgress {
  modelId?: string; status?: string; state?: string; step?: string; message?: string; error?: string;
  percent: number; speedBps: number; etaSeconds: number | null; downloadedBytes: number; totalBytes: number;
  resumedBytes: number; connections: number; variant?: string | null; tag?: string | null; note?: string;
  files: { name: string; done: number; total: number; status: string; speed: number }[];
}

export interface HardwareInfo {
  platform: string; arch: string; cpu: string; cores: number; ramGB: number; unified: boolean; bestVramGB: number;
  gpus: { vendor: string; name: string; vramMB: number; driver?: string }[];
}

export interface EngineStatus {
  installed: { tag: string; variant: string; variantLabel: string; dir: string; installedAt: string } | null;
  recommended: { id: string; label: string; detail: string }[];
  running: TransferProgress | null;
  custom: string; testedTag: string; hasEngine: boolean;
  server: { state: string; modelId: string | null; busy: boolean };
}

export interface AppSettings {
  modelsPath: string; outputsPath: string; downloadLimitBps: number; memoryMode: 'auto' | 'low' | 'high';
  idleMinutes: number; engineChannel: 'tested' | 'latest'; customServerPath: string; customModels: unknown[];
  lastModelId: string; threads: number; acknowledgedNotice: boolean; hasToken: boolean;
}

export interface GalleryItem {
  id: string; createdAt: string; favorite: boolean; bytes: number;
  prompt: string; negative: string; modelId: string; modelName: string; mode: Mode;
  width: number; height: number; seed: number; steps: number; cfg: number; sampler: string;
  strength: number | null; refCount: number; seconds: number;
  /** Present on composed posters/thumbnails: the editable text layers. */
  design?: DesignMeta;
  /** Present on upscaled images. */
  upscale?: { from: string | null; scale: number; model: string };
}

export interface GenParams {
  mode: Mode; prompt: string; negative: string; width: number; height: number; steps: number; cfg: number;
  sampler: string; seed: number; count: number; strength?: number; initImage?: string; refImages?: string[]; maskImage?: string;
  scheduler?: string; hires?: Hires; vaeMode?: VaeMode;
  loras?: { path: string; multiplier: number }[];
}

export type GenEvent =
  | { genId: string; type: 'stage'; stage: 'queued' | 'loading-model' | 'loading' | 'sampling' | 'decoding'; step?: number; total?: number; etaSeconds?: number }
  | { genId: string; type: 'done'; items: GalleryItem[]; seconds: number }
  | { genId: string; type: 'error'; message: string; code?: string }
  | { genId: string; type: 'cancelled' }
  | { genId: string; type: 'notice'; message: string };

export interface Result<T = unknown> { ok: boolean; error?: string; code?: string; paused?: boolean; cancelled?: boolean; data?: T }

export interface StudioApi {
  isDesktop: boolean;
  app: {
    info(): Promise<{ version: string; platform: string; arch: string; userData: string; modelsPath: string; outputsPath: string; testedEngine: string }>;
    openExternal(url: string): Promise<boolean>; reveal(p: string): Promise<boolean>; selectFolder(): Promise<string | null>;
    selectImages(): Promise<{ name: string; dataUrl: string; params: string | null }[]>; selectModelFile(kind: string): Promise<string | null>;
  };
  hardware: { get(): Promise<HardwareInfo> };
  network: { check(): Promise<{ name: string; host: string; ok: boolean; ms: number; error?: string }[]> };
  settings: { get(): Promise<AppSettings>; patch(p: Partial<AppSettings> & { hfToken?: string }): Promise<AppSettings> };
  engine: {
    status(): Promise<EngineStatus>; install(o?: { variant?: string; channel?: string }): Promise<Result & { variant?: string; tag?: string }>;
    pause(): Promise<boolean>; remove(): Promise<boolean>; checkUpdate(): Promise<{ latest: string | null; installed: string | null; tested: string; updateAvailable: boolean }>;
    devices(): Promise<{ backend: string; name: string }[]>; onProgress(cb: (p: TransferProgress & { type: string }) => void): () => void;
  };
  server: { status(): Promise<{ state: string; modelId: string | null; busy: boolean }>; diagnostics(): Promise<ServerDiagnostics>; unload(): Promise<unknown>; onEvent(cb: (e: { type: string; state: string; modelId: string | null; message?: string; reason?: string }) => void): () => void };
  models: {
    list(): Promise<CatalogModel[]>; inspect(o: { modelId: string; choices?: Choices }): Promise<InspectResult>;
    download(o: { modelId: string; choices?: Choices }): Promise<Result>; pause(id: string): Promise<boolean>; remove(id: string): Promise<boolean>;
    addCustom(o: { name: string; files: Record<string, string>; steps?: number; cfg?: number }): Promise<{ ok: boolean; id: string }>;
    removeCustom(id: string): Promise<boolean>; disk(): Promise<{ bytes: number; path: string }>; onProgress(cb: (p: TransferProgress) => void): () => void;
  };
  generate: { start(o: { modelId: string; params: GenParams }): Promise<Result & { items?: GalleryItem[] }>; cancel(): Promise<boolean>; onEvent(cb: (e: GenEvent) => void): () => void };
  gallery: {
    list(q?: { offset?: number; limit?: number; query?: string; modelId?: string; favorites?: boolean }): Promise<{ total: number; items: GalleryItem[] }>;
    favorite(o: { id: string; value: boolean }): Promise<boolean>; remove(o: { ids: string[] }): Promise<boolean>; reveal(id: string): Promise<boolean>;
    export(id: string): Promise<string | null>; count(): Promise<number>;
  };
  upscale: {
    list(): Promise<{ models: UpscalerInfo[]; scales: number[]; engineReady: boolean; busy: boolean }>;
    download(id: string): Promise<Result & { paused?: boolean }>; pause(id: string): Promise<boolean>; remove(id: string): Promise<boolean>;
    run(o: { modelId: string; scale: number; itemId?: string; dataUrl?: string }): Promise<Result & { item?: GalleryItem; seconds?: number; cancelled?: boolean; code?: string }>;
    cancel(): Promise<boolean>;
    onProgress(cb: (p: UpscalerProgress) => void): () => void; onEvent(cb: (e: UpscaleEvent) => void): () => void;
  };
  diagnostics: {
    get(): Promise<Result & { app: string; electron: string; chrome: string; node: string; platform: string; arch: string; osRelease: string; cpus: number; cpuModel: string; ramGB: number; freeRamGB: number; modelsRoot: string; diskFreeGB: number | null; diskTotalGB: number | null; vision: { id: string; state: string }[] }>;
    logs(): Promise<Result & { lines: string[] }>;
  };
  vision: {
    list(): Promise<{ models: VisionModelInfo[] }>;
    download(id: string): Promise<Result & { paused?: boolean }>; pause(id: string): Promise<boolean>; remove(id: string): Promise<boolean>;
    importFile(id: string): Promise<Result & { canceled?: boolean; meta?: { sha256: string; bytes: number; importedFrom: string; importedAt: string } }>;
    onProgress(cb: (p: UpscalerProgress) => void): () => void;
  };
  editor: {
    save(o: { dataUrl: string; prompt?: string }): Promise<Result & { item?: GalleryItem }>;
    openImage(): Promise<Result & { files: { name: string; dataUrl: string }[] }>;
    projectSave(o: { json: string; defaultName?: string; path?: string | null }): Promise<Result & { path?: string | null; bytes?: number }>;
    projectOpen(o?: { path?: string }): Promise<Result & { canceled?: boolean; path?: string; json?: string }>;
    recentList(): Promise<Result & { paths?: string[] }>;
    exportFile(o: { base64: string; defaultName: string; ext: string }): Promise<Result & { path?: string | null; bytes?: number }>;
    runCommand(cb: (id: string) => void): () => void;
  };
  design: {
    save(o: { dataUrl: string; meta: Partial<GalleryItem> & { design?: DesignMeta } }): Promise<Result & { item?: GalleryItem }>;
    export(o: { dataUrl: string; defaultName: string; format: 'png' | 'jpeg'; maxBytes?: number }): Promise<Result & { path?: string | null; bytes?: number; quality?: number | null }>;
  };
  batch: {
    import(): Promise<Result & { canceled?: boolean; name?: string; ext?: string; text?: string }>;
    exportItem(o: { runName: string; index: number; label: string; itemId: string }): Promise<Result & { path?: string; dir?: string }>;
  };
  ocr: { run(o: { dataUrl: string; lang: string }): Promise<{ ok: boolean; error?: string; text?: string; confidence?: number; words?: number }> };
  fonts: {
    list(): Promise<UserFontFile[]>; add(): Promise<{ added: UserFontFile[]; skipped: string[] }>; remove(file: string): Promise<boolean>; clear(): Promise<number>;
  };
}

export interface VisionModelInfo { id: string; role: 'select' | 'remove-bg' | 'depth'; importOnly?: boolean; links?: Record<string, string>; imported?: { sha256: string; bytes: number; importedFrom: string; importedAt: string } | null; name: string; quality: string; tagline: string; license: string; source: string; files: { name: string; bytes: number }[]; totalBytes: number; state: 'none' | 'partial' | 'installed'; downloadedBytes: number }
export interface UpscalerInfo { id: string; name: string; native: number; kind: 'photo' | 'anime'; tagline: string; file: string; bytes: number; license: string; state: 'none' | 'partial' | 'installed'; downloadedBytes: number }
export interface UpscalerProgress { id: string; status: string; totalBytes: number; downloadedBytes?: number; percent?: number; speedBps?: number; error?: string }
export type UpscaleEvent = { id: string; type: 'stage'; stage: string; message: string } | { id: string; type: 'done'; item: GalleryItem; seconds: number } | { id: string; type: 'cancelled' } | { id: string; type: 'error'; message: string };

export interface UserFontFile { file: string; family: string; mime: string; data: string; invalid?: boolean }

declare global { interface Window { studio?: StudioApi } }

export interface ServerDiagnostics { state: string; busy: boolean; backend: 'cuda' | 'vulkan' | 'metal' | 'cpu' | 'unknown'; device: string; progress: { step: number; total: number; secPerIt: number } | null; tail: string; phase?: string; phaseSeconds?: number }
