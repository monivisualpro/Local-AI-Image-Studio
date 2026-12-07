import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useIsActive } from '../state/PageActive';
import { hasGalleryDrag, readGalleryDrag } from '../components/GalleryStrip';
import { Download, FolderOpen, ImagePlus, Redo2, Save, Undo2, X, Plus, FilePlus2, Images, ChevronDown, ChevronRight, AppWindow } from 'lucide-react';
import { useStudio } from '../state/StudioContext';
import { studio, imageUrl } from '../services/studio';
import { editorSession } from '../editor/session';
import { useEditor } from '../editor/useEditor';
import { EditorDoc } from '../editor/doc';
import { parseProject, serializeProject } from '../editor/project';
import { exportPsd, importPsd } from '../editor/psd';
import { decodeTiff, encodeBmp, encodeGif, encodePdfFromJpeg, encodeTiff } from '../editor/formats';
import { CommandRegistry } from '../editor/commandRegistry';
import { createDefaultDefs, LocalShortcutStorage } from '../editor/commands';
import { DocTabs } from '../editor/docTabs';
import { ui } from '../editor/uiState';
import { TOOLS, Toolbar } from '../components/editor/Toolbar';
import { ToolOptions } from '../components/editor/ToolOptions';
import { LayersPanel, ChannelsPanel } from '../components/editor/LayersPanel';
import { PathsPanel } from '../components/editor/PathsPanel';
import { panelById, panelsIn } from '../editor/panels';
import { AdjustmentsPanel, BrushesPanel, CloneSourcePanel, ColorPanel, ExportPanel, HistogramPanel, MasksPanel, NavigatorPanel, SwatchesPanel } from '../components/editor/Panels';
import { BrushSettingsPanel } from '../components/editor/BrushSettingsPanel';
import { PreviewDialog } from '../components/editor/PreviewDialog';
import { PatternsPanel, ShapesPanel, ToolPresetsPanel, GradientsPanel, NotesPanel, LayerStylesPanel } from '../components/editor/LibraryPanels';
import { CharacterPanel, GlyphsPanel, ParagraphPanel, StylesPanel } from '../components/editor/TextPanels';
import { PenTestDialog } from '../components/editor/PenTestDialog';
import { SearchDialog } from '../components/editor/SearchDialog';
import { InfoPanel } from '../components/editor/InfoPanel';
import { PropertiesPanel } from '../components/editor/PropertiesPanel';
import { AiToolsDock } from '../components/editor/AiToolsDock';
import { BottomDock } from '../components/editor/BottomDock';
import { panelIcon } from '../components/editor/panelIcons';
import { FloatingPanels, PanelMenu } from '../components/editor/FloatingPanels';
import { MenuBar } from '../components/editor/MenuBar';
import { FloatingBar } from '../components/editor/FloatingBar';
import { CanvasOverlays, type Guide } from '../components/editor/CanvasOverlays';
import { restoreCustomTip } from '../editor/algo/brushEngine';
import { TextEditOverlay } from '../components/editor/TextEditOverlay';
import { ShortcutsDialog } from '../components/editor/ShortcutsDialog';
import { ColorRangeDialog } from '../components/editor/ColorRangeDialog';
import { BlendIfDialog } from '../components/editor/BlendIfDialog';
import { FilterGalleryDialog } from '../components/editor/FilterGalleryDialog';
import { LiquifyDialog } from '../components/editor/LiquifyDialog';
import { SelectMaskDialog } from '../components/editor/SelectMaskDialog';
import { DepthPanel, requestDepthAutoStart } from '../components/editor/DepthPanel';
import { AskDialog, AboutDialog, DiagnosticsDialog, MetadataDialog, ColorModeDialog, ManagePanelsDialog, CanvasSizeDialog, GalleryPick, ImageSizeDialog, NewDocDialog } from '../components/editor/EditorDialogs';
import { Button, cx } from '../components/ui';
import { docToSvg } from '../editor/svgExport';
import { liveTextMarkup } from '../design/svgText';
import { ensureFonts } from '../design/fonts';
import { embedFontCss } from '../design/svgFonts';
import { UpscaleDialog } from '../components/UpscaleDialog';
import { LivePaintPanel } from '../components/LivePaintPanel';
import { loadImage, fileToDataUrl } from '../utils/images';
import type { GalleryItem } from '../types/studio';
import type { ToolId } from '../editor/types';
import type { EditorController } from '../editor/controller';

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
const blankDoc = () => new EditorDoc(1920, 1080, '#ffffff');
const tabsFor = new WeakMap<EditorController, DocTabs<EditorDoc>>();

const Splitter: React.FC<{ onDrag: (dx: number) => void; onReset?: () => void; label: string; value?: number; vertical?: boolean }> = ({ onDrag, onReset, label, value, vertical }) => {
  const start = (e: React.PointerEvent) => {
    e.preventDefault(); let last = vertical ? e.clientY : e.clientX;
    const mv = (ev: PointerEvent) => { const c = vertical ? ev.clientY : ev.clientX; onDrag(c - last); last = c; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); document.body.style.cursor = ''; };
    document.body.style.cursor = vertical ? 'row-resize' : 'col-resize';
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const key = (e: React.KeyboardEvent) => { const s = e.shiftKey ? 40 : 10, k = vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']; if (e.key === k[0]) { e.preventDefault(); onDrag(-s); } else if (e.key === k[1]) { e.preventDefault(); onDrag(s); } };
  return (
    <div role="separator" tabIndex={0} aria-orientation={vertical ? 'horizontal' : 'vertical'} aria-label={label} aria-valuenow={value} title="Drag to resize. Double-click to reset." onPointerDown={start} onDoubleClick={onReset} onKeyDown={key} data-testid={vertical ? 'dock-vsplit' : 'dock-split'}
      className={cx('group relative shrink-0 bg-line-soft hover:bg-accent/60 active:bg-accent focus-visible:bg-accent outline-none', vertical ? 'h-[3px] cursor-row-resize' : 'w-[3px] cursor-col-resize')}>
      <span className={cx('absolute z-10', vertical ? '-top-[4px] -bottom-[4px] left-0 right-0' : '-left-[4px] -right-[4px] top-0 bottom-0')} />
      <span className={cx('absolute rounded-full bg-dim/60 group-hover:bg-accent', vertical ? 'left-1/2 -translate-x-1/2 top-[-1px] h-[5px] w-8' : 'top-1/2 -translate-y-1/2 left-[-1px] w-[5px] h-8')} />
    </div>
  );
};

const TabBtn: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode; panelId?: string }> = ({ on, onClick, children, panelId }) => (
  <button role="tab" aria-selected={on} onClick={onClick} draggable={Boolean(panelId) && !ui.get().panelsLocked} onDragStart={e => { if (panelId) { e.dataTransfer.setData('text/x-panel', panelId); e.dataTransfer.effectAllowed = 'move'; } }} onDragEnd={e => { if (panelId && e.dataTransfer.dropEffect === 'none') ui.floatPanelAt(panelId, e.clientX, e.clientY); }} title={panelId ? 'Drag to the other side to move this panel, or drop it on the canvas to float it' : undefined} className={cx('flex-1 h-8 px-2 whitespace-nowrap shrink-0 text-[12px] font-semibold', on ? 'text-accent border-b-2 border-accent' : 'text-dim hover:text-ink')}>{children}</button>
);

export const EditorPage: React.FC = () => {
  const active = useIsActive();
  const { setPage, toast, editorPreset, consumeEditorPreset, sendToDesign } = useStudio();
  const ctl = useEditor(editorSession());
  const doc = ctl.doc;
  const st = useSyncExternalStore(ui.subscribe, ui.get);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [galOpen, setGalOpen] = useState(false);
  const [cursorTxt, setCursorTxt] = useState('');
  const [over, setOver] = useState(false);
  const [guides, setGuides] = useState<Guide[]>([]);

  ctl.message = toast;
  ctl.showSelEdges = st.selEdges; ctl.snapOn = st.snap; ctl.snapGrid = st.grid; ctl.guideList = st.guides ? guides : []; ctl.guideAll = guides; ctl.setGuidesHook = setGuides;
  let tabs = tabsFor.get(ctl); if (!tabs) { tabs = new DocTabs<EditorDoc>(ctl, blankDoc); tabsFor.set(ctl, tabs); }
  tabs.sync();
  const tabsRef = tabs;
  ctl.openDocTab = d => { tabsRef.open(d, null); ctl.emit(); };
  ctl.focusDoc = d => { const t = tabsRef.tabs.find(x => x.doc === d); if (!t) return false; tabsRef.switchTo(t.id); ctl.emit(); return true; };

  const registry = useMemo(() => { const reg = new CommandRegistry(new LocalShortcutStorage()); reg.register(createDefaultDefs(ctl)); (window as unknown as { __registry?: CommandRegistry }).__registry = reg; return reg; }, [ctl]);

  useEffect(() => {
    if (!studio?.editor?.runCommand) return;
    const unsub = studio.editor.runCommand((id: string) => { if (typeof id === 'string') registry.run(id); });
    return () => unsub();
  }, [registry]);

  useEffect(() => { let u: string | null = null; try { u = localStorage.getItem('studio.customBrushTip'); } catch { /* none */ } if (u) void restoreCustomTip(u).then(ok => { if (ok) ctl.emit(); }); }, [ctl]);
  useEffect(() => {
    if (!canvasRef.current || !boxRef.current) return;
    const detach = ctl.attach(canvasRef.current, boxRef.current);
    const c = canvasRef.current; const wheel = (e: WheelEvent) => ctl.onWheel(e);
    c.addEventListener('wheel', wheel, { passive: false });
    return () => { c.removeEventListener('wheel', wheel); detach(); };
  }, [ctl]);

  /* ------------------------------------------------------------ files */
  const addDataUrl = useCallback(async (dataUrl: string, name: string, at?: { x: number; y: number }) => {
    const img = await loadImage(dataUrl);
    ctl.change(() => {
      if (ctl.doc.layers.length === 0 && ctl.doc.w === 1920 && ctl.doc.h === 1080 && !ctl.dirty) {   // untouched start document: take the picture's size
        const d = new EditorDoc(img.naturalWidth, img.naturalHeight, ctl.doc.bg); d.addCover(img, name); d.resetHistory('Open image'); ctl.setDoc(d);
      } else { const L = ctl.doc.addImage(img, name); if (at && L) { L.cx = at.x; L.cy = at.y; ctl.doc.bump(L); } }
    }, 'Add image');
    if (!at) ctl.fit();
  }, [ctl]);
  const addGallery = useCallback(async (item: { id: string; prompt: string }, at?: { x: number; y: number }) => {
    try { const r = await fetch(imageUrl(item.id)); await addDataUrl(await fileToDataUrl(await r.blob()), item.prompt.slice(0, 24) || 'Gallery image', at); }
    catch { toast('Could not open that image.', 'error'); }
  }, [addDataUrl, toast]);
  useEffect(() => {
    const p = consumeEditorPreset(); if (!p?.item) return;
    void addGallery(p.item).then(() => {
      if (p.action === 'depth') { requestDepthAutoStart(); ui.openPanel('depth'); }
      else if (p.action === 'depth-effects') ui.openPanel('depth');
      else if (p.action === 'mask') ui.openAi('removebg');
    });
  }, [editorPreset]); // eslint-disable-line react-hooks/exhaustive-deps

  const openPsdFile = useCallback(async (f: File) => {
    try {
      const r = importPsd(await f.arrayBuffer(), f.name.replace(/\.[^.]+$/, ''));
      tabsRef.open(r.doc, null);
      toast(r.notes.length ? `PSD opened. ${r.notes.slice(0, 3).join(' ')}${r.notes.length > 3 ? ` (+${r.notes.length - 3} more notes)` : ''}` : 'PSD opened with its layers.', r.notes.length ? 'info' : 'ok');
    } catch (e) { toast(`Could not open that PSD: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
  }, [toast]); // eslint-disable-line react-hooks/exhaustive-deps
  const openTiffFile = useCallback(async (f: File) => {
    try {
      const r = decodeTiff(new Uint8Array(await f.arrayBuffer())), c = document.createElement('canvas'); c.width = r.width; c.height = r.height;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0);
      await addDataUrl(c.toDataURL('image/png'), f.name.replace(/\.[^.]+$/, ''));
    } catch (e) { toast(`Could not open that TIFF: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
  }, [addDataUrl, toast]);
  const pickTiff = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.tif,.tiff'; i.onchange = () => { const f = i.files?.[0]; if (f) void openTiffFile(f); }; i.click(); };
  const exportFormat = (fmt: 'bmp' | 'tiff' | 'gif' | 'pdf') => {
    try {
      if (doc.layers.length === 0) { toast('Nothing to export yet. Add a picture first.', 'info'); return; }
      const c = doc.flatten(fmt === 'pdf'), w = c.width, h = c.height;
      const px = { data: c.getContext('2d')!.getImageData(0, 0, w, h).data, width: w, height: h };
      let bytes: Uint8Array, mime: string;
      if (fmt === 'bmp') { bytes = encodeBmp(px); mime = 'image/bmp'; }
      else if (fmt === 'tiff') { bytes = encodeTiff(px); mime = 'image/tiff'; }
      else if (fmt === 'gif') { bytes = encodeGif(px); mime = 'image/gif'; }
      else { const b64 = c.toDataURL('image/jpeg', 0.92).split(',')[1], bin = atob(b64), jpg = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) jpg[i] = bin.charCodeAt(i); bytes = encodePdfFromJpeg(jpg, w, h); mime = 'application/pdf'; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })); a.download = `${doc.name || 'Untitled'}.${fmt === 'tiff' ? 'tif' : fmt}`; a.click();
      toast(`${fmt.toUpperCase()} saved${fmt === 'gif' ? ' (256 colours, one frame)' : fmt === 'pdf' ? ' (one page, flattened on white)' : ''}.`, 'ok');
    } catch (e) { toast(`Could not write the ${fmt.toUpperCase()}: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
  };
  const pickPsd = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.psd'; i.onchange = () => { const f = i.files?.[0]; if (f) void openPsdFile(f); }; i.click(); };
  const savePsd = () => {
    try {
      if (doc.layers.length === 0) { toast('Nothing to export yet. Add a picture first.', 'info'); return; }
      const r = exportPsd(doc);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.bytes as BlobPart], { type: 'image/vnd.adobe.photoshop' })); a.download = `${doc.name || 'Untitled'}.psd`; a.click();
      toast(r.notes.length ? `PSD saved. ${r.notes.slice(0, 2).join(' ')}${r.notes.length > 2 ? ` (+${r.notes.length - 2} more notes)` : ''}` : 'PSD saved with all layers.', r.notes.length ? 'info' : 'ok');
    } catch (e) { toast(`Could not write the PSD: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
  };

  const pickFiles = useCallback(async () => {
    if (studio) { const r = await studio.editor.openImage(); for (const f of r.files || []) await addDataUrl(f.dataUrl, f.name.replace(/\.[^.]+$/, '')); }
    else { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,.tif,.tiff,.psd'; i.multiple = true; i.onchange = async () => { for (const f of Array.from(i.files || [])) if (/\.psd$/i.test(f.name)) await openPsdFile(f); else if (/\.tiff?$/i.test(f.name)) await openTiffFile(f); else await addDataUrl(await fileToDataUrl(f), f.name.replace(/\.[^.]+$/, '')); }; i.click(); }
  }, [addDataUrl]);
  const dropFiles = async (files: File[]) => { for (const f of files.filter(x => /\.psd$/i.test(x.name))) await openPsdFile(f); for (const f of files.filter(x => /\.tiff?$/i.test(x.name))) await openTiffFile(f); for (const f of files.filter(x => x.type.startsWith('image/'))) await addDataUrl(await fileToDataUrl(f), f.name.replace(/\.[^.]+$/, '')); };

  useEffect(() => {
    if (!active) return;
    const h = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const f = Array.from(e.clipboardData?.files || []).filter(x => x.type.startsWith('image/'));
      if (f.length) { e.preventDefault(); void dropFiles(f); }
    };
    window.addEventListener('paste', h); return () => window.removeEventListener('paste', h);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* --------------------------------------------------------- project */
  const saveProject = async (as = false) => {
    try {
      const json = serializeProject(doc);
      if (!studio) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = `${doc.name}.lasproj`; a.click(); return; }
      const r = await studio.editor.projectSave({ json, defaultName: doc.name, path: as ? null : ctl.filePath });
      if (r.ok && r.path) { ctl.filePath = r.path; ctl.dirty = false; doc.name = r.path.split(/[\\/]/).pop()!.replace(/\.lasproj$/, ''); toast(`Project saved: ${r.path}`, 'ok'); ctl.emit(); }
      else if (!r.ok) toast(r.error || 'Could not save the project.', 'error');
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  };
  const saveCopy = async () => {
    try {
      const json = serializeProject(doc);
      if (!studio) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = `${doc.name}-copy.lasproj`; a.click(); return; }
      const r = await studio.editor.projectSave({ json, defaultName: `${doc.name} copy`, path: null });
      if (r.ok && r.path) toast(`Copy saved: ${r.path} (this document keeps its own file)`, 'ok'); else if (!r.ok) toast(r.error || 'Could not save the copy.', 'error');
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  };
  const openProject = async (recentPath?: string) => {
    try {
      let json: string | undefined, path: string | null = null;
      if (studio) { const r = await studio.editor.projectOpen(recentPath ? { path: recentPath } : undefined); if (!r.ok) { toast(r.error || 'Could not open the project.', 'error'); return; } if (r.canceled || !r.json) return; json = r.json; path = r.path ?? null; }
      else { const f = await new Promise<File | null>(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.lasproj'; i.onchange = () => res(i.files?.[0] ?? null); i.click(); }); if (!f) return; json = await f.text(); }
      const d = await parseProject(json); if (path) d.name = path.split(/[\\/]/).pop()!.replace(/\.lasproj$/, '');
      tabsRef.open(d, path); toast('Project opened.', 'ok');
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  };

  /* ---------------------------------------------------------- export */
  const flat = (jpeg: boolean) => { const keep = doc.bg; if (jpeg && !doc.bg) doc.bg = '#ffffff'; const c = doc.flatten(false); doc.bg = keep; return c; };
  const exportAs = async (fmt: 'png' | 'jpeg') => {
    try {
      if (doc.layers.length === 0) { toast('Nothing to export yet. Add a picture first.', 'info'); return; }
      const dataUrl = flat(fmt === 'jpeg').toDataURL('image/png');
      if (!studio) { const a = document.createElement('a'); a.href = fmt === 'png' ? dataUrl : flat(true).toDataURL('image/jpeg', 0.92); a.download = `${doc.name}.${fmt === 'png' ? 'png' : 'jpg'}`; a.click(); return; }
      const r = await studio.design.export({ dataUrl, defaultName: doc.name, format: fmt });
      if (r.ok && r.path) toast(`Saved to ${r.path}`, 'ok'); else if (!r.ok) toast(r.error || 'Export failed.', 'error');
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  };
  const saveToGallery = async (thenDesign = false) => {
    if (!studio) { toast('Saving to the gallery needs the desktop app.', 'error'); return; }
    const r = await studio.editor.save({ dataUrl: doc.flatten(false).toDataURL('image/png'), prompt: `Editor: ${doc.name}` });
    if (!r.ok || !r.item) { toast(r.error || 'Could not save.', 'error'); return; }
    toast('Saved to your gallery.', 'ok'); if (thenDesign) sendToDesign({ item: r.item });
  };
  const closeTab = (id: string) => {
    if (tabsRef.isDirty(id) && !window.confirm('This document has unsaved changes. Close it anyway?')) return;
    tabsRef.close(id); ctl.emit();
  };
  const closeMany = (keep: string | null) => {
    const ids = tabsRef.tabs.map(t => t.id).filter(id => id !== keep);
    if (!ids.length) { toast('There are no other documents open.', 'info'); return; }
    const dirty = ids.filter(id => tabsRef.isDirty(id)).length;
    if (dirty && !window.confirm(`${dirty} of the ${ids.length} documents have unsaved changes. Close them anyway?`)) return;
    if (keep) tabsRef.switchTo(keep);
    for (const id of ids) tabsRef.close(id);
    ctl.emit();
  };
  const visionModel = async (role: 'select' | 'remove-bg') => {
    const r = await studio?.vision.list(); const l = (r?.models ?? []).filter(m => m.role === role && m.state === 'installed');
    return role === 'remove-bg' ? (l.find(m => m.id === 'isnet-general-use') ?? l[0]) : l[0];
  };

  // Repaint the canvas surround when the colour theme changes.
  useEffect(() => { const f = () => { ctl.markDirty(); ctl.emit(); }; window.addEventListener('studio-theme', f); return () => window.removeEventListener('studio-theme', f); }, [ctl]);
  // What the menu commands mean while the editor is open.
  useEffect(() => {
    const offs = [
      ui.register('new-doc', () => ui.openDialog('new')),
      ui.register('goto-models', () => setPage('models')),
      ui.register('close-tab', () => closeTab(tabsRef.activeId)),
      ui.register('close-all-tabs', () => closeMany(null)),
      ui.register('close-other-tabs', () => closeMany(tabsRef.activeId)),
      ui.register('open-image', () => { void pickFiles(); }),
      ui.register('add-image', () => { void pickFiles(); }),
      ui.register('open-project', () => { void openProject(); }),
      ui.register('import-gallery', () => setGalOpen(true)),
      ui.register('save-project', () => { void saveProject(false); }),
      ui.register('save-copy', () => { void saveCopy(); }),
      ui.register('open-recent', () => { void (async () => {
        const r = studio ? await studio.editor.recentList() : null; const paths = r?.paths ?? [];
        if (!paths.length) { toast(studio ? 'No recent projects yet. Projects you save or open appear here.' : 'Recent projects need the desktop app.', 'info'); return; }
        ui.askValues({ title: 'Open recent project', fields: [{ id: 'p', label: 'Project', value: paths[0], options: paths.map(x => [x, x.split(/[\\/]/).pop() ?? x] as [string, string]) }], okLabel: 'Open', onOk: v => { void openProject(String(v.p)); } });
      })(); }),
      ui.register('export-as', () => { ui.openPanel('export'); }),
      ui.register('revert-project', () => { void (async () => {
        const path = ctl.filePath; if (!path || !studio) { toast('Revert needs a saved project and the desktop app.', 'info'); return; }
        try {
          const r = await studio.editor.projectOpen({ path }); if (!r.ok || !r.json) { toast(r.error || 'Could not read the saved project.', 'error'); return; }
          const d = await parseProject(r.json); d.name = path.split(/[\\/]/).pop()!.replace(/\.lasproj$/, ''); ctl.setDoc(d, path); toast('Reverted to the last saved version.', 'ok');
        } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
      })(); }),
      ui.register('save-project-as', () => { void saveProject(true); }),
      ui.register('export-png', () => { void exportAs('png'); }),
      ui.register('open-psd', () => { pickPsd(); }),
      ui.register('open-tiff', () => { pickTiff(); }),
      ui.register('export-svg', () => { void (async () => {
        try {
          if (doc.layers.length === 0) { toast('Nothing to export yet. Add a picture first.', 'info'); return; }
          // Plain text layers are written as live text (editable in Illustrator, Inkscape, Figma); everything else as before.
          await ensureFonts(doc.layers.filter(l => l.text).map(l => l.text!));
          const probe = document.createElement('canvas').getContext('2d')!;
          const liveText = (l: { text?: import('../design/types').TextLayer; canvas: { width: number; height: number } }) => (l.text ? liveTextMarkup(probe, l.text, l.canvas.width, l.canvas.height) : null);
          let r = docToSvg(doc, { liveText });
          let missing: string[] = [];
          if (r.live > 0 && r.fonts.length) { const f = await embedFontCss(r.fonts); missing = f.missing.filter(m => r.primary.includes(m)); r = docToSvg(doc, { liveText, fontCss: f.css }); }
          const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.svg], { type: 'image/svg+xml' })); a.download = `${doc.name || 'Untitled'}.svg`; a.click();
          const textLayers = doc.layers.filter(l => l.kind === 'text' && l.visible).length;
          toast(`SVG saved: ${r.vector} vector shape${r.vector === 1 ? '' : 's'}, ${r.live} of ${textLayers} text layer${textLayers === 1 ? '' : 's'} as live text, ${r.embedded} embedded picture${r.embedded === 1 ? '' : 's'}${missing.length ? `. Install these fonts to edit the text: ${missing.join(', ')}` : ''}${r.skipped.length ? `. Not exported: ${r.skipped.slice(0, 3).join('; ')}${r.skipped.length > 3 ? ` (+${r.skipped.length - 3} more)` : ''}` : ''}.`, 'ok');
        } catch (e) { toast(`Could not write the SVG: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
      })(); }),
      ui.register('export-bmp', () => { exportFormat('bmp'); }),
      ui.register('export-tiff', () => { exportFormat('tiff'); }),
      ui.register('export-gif', () => { exportFormat('gif'); }),
      ui.register('export-pdf', () => { exportFormat('pdf'); }),
      ui.register('export-psd', () => { savePsd(); }),
      ui.register('export-jpg', () => { void exportAs('jpeg'); }),
      ui.register('save-gallery', () => { void saveToGallery(false); }),
      ui.register('save-gallery-design', () => { void saveToGallery(true); }),
      ui.register('select-subject', () => { void ctl.selectSubject(); }),
      ui.register('remove-bg', () => { void visionModel('remove-bg').then(m => { if (m) void ctl.removeBackground(m.id); else { void ctl.removeBackground('u2netp'); } }); }),
    ];
    return () => offs.forEach(f => f());
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------------------------------- keyboard */
  useEffect(() => {
    if (!active) return;
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (registry.handleKey(e)) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && e.altKey && e.shiftKey && k === 'k') { e.preventDefault(); ui.openDialog('shortcuts'); return; }
      if (e.code === 'Space' && !e.repeat) { ctl.setSpace(true); e.preventDefault(); return; }
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) ctl.redo(); else ctl.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); ctl.redo(); return; }
      if (mod && k === 's') { e.preventDefault(); void saveProject(e.shiftKey); return; }
      if (mod && k === 'a') { e.preventDefault(); ctl.selectAll(); return; }
      if (mod && k === 'd') { e.preventDefault(); ctl.selectNone(); return; }
      if (mod && e.shiftKey && k === 'i') { e.preventDefault(); ctl.invertSelection(); return; }
      if (mod && k === 'j') { e.preventDefault(); if (e.shiftKey && doc.active) ctl.change(() => doc.duplicate(doc.active!.id), 'Duplicate'); else ctl.layerFromSelection(false); return; }
      if (mod && k === '0') { e.preventDefault(); ctl.fit(); return; }
      if (mod && k === '1') { e.preventDefault(); ctl.zoomAt(1); return; }
      if (mod && (k === '=' || k === '+')) { e.preventDefault(); ctl.zoomAt(ctl.view.zoom * 1.25); return; }
      if (mod && k === '-') { e.preventDefault(); ctl.zoomAt(ctl.view.zoom / 1.25); return; }
      if (mod) return;
      if (ctl.penKey(e)) { e.preventDefault(); return; }
      if (e.key === 'Enter' && ctl.inQuad) { e.preventDefault(); ctl.applyQuad(); return; }
      if (e.key === 'Enter' && ctl.inPuppet) { e.preventDefault(); ctl.applyPuppet(); return; }
      if (e.key === 'Enter' && ctl.hasCrop) { ctl.applyCrop(); return; }
      if (e.key === 'Enter' && ctl.tool === 'pcrop' && ctl.hasPerspective) { ctl.applyPerspective(); return; }
      if (e.key === 'Enter' && ctl.tool === 'polygon' && ctl.previewState?.kind === 'polygon' && ctl.previewState.pts.length > 2) { 
        // Close polygon lasso
        ctl.closePolygonLasso(e);
        return; 
      }
      if (e.key === 'Escape') { ctl.cancelQuad(); ctl.cancelPuppet(); ctl.cancelCrop(); ctl.cancelPerspective(); if (ctl.quick.points.length) ctl.clearQuick(); if (ctl.tool === 'polygon') { ctl.cancelPolygonLasso(); } return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && ctl.sliceKey(e)) { e.preventDefault(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); if (doc.sel) ctl.eraseSelection(); else if (doc.active) ctl.change(() => doc.remove(doc.active!.id), 'Delete layer'); return; }
      if (e.key === '[') { ctl.setOpt('size', Math.max(2, Math.round(ctl.opt.size * 0.85))); return; }
      if (e.key === ']') { ctl.setOpt('size', Math.min(400, Math.round(ctl.opt.size * 1.18) + 1)); return; }
      if (k === 'x') { const { fg, bg } = ctl.opt; ctl.opt.fg = bg; ctl.opt.bg = fg; ctl.emit(); return; }
      if (k === 'd') { ctl.opt.fg = '#000000'; ctl.opt.bg = '#ffffff'; ctl.emit(); return; }
      if (e.key.startsWith('Arrow') && ctl.tool === 'move' && doc.active && !doc.active.locked) {
        e.preventDefault(); const s = e.shiftKey ? 10 : 1, L = doc.active;
        ctl.change(() => { if (e.key === 'ArrowLeft') L.cx -= s; if (e.key === 'ArrowRight') L.cx += s; if (e.key === 'ArrowUp') L.cy -= s; if (e.key === 'ArrowDown') L.cy += s; }); return;
      }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') ctl.setSpace(false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /** One side dock: resizable width, tabs (drag a tab to the other dock), and an optional second panel stacked underneath. */
  const dockEl = (d: 'a' | 'b'): React.ReactNode => {
    const A = d === 'a', on = A ? st.layersDock : st.aiDock; if (!on) return null;
    const wKey = A ? 'layersW' : 'aiW', tabKey = A ? 'layersTab' : 'aiTab', splitKey = A ? 'layersSplit' : 'aiSplit', hKey = A ? 'layersSplitH' : 'aiSplitH';
    const width = st[wKey], split = st[splitKey], splitH = st[hKey], otherW = (A ? st.aiDock ? st.aiW : 0 : st.layersDock ? st.layersW : 0);
    const list = panelsIn({ hidden: [...st.hiddenPanels, ...st.floating.map(f => f.id)], dock: st.panelDock }, d), tab = list.some(p => p.id === st[tabKey]) ? st[tabKey] : (list[0]?.id ?? st[tabKey]), others = list.filter(p => p.id !== tab);
    const lower = split && others.some(p => p.id === split) ? split : null;
    const fold = st.collapsed.includes(d), fold2 = st.collapsed.includes(`${d}2` as 'a2' | 'b2');
    const chev = (k: 'a' | 'b' | 'a2' | 'b2', is: boolean, label: string) => <button data-testid={`collapse-${k}`} aria-expanded={!is} aria-label={`${is ? 'Expand' : 'Collapse'} ${label}`} title={`${is ? 'Expand' : 'Collapse'} ${label}`} onClick={() => ui.toggleCollapsed(k)} className="px-1.5 text-dim hover:text-ink shrink-0">{is ? '▸' : '▾'}</button>;
    const maxW = () => Math.max(180, window.innerWidth - 52 - otherW - 320);
    if (st.iconDock.includes(d)) return (
      <aside data-dock-icons={d} data-testid={`dock-icons-${d}`} aria-label={`${A ? 'Layers' : 'AI tools'} panels (icons)`} className="w-11 shrink-0 bg-panel border-l border-line-soft flex flex-col items-center py-1 gap-0.5 overflow-y-auto">
        <button data-testid={`icons-expand-${d}`} aria-label="Expand panels" title="Expand to full panels" onClick={() => { setFly(null); ui.toggleIconDock(d); }} className="w-9 h-7 grid place-items-center rounded text-dim hover:text-ink hover:bg-inset">‹‹</button>
        {list.map(p => { const Ic = panelIcon(p.id); return (
          <button key={p.id} data-testid={`icon-${p.id}`} aria-label={p.title} aria-expanded={fly?.id === p.id} title={p.title} onClick={e => { const r = (e.currentTarget.closest('aside') as HTMLElement).getBoundingClientRect(); setFly(fly?.id === p.id ? null : { d, id: p.id, right: window.innerWidth - r.left }); }} className={cx('w-9 h-9 grid place-items-center rounded', fly?.id === p.id ? 'bg-inset text-accent' : 'text-dim hover:text-ink hover:bg-inset')}><Ic size={17} /></button>
        ); })}
      </aside>
    );
    return <>
      <Splitter label={A ? 'Resize layers panel' : 'Resize AI panel'} value={width} onDrag={dx => ui.set({ [wKey]: Math.min(maxW(), ui.get()[wKey] - dx) } as Partial<typeof st>)} onReset={() => ui.set({ [wKey]: A ? 270 : 300 } as Partial<typeof st>)} />
      <aside style={{ width }} className={cx('shrink-0 bg-panel flex flex-col min-h-0', dropDock === d && 'ring-2 ring-inset ring-accent')} aria-label={A ? 'Layers' : 'AI tools'} data-dock={d}
        data-drop={dropDock === d ? 'true' : undefined}
        onDragOver={e => { if (e.dataTransfer.types.includes('text/x-panel')) { e.preventDefault(); if (dropDock !== d) setDropDock(d); } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropDock(null); }}
        onDrop={e => { const id = e.dataTransfer.getData('text/x-panel'); setDropDock(null); if (id) { e.preventDefault(); ui.movePanelTo(id, d); } }}>
        <div className="flex border-b border-line-soft shrink-0">
          {chev(d, fold, 'panel')}
          <button data-testid={`icons-collapse-${d}`} aria-label="Collapse to icons" title="Collapse to icons" onClick={() => { setFly(null); ui.toggleIconDock(d); }} className="px-1 text-dim hover:text-ink shrink-0">››</button>
          <div {...(st.dockStack ? {} : { role: 'tablist' })} className="flex flex-1 min-w-0 overflow-x-auto" onDoubleClick={() => ui.toggleCollapsed(d)} title="Double-click to collapse or expand">{st.dockStack ? <span className="px-2 h-8 flex items-center text-[11px] font-semibold text-dim truncate">{A ? 'Layers' : 'AI tools'} · panels</span> : list.map(p => <TabBtn key={p.id} panelId={p.id} on={tab === p.id} onClick={() => { ui.set({ [tabKey]: p.id } as Partial<typeof st>); if (fold) ui.toggleCollapsed(d); }}>{p.title}</TabBtn>)}</div>
          <button data-testid={`dock-mode-${d}`} aria-pressed={st.dockStack} className={cx('px-2 text-[11px] shrink-0', st.dockStack ? 'text-accent' : 'text-dim hover:text-ink')} title={st.dockStack ? 'Showing every panel as a collapsible section. Click for tabs.' : 'Showing panels as tabs. Click to stack them as collapsible sections.'} onClick={() => ui.set({ dockStack: !st.dockStack })}>{st.dockStack ? '☰' : '▦'}</button>
          {!st.dockStack && others.length > 0 && <button className={cx('px-2 text-[11px] shrink-0', lower ? 'text-accent' : 'text-dim hover:text-ink')} aria-pressed={Boolean(lower)} data-testid={`dock-stack-${d}`} title={lower ? 'Show one panel' : 'Show a second panel underneath'}
            onClick={() => ui.set({ [splitKey]: lower ? null : others[0].id } as Partial<typeof st>)}>{lower ? '▤' : '▭'}</button>}
        </div>
        {!fold && st.dockStack && <div className="flex-1 min-h-0 overflow-y-auto" data-testid={`dock-body-${d}`} data-mode="stack">
          {list.map(p => {
            const open = st.openPanels.includes(p.id);
            return (
              <section key={p.id} data-testid={`panel-${p.id}`} data-open={open} className="border-b border-line-soft">
                <div className="flex items-center h-7 bg-raised/40 hover:bg-raised/70 select-none" draggable={!st.panelsLocked} onDragStart={e => { e.dataTransfer.setData('text/x-panel', p.id); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={e => { if (e.dataTransfer.dropEffect === 'none') ui.floatPanelAt(p.id, e.clientX, e.clientY); }} title="Click to collapse or expand. Drag to the other side to move it, or drop it on the canvas to float it.">
                  <button data-testid={`panel-toggle-${p.id}`} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${p.title}`} onClick={() => ui.togglePanelOpen(p.id)} className="flex-1 min-w-0 h-7 flex items-center gap-1 pl-1.5 text-left text-[11px] font-semibold text-ink">
                    {open ? <ChevronDown size={13} className="text-dim shrink-0" /> : <ChevronRight size={13} className="text-dim shrink-0" />}<span className="truncate">{p.title}</span>
                  </button>
                  {!st.panelsLocked && <PanelMenu id={p.id} floating={false} dock={d} />}
                  {!st.panelsLocked && <button data-testid={`panel-float-${p.id}`} aria-label={`Float ${p.title} as a window`} title="Float as a window" onClick={() => { const r = (document.querySelector(`[data-testid="panel-${p.id}"]`) as HTMLElement | null)?.getBoundingClientRect(); ui.floatPanelAt(p.id, (r?.left ?? 400) - 320, (r?.top ?? 120) + 20); }} className="w-6 h-6 mr-1 grid place-items-center rounded text-dim hover:text-ink hover:bg-inset shrink-0"><AppWindow size={13} /></button>}
                </div>
                {open && <div className={cx('overflow-auto', p.id === 'layers' || p.id === 'tools' ? 'max-h-[60vh]' : 'max-h-[46vh]')} data-testid={`panel-body-${p.id}`}>{renderPanel(p.id)}</div>}
              </section>
            );
          })}
        </div>}
        {!fold && !st.dockStack && <div className="flex-1 min-h-0 overflow-auto" data-testid={`dock-body-${d}`}>{renderPanel(tab)}</div>}
        {lower && !fold && !st.dockStack && <>
          <Splitter vertical label="Resize panel height" value={splitH} onDrag={dy => ui.set({ [hKey]: ui.get()[hKey] - dy } as Partial<typeof st>)} onReset={() => ui.set({ [hKey]: 240 } as Partial<typeof st>)} />
          <div style={fold2 ? undefined : { height: splitH, maxHeight: '70%' }} className="shrink-0 flex flex-col min-h-0">
            <div className="flex items-center">{chev(`${d}2` as 'a2' | 'b2', fold2, 'lower panel')}<span className="text-[11px] text-dim truncate">{others.find(p => p.id === lower)?.title}</span></div>
            {!fold2 && <select value={lower} onChange={e => ui.set({ [splitKey]: e.target.value } as Partial<typeof st>)} aria-label="Lower panel" className="m-1 rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">{others.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>}
            {!fold2 && <div className="flex-1 min-h-0 overflow-auto">{renderPanel(lower)}</div>}
          </div>
        </>}
      </aside>
    </>;
  };
  useEffect(() => { const stop = ctl.startAutosave(); const t = window.setTimeout(() => { if (!ctl.dirty) registry.run('file-recover-check'); }, 1500); return () => { stop(); window.clearTimeout(t); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [dropDock, setDropDock] = useState<'a' | 'b' | null>(null);
  const [fly, setFly] = useState<{ d: 'a' | 'b'; id: string; right: number } | null>(null);
  useEffect(() => { if (!fly) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setFly(null); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [fly]);
  const renderPanel = (id: string): React.ReactNode => {
    switch (id) {
      case 'layers': return <LayersPanel ctl={ctl} registry={registry} onAddImage={() => void pickFiles()} onDropGallery={g => void addGallery(g)} onDropFiles={f => void dropFiles(f)} />;
      case 'channels': return <ChannelsPanel ctl={ctl} />;
      case 'paths': return <PathsPanel ctl={ctl} />;
      case 'info': return <InfoPanel ctl={ctl} />;
      case 'masks': return <MasksPanel ctl={ctl} />;
      case 'navigator': return <NavigatorPanel ctl={ctl} />;
      case 'histogram': return <HistogramPanel ctl={ctl} />;
      case 'tools': return <AiToolsDock ctl={ctl} registry={registry} />;
      case 'properties': return <PropertiesPanel ctl={ctl} />;
      case 'depth': return <DepthPanel ctl={ctl} />;
      case 'clonesource': return <CloneSourcePanel ctl={ctl} />;
      case 'brushsettings': return <BrushSettingsPanel ctl={ctl} />;
      case 'character': return <CharacterPanel ctl={ctl} />;
      case 'paragraph': return <ParagraphPanel ctl={ctl} />;
      case 'charstyles': return <StylesPanel ctl={ctl} kind="char" />;
      case 'parastyles': return <StylesPanel ctl={ctl} kind="para" />;
      case 'glyphs': return <GlyphsPanel ctl={ctl} />;
      case 'patterns': return <PatternsPanel ctl={ctl} />;
      case 'shapes': return <ShapesPanel ctl={ctl} />;
      case 'toolpresets': return <ToolPresetsPanel ctl={ctl} />;
      case 'gradients': return <GradientsPanel ctl={ctl} />;
      case 'notes': return <NotesPanel ctl={ctl} />;
      case 'layerstyles': return <LayerStylesPanel ctl={ctl} />;
      case 'adjustments': return <AdjustmentsPanel ctl={ctl} />;
      case 'color': return <ColorPanel ctl={ctl} />;
      case 'swatches': return <SwatchesPanel ctl={ctl} />;
      case 'brushes': return <BrushesPanel ctl={ctl} toast={toast} />;
      case 'export': return <ExportPanel ctl={ctl} toast={toast} />;
      default: return <div className="p-3 text-xs text-dim">This panel is not available yet.</div>;
    }
  };
  const z = ctl.view.zoom;
  const empty = doc.layers.length === 0;
  const curTool = TOOLS.find(t => t.id === ctl.tool);
  const iconBtn = 'w-8 h-8 rounded-lg flex items-center justify-center text-dim hover:text-ink hover:bg-raised disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-dim';
  return (
    <div className="h-full flex flex-col min-h-0 bg-base" data-testid="editor-page">
      <MenuBar registry={registry} ctl={ctl} />
      {/* options bar */}
      <div className="min-h-[44px] shrink-0 bg-panel border-b border-line-soft px-2 flex items-center gap-1" data-testid="options-bar">
        <button className={iconBtn} disabled={!doc.canUndo} onClick={() => ctl.undo()} title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 size={16} /></button>
        <button className={iconBtn} disabled={!doc.canRedo} onClick={() => ctl.redo()} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Redo2 size={16} /></button>
        <div className="w-px h-5 bg-line-soft mx-1.5" />
        <div className="flex-1 min-w-0 py-1">{st.optionsVisible && <ToolOptions ctl={ctl} bare />}</div>
        <button className={iconBtn} onClick={() => void pickFiles()} title="Add image…" aria-label="Add image"><ImagePlus size={16} /></button>
        <button className={iconBtn} onClick={() => void saveProject(false)} title={ctl.dirty ? 'Save project (unsaved changes)' : 'Save project'} aria-label="Save project"><Save size={16} className={ctl.dirty ? 'text-warn' : ''} /></button>
        <Button size="sm" variant="primary" onClick={() => void exportAs('png')}><Download size={14} className="inline mr-1" />Export</Button>
      </div>
      <div className="flex-1 min-h-0 flex">
        {st.toolsVisible && <Toolbar wide={st.toolsWide} onWide={() => ui.set({ toolsWide: !st.toolsWide })} tool={ctl.tool} lastInGroup={ctl.lastInGroup} onTool={t => ctl.setTool(t)} fg={ctl.opt.fg} bg={ctl.opt.bg} onFg={c => { ctl.opt.fg = c; ctl.emit(); }} onBg={c => { ctl.opt.bg = c; ctl.emit(); }}
          onSwap={() => { const { fg, bg } = ctl.opt; ctl.opt.fg = bg; ctl.opt.bg = fg; ctl.emit(); }} onReset={() => { ctl.opt.fg = '#000000'; ctl.opt.bg = '#ffffff'; ctl.emit(); }} />}
        {/* canvas column */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="h-8 shrink-0 bg-panel border-b border-line-soft flex items-end px-2 min-w-0">
            <div role="group" aria-label="Open documents" className="flex items-end gap-0.5 overflow-x-auto min-w-0">
            {tabsRef.tabs.map(t => (
              <div key={t.id} className={cx('group h-7 pl-3 pr-1.5 rounded-t-lg flex items-center gap-2 text-[12px] cursor-pointer border border-b-0 whitespace-nowrap', t.id === tabsRef.activeId ? 'bg-base text-ink border-line' : 'bg-inset text-dim border-transparent hover:text-ink')}>
                <button aria-current={t.id === tabsRef.activeId ? 'page' : undefined} onClick={() => { tabsRef.switchTo(t.id); ctl.emit(); }} className="h-7 flex items-center whitespace-nowrap bg-transparent">
                  <span className="max-w-[160px] truncate">{t.doc.name}{t.dirty ? ' •' : ''}</span>
                </button>
                <button aria-label={`Close ${t.doc.name}`} onClick={e => { e.stopPropagation(); closeTab(t.id); }} className="w-4 h-4 rounded flex items-center justify-center text-faint hover:text-ink hover:bg-raised"><X size={11} /></button>
              </div>
            ))}
            </div>
            <button aria-label="New document" title="New document" onClick={() => ui.openDialog('new')} className="h-7 w-7 flex items-center justify-center text-dim hover:text-ink"><Plus size={14} /></button>
          </div>
          <div ref={boxRef} className={cx('flex-1 min-h-0 relative overflow-hidden bg-base', over && 'ring-2 ring-inset ring-accent')}
            onDragOver={e => { e.preventDefault(); if (hasGalleryDrag(e.dataTransfer)) e.dataTransfer.dropEffect = 'copy'; setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); const g = readGalleryDrag(e.dataTransfer); if (g) { const empty0 = ctl.doc.layers.length === 0; void addGallery(g, empty0 ? undefined : ctl.toDoc(e)); return; } void dropFiles(Array.from(e.dataTransfer.files)); }}>
            <canvas ref={canvasRef} data-testid="editor-canvas" className="absolute inset-0 touch-none"
              onPointerDown={e => ctl.onDown(e.nativeEvent)} onPointerMove={e => { ctl.onMove(e.nativeEvent); const p = ctl.toDoc(e); setCursorTxt(`${Math.round(p.x)}, ${Math.round(p.y)}`); }}
              onDoubleClick={e => { if (!ctl.textEdit) ctl.editTextAt(ctl.toDoc(e)); }} onPointerUp={e => void ctl.onUp(e.nativeEvent)} onPointerCancel={e => void ctl.onUp(e.nativeEvent)} onContextMenu={e => e.preventDefault()} />
            <TextEditOverlay ctl={ctl} />
            <CanvasOverlays ctl={ctl} box={boxRef} rulers={st.rulers} grid={st.grid} guides={st.guides} list={guides} onGuides={setGuides} />
            {empty && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="pointer-events-auto text-center bg-panel/90 border border-line rounded-2xl px-8 py-6 max-w-sm">
                  <div className="text-sm font-semibold text-ink">Start a picture</div>
                  <div className="text-xs text-dim mt-1 mb-4 leading-relaxed">Drop a picture here, paste with Ctrl+V, or choose one of these.</div>
                  <div className="flex gap-2 justify-center flex-wrap">
                    <Button size="sm" variant="primary" onClick={() => void pickFiles()}><FolderOpen size={14} className="inline mr-1" />Open image</Button>
                    {studio && <Button size="sm" onClick={() => setGalOpen(true)}><Images size={14} className="inline mr-1" />From gallery</Button>}
                    <Button size="sm" onClick={() => ui.openDialog('new')}><FilePlus2 size={14} className="inline mr-1" />New document</Button>
                  </div>
                </div>
              </div>
            )}
            {ctl.busy && <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-black/80 border border-accent/40 text-accent text-xs rounded-full px-4 py-2 animate-pulse" role="status">{ctl.busy}</div>}
            <FloatingBar ctl={ctl} box={boxRef} />
          </div>
        </div>
        {/* docks */}
        {dockEl('a')}
        {dockEl('b')}
      </div>
      {fly && st.iconDock.includes(fly.d) && <>
        <div className="fixed inset-0 z-30" onPointerDown={() => setFly(null)} />
        <section role="group" aria-label={`${panelById(fly.id)?.title ?? ''} panel`} data-testid="icon-flyout" style={{ right: fly.right, top: 96, width: fly.d === 'a' ? st.layersW : st.aiW, maxHeight: 'calc(100vh - 140px)' }} className="fixed z-40 flex flex-col rounded-lg border border-line bg-panel shadow-2xl shadow-black/60" onKeyDown={e => { if (e.key === 'Escape') setFly(null); }}>
          <header className="h-8 shrink-0 flex items-center pl-2 pr-1 bg-raised rounded-t-lg"><span className="flex-1 text-[12px] font-semibold text-ink">{panelById(fly.id)?.title}</span><button aria-label="Close panel" onClick={() => setFly(null)} className="w-6 h-6 grid place-items-center rounded text-dim hover:text-ink hover:bg-inset"><X size={14} /></button></header>
          <div className="flex-1 min-h-0 overflow-auto">{renderPanel(fly.id)}</div>
        </section>
      </>}
      <FloatingPanels floats={st.floating} hidden={st.hiddenPanels} renderPanel={renderPanel} />
      {st.bottomDock && <BottomDock ctl={ctl} registry={registry} tab={st.bottomTab} onAddImage={() => void pickFiles()} onGallery={i => void addGallery(i)} folded={st.collapsed.includes('bottom')} />}
      <div className="h-6 shrink-0 bg-panel border-t border-line-soft px-3 flex items-center gap-4 text-[10px] text-dim" data-testid="status-bar">
        <span>{doc.w} × {doc.h}px</span><span>{doc.layers.length} layer{doc.layers.length === 1 ? '' : 's'}</span><span>{Math.round(z * 100)}%</span>
        <span>{curTool?.label}</span>{doc.sel && <span className="text-accent">selection active</span>}
        <span className="font-mono">{cursorTxt}</span>
        <span className="ml-auto">Develop by <b className="text-accent font-semibold">Moni Visual Pro</b></span>
      </div>
      <NewDocDialog open={st.dialog === 'new'} onClose={() => ui.openDialog(null)} onCreate={(w, h, bg) => { tabsRef.open(new EditorDoc(w, h, bg)); ctl.emit(); }} />
      <AskDialog spec={st.ask} onClose={() => ui.set({ ask: null })} />
      <ImageSizeDialog open={st.dialog === 'image-size'} w={doc.w} h={doc.h} onClose={() => ui.openDialog(null)} onApply={(w, h) => ctl.resizeImage(w, h)} />
      <CanvasSizeDialog open={st.dialog === 'canvas-size'} w={doc.w} h={doc.h} onClose={() => ui.openDialog(null)} onApply={(w, h, a) => ctl.resizeCanvas(w, h, a)} />
      {st.dialog === 'upscale' && <UpscaleDialog open onClose={() => ui.openDialog(null)} getDataUrl={async () => doc.flatten(true).toDataURL('image/png')} size={{ width: doc.w, height: doc.h }} />}
      {st.dialog === 'live' && <LivePaintPanel ctl={ctl} onClose={() => ui.openDialog(null)} />}
      {(st.dialog === 'pattern-preview' || st.dialog === 'pixel-preview') && <PreviewDialog ctl={ctl} kind={st.dialog === 'pattern-preview' ? 'pattern' : 'pixel'} onClose={() => ui.openDialog(null)} />}
      <PenTestDialog open={st.dialog === 'pentest'} onClose={() => ui.openDialog(null)} />
      <SearchDialog open={st.dialog === 'search'} onClose={() => ui.openDialog(null)} registry={registry} />
      <MetadataDialog open={st.dialog === 'metadata'} doc={doc} onClose={() => ui.openDialog(null)} />
      <ColorModeDialog open={st.dialog === 'color-mode'} onClose={() => ui.openDialog(null)} onGray={() => ctl.convertToGrayscale()} />
      <ManagePanelsDialog open={st.dialog === 'panels'} st={st} onClose={() => ui.openDialog(null)} />
      <DiagnosticsDialog open={st.dialog === 'diagnostics'} onClose={() => ui.openDialog(null)} goSettings={() => setPage('settings')} />
      <AboutDialog open={st.dialog === 'about'} onClose={() => ui.openDialog(null)} />
      <FilterGalleryDialog open={st.dialog === 'filter-gallery'} onClose={() => ui.openDialog(null)} ctl={ctl} />
      <LiquifyDialog open={st.dialog === 'liquify'} onClose={() => ui.openDialog(null)} ctl={ctl} />
      <BlendIfDialog open={st.dialog === 'blend-if'} onClose={() => ui.openDialog(null)} ctl={ctl} />
      <SelectMaskDialog open={st.dialog === 'select-mask'} onClose={() => ui.openDialog(null)} ctl={ctl} />
      <ColorRangeDialog open={st.dialog === 'color-range'} onClose={() => ui.openDialog(null)} ctl={ctl} />
      <GalleryPick open={galOpen} onClose={() => setGalOpen(false)} onPick={i => void addGallery(i)} />
      <ShortcutsDialog open={st.dialog === 'shortcuts'} registry={registry} defs={createDefaultDefs(ctl)} onClose={() => ui.openDialog(null)} />
    </div>
  );
};
