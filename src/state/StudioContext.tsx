import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { studio } from '../services/studio';
import type { AppSettings, CatalogModel, EngineStatus, GalleryItem, GenEvent, GenParams, HardwareInfo, Mode, TransferProgress } from '../types/studio';

export type Page = 'create' | 'design' | 'editor' | 'batch' | 'gallery' | 'models' | 'settings';
export interface GenState { running: boolean; stage: string; step?: number; total?: number; etaSeconds?: number; startedAt?: number; error?: string | null; errorCode?: string; modelId?: string }
export interface CreatePreset { mode?: Mode; modelId?: string; params?: Partial<GenParams>; initImage?: string; refImages?: string[] }
export interface DesignPreset { backgroundId?: string; item?: GalleryItem }
/** `action` says what the Editor should open after placing the picture: the depth panel (with automatic start), the depth effects, or the cut-out (mask) tool. */
export interface EditorPreset { item?: GalleryItem; action?: 'depth' | 'depth-effects' | 'mask' }
export interface Toast { id: number; text: string; kind: 'info' | 'error' | 'ok' }

interface Ctx {
  desktop: boolean;
  page: Page; setPage: (p: Page) => void;
  createTab: 't2i' | 'i2i'; setCreateTab: (t: 't2i' | 'i2i') => void;
  models: CatalogModel[]; refreshModels: () => Promise<void>;
  settings: AppSettings | null; patchSettings: (p: Partial<AppSettings> & { hfToken?: string }) => Promise<void>;
  engine: EngineStatus | null; refreshEngine: () => Promise<void>; engineProgress: (TransferProgress & { type?: string }) | null;
  hw: HardwareInfo | null;
  downloads: Record<string, TransferProgress>;
  gen: GenState; lastResults: GalleryItem[]; clearResults: () => void;
  generate: (modelId: string, params: GenParams) => Promise<void>; cancelGeneration: () => void;
  preset: CreatePreset | null; sendToCreate: (p: CreatePreset) => void; consumePreset: () => CreatePreset | null;
  designPreset: DesignPreset | null; sendToDesign: (p: DesignPreset) => void; consumeDesignPreset: () => DesignPreset | null;
  editorPreset: EditorPreset | null; sendToEditor: (p: EditorPreset) => void; consumeEditorPreset: () => EditorPreset | null;
  galleryVersion: number;
  toasts: Toast[]; toast: (text: string, kind?: Toast['kind']) => void;
}

const StudioContext = createContext<Ctx | null>(null);
export const useStudio = (): Ctx => {
  const c = useContext(StudioContext);
  if (!c) throw new Error('useStudio must be used inside <StudioProvider>');
  return c;
};

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [page, setPage] = useState<Page>('create');
  const [createTab, setCreateTab] = useState<'t2i' | 'i2i'>('t2i');
  const [models, setModels] = useState<CatalogModel[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [engineProgress, setEngineProgress] = useState<(TransferProgress & { type?: string }) | null>(null);
  const [hw, setHw] = useState<HardwareInfo | null>(null);
  const [downloads, setDownloads] = useState<Record<string, TransferProgress>>({});
  const [gen, setGen] = useState<GenState>({ running: false, stage: '' });
  const [lastResults, setLastResults] = useState<GalleryItem[]>([]);
  const [preset, setPreset] = useState<CreatePreset | null>(null);
  const [designPreset, setDesignPreset] = useState<DesignPreset | null>(null);
  const [editorPreset, setEditorPreset] = useState<EditorPreset | null>(null);
  const [galleryVersion, setGalleryVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current;
    setToasts(t => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), kind === 'error' ? 9000 : 4500);
  }, []);

  const refreshModels = useCallback(async () => { if (studio) setModels(await studio.models.list()); }, []);
  const refreshEngine = useCallback(async () => { if (studio) setEngine(await studio.engine.status()); }, []);
  const patchSettings = useCallback(async (p: Partial<AppSettings> & { hfToken?: string }) => {
    if (!studio) return;
    setSettings(await studio.settings.patch(p));
  }, []);

  // initial load
  useEffect(() => {
    if (!studio) return;
    void (async () => {
      setSettings(await studio.settings.get());
      setHw(await studio.hardware.get());
      await Promise.all([refreshModels(), refreshEngine()]);
    })();
  }, [refreshModels, refreshEngine]);

  // live events
  useEffect(() => {
    if (!studio) return;
    const offModels = studio.models.onProgress(p => {
      if (!p.modelId) return;
      setDownloads(d => ({ ...d, [p.modelId as string]: p }));
      if (p.status === 'complete' || p.status === 'paused' || p.status === 'error') void refreshModels();
    });
    const offEngine = studio.engine.onProgress(p => {
      setEngineProgress(p);
      if (p.type === 'finished') { void refreshEngine(); }
    });
    const offServer = studio.server.onEvent(() => { void refreshEngine(); });
    const offGen = studio.generate.onEvent((e: GenEvent) => {
      if (e.type === 'stage') setGen(g => ({ ...g, running: true, stage: e.stage, step: e.step ?? g.step, total: e.total ?? g.total, etaSeconds: e.etaSeconds ?? g.etaSeconds }));
      else if (e.type === 'done') { setLastResults(e.items); setGalleryVersion(v => v + 1); setGen({ running: false, stage: 'done' }); }
      else if (e.type === 'error') setGen({ running: false, stage: 'error', error: e.message, errorCode: e.code });
      else if (e.type === 'cancelled') setGen({ running: false, stage: 'cancelled' });
      else if (e.type === 'notice') toast(e.message, 'info');
    });
    return () => { offModels(); offEngine(); offServer(); offGen(); };
  }, [refreshModels, refreshEngine, toast]);

  const generate = useCallback(async (modelId: string, params: GenParams) => {
    if (!studio) return;
    setGen({ running: true, stage: 'queued', startedAt: Date.now(), modelId, error: null });
    setLastResults([]);
    const r = await studio.generate.start({ modelId, params });
    if (!r.ok && !r.cancelled) setGen({ running: false, stage: 'error', error: r.error || 'Generation failed.', errorCode: r.code });
  }, []);

  const cancelGeneration = useCallback(() => { void studio?.generate.cancel(); }, []);
  const sendToCreate = useCallback((p: CreatePreset) => { setPreset(p); setPage('create'); }, []);
  const consumePreset = useCallback(() => { const p = preset; setPreset(null); return p; }, [preset]);
  const sendToDesign = useCallback((p: DesignPreset) => { setDesignPreset(p); setPage('design'); }, []);
  const consumeDesignPreset = useCallback(() => { const p = designPreset; setDesignPreset(null); return p; }, [designPreset]);

  const sendToEditor = useCallback((p: EditorPreset) => { setEditorPreset(p); setPage('editor'); }, []);
  const consumeEditorPreset = useCallback(() => { const p = editorPreset; setEditorPreset(null); return p; }, [editorPreset]);

  const value = useMemo<Ctx>(() => ({
    desktop: Boolean(studio), page, setPage, createTab, setCreateTab, models, refreshModels, settings, patchSettings, engine, refreshEngine, engineProgress, hw, downloads,
    gen, lastResults, clearResults: () => setLastResults([]), generate, cancelGeneration, preset, sendToCreate, consumePreset, designPreset, sendToDesign, consumeDesignPreset, editorPreset, sendToEditor, consumeEditorPreset, galleryVersion, toasts, toast,
  }), [page, createTab, models, refreshModels, settings, patchSettings, engine, refreshEngine, engineProgress, hw, downloads, gen, lastResults, generate, cancelGeneration, preset, sendToCreate, consumePreset, designPreset, sendToDesign, consumeDesignPreset, editorPreset, sendToEditor, consumeEditorPreset, galleryVersion, toasts, toast]);

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
};
