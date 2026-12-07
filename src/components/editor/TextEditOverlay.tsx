import { allFonts } from '../../design/fonts';
/**
 * Typing on the canvas, like the standard Type tool: a real text box sits over the text layer while you type
 * (the layer itself is hidden meanwhile). Ctrl+Enter commits, Esc cancels, clicking outside commits.
 * Ctrl+B/I/U style the selection (or the whole layer when nothing is selected); Ctrl+Shift+> / < change the size;
 * Alt+arrows change tracking and leading; Ctrl+Shift+L/C/R/J align; Ctrl+Shift+K toggles ALL CAPS.
 */
import React from 'react';
import type { EditorController } from '../../editor/controller';
import { resolveFont } from '../../design/fonts';
import { applyStyle, fromChars, toChars, editChars, type RChar } from '../../design/richText';
import type { RunStyle } from '../../design/textLayout';

export function paintRuns(el: HTMLElement, chars: RChar[], accent: string) {
  el.textContent = '';
  let i = 0;
  while (i < chars.length) {
    const st = chars[i].st, ac = chars[i].accent; let j = i + 1, txt = chars[i].c;
    while (j < chars.length && chars[j].accent === ac && JSON.stringify(chars[j].st) === JSON.stringify(st)) { txt += chars[j].c; j++; }
    const sp = document.createElement('span'); sp.textContent = txt;
    if (st.bold) sp.style.fontWeight = '700'; if (st.italic) sp.style.fontStyle = 'italic';
    sp.style.textDecoration = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
    if (st.color) sp.style.color = st.color; else if (ac) sp.style.color = accent;
    const k = st.sup || st.sub ? 0.58 : 1, sz = (st.size ?? 1) * k;
    if (sz !== 1) sp.style.fontSize = `${sz}em`;
    const up = (st.sup ? 0.33 : st.sub ? -0.12 : 0) + (st.shift ?? 0);   // baseline shift in font heights, up is positive (same numbers as the renderer)
    if (up) { sp.style.position = 'relative'; sp.style.top = `${-up / sz}em`; }
    if (st.track) sp.style.letterSpacing = `${st.track / 1000}em`;
    if (st.font) { const fd = allFonts().find(f => f.id === st.font); if (fd) sp.style.fontFamily = `"${fd.family}", sans-serif`; }
    if ((st.hs && st.hs !== 100) || (st.vs && st.vs !== 100)) { sp.style.display = 'inline-block'; sp.style.transform = `scale(${(st.hs ?? 100) / 100}, ${(st.vs ?? 100) / 100})`; sp.style.transformOrigin = '0 100%'; }
    el.appendChild(sp); i = j;
  }
}
export function selOffsets(el: HTMLElement): [number, number] {
  const s = window.getSelection(); if (!s || !s.rangeCount || !el.contains(s.anchorNode)) return [0, 0];
  const r = s.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(el);
  pre.setEnd(r.startContainer, r.startOffset); const a = pre.toString().length; return [a, a + r.toString().length];
}
export function setOffsets(el: HTMLElement, a: number, b: number) {
  const find = (off: number): [Node, number] => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = w.nextNode(), left = off, last: Node | null = null;
    while (n) { const len = n.textContent!.length; last = n; if (left <= len) return [n, left]; left -= len; n = w.nextNode(); }
    return last ? [last, last.textContent!.length] : [el, 0];
  };
  const [n1, o1] = find(a), [n2, o2] = find(b), r = document.createRange(); r.setStart(n1, o1); r.setEnd(n2, o2);
  const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r);
}

export const TextEditOverlay: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const te = ctl.textEdit, L = te ? ctl.doc.byId(te.id) : null, T = L?.text ?? null;
  const box = React.useRef<HTMLDivElement>(null);
  const chars = React.useRef<RChar[]>([]);
  const started = React.useRef(0);
  const id = te?.id;
  // fill the editor once per editing session and register how to read it back
  React.useLayoutEffect(() => {
    const el = box.current, cur = id ? ctl.doc.byId(id)?.text : null; if (!el || !cur) return;
    chars.current = toChars(cur.text); paintRuns(el, chars.current, cur.fx.accent);
    el.focus(); setOffsets(el, chars.current.length, chars.current.length);
    started.current = Date.now();
    // a click that starts editing also moves focus to the canvas right after this render; take it back
    const t = window.setTimeout(() => { if (ctl.textEdit?.id === id && document.activeElement !== el) { el.focus(); setOffsets(el, chars.current.length, chars.current.length); } }, 60);
    ctl.textEditRead = () => fromChars(chars.current);
    return () => { window.clearTimeout(t); if (ctl.textEditRead) ctl.textEditRead = null; };
  }, [id, ctl]);
  if (!te || !L || !T) return null;
  const doc = ctl.doc, v = ctl.view, W = doc.w, H = doc.h;
  const f = resolveFont(T), px = (T.size / 100) * H * v.zoom;
  const vert = Boolean(T.vertical), colPx = Math.max(4, (T.size / 100) * H * 1.25) * v.zoom;
  // vertical text: the first column's right edge sits at x + one column width; later columns grow to the left
  const left = vert ? (T.x * W + (L.cx - W / 2)) * v.zoom + v.ox + colPx : (T.x * W + (L.cx - W / 2)) * v.zoom + v.ox, top = (T.y * H + (L.cy - H / 2)) * v.zoom + v.oy, width = Math.max(30, T.w * W * v.zoom);
  const restyle = (p: Partial<RunStyle>) => {
    const el = box.current; if (!el) return false; const [a, b] = selOffsets(el); if (a === b) return false;
    chars.current = applyStyle(chars.current, a, b, p); paintRuns(el, chars.current, T.fx.accent); setOffsets(el, a, b); return true;
  };
  const key = (e: React.KeyboardEvent) => {
    const m = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    e.stopPropagation();
    if (m && (e.key === 'Enter')) { e.preventDefault(); ctl.endTextEdit(true); return; }
    if (e.key === 'Escape') { e.preventDefault(); ctl.endTextEdit(false); return; }
    if (m && !e.shiftKey && (k === 'b' || k === 'i' || k === 'u')) {
      e.preventDefault();
      const st: Partial<RunStyle> = k === 'b' ? { bold: true } : k === 'i' ? { italic: true } : { underline: true };
      if (!restyle(st)) ctl.patchText(t => (k === 'b' ? { bold: !t.bold } : k === 'i' ? { italic: !t.italic } : { underline: !t.underline }), 'Text style');
      return;
    }
    if (m && e.shiftKey && (e.key === '+' || e.key === '=')) { e.preventDefault(); const st: Partial<RunStyle> = e.altKey ? { sub: true } : { sup: true }; restyle(st); return; }   // Ctrl+Shift+= superscript, Ctrl+Alt+Shift+= subscript
    if (m && e.shiftKey && (e.key === '>' || e.key === '.' || e.key === '<' || e.key === ',')) {
      e.preventDefault(); const up = e.key === '>' || e.key === '.';
      const el = box.current, [a, b] = el ? selOffsets(el) : [0, 0];
      if (a !== b) { const cur = chars.current[a]?.st.size ?? 1; restyle({ size: Math.round(Math.max(0.2, cur * (up ? 1.1 : 1 / 1.1)) * 100) / 100 }); }
      else ctl.patchText(t => ({ size: Math.max(0.5, Math.min(60, t.size * (up ? 1.1 : 1 / 1.1))) }), 'Text size');
      return;
    }
    if (m && e.shiftKey && (k === 'l' || k === 'c' || k === 'r' || k === 'j')) { e.preventDefault(); ctl.patchText({ align: (k === 'l' ? 'left' : k === 'c' ? 'center' : k === 'r' ? 'right' : 'justify') as never }, 'Text alignment'); return; }
    if (m && e.shiftKey && k === 'k') { e.preventDefault(); ctl.patchText(t => ({ uppercase: !t.uppercase }), 'All caps'); return; }
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); const d = e.key === 'ArrowRight' ? 2 : -2; ctl.patchText(t => ({ letterSpacing: Math.max(-50, Math.min(300, t.letterSpacing + d)) }), 'Tracking'); return; }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const d = e.key === 'ArrowDown' ? 0.1 : -0.1; ctl.patchText(t => ({ lineHeight: Math.max(0.5, Math.min(4, (t.lineHeight ?? f.lineHeight) + d)) }), 'Leading'); return; }
  };
  const align = T.align === 'justify' ? 'justify' : T.align;
  return (
    <div data-testid="text-edit-box" className="absolute z-30 rounded-sm outline outline-1 outline-dashed outline-accent/70" style={vert ? { left, top, transform: 'translateX(-100%)', width: 'max-content', minWidth: colPx } : { left, top, width }}>
      <div ref={box} data-testid="text-edit" role="textbox" aria-multiline="true" aria-label="Type here" contentEditable={'plaintext-only' as unknown as boolean} suppressContentEditableWarning spellCheck={false}
        onKeyDown={key} onKeyUp={e => e.stopPropagation()}
        onInput={e => { chars.current = editChars(chars.current, e.currentTarget.textContent ?? ''); }}
        onPaste={e => { e.preventDefault(); const t = e.clipboardData.getData('text/plain'); document.execCommand('insertText', false, t); }}
        onBlur={() => { if (ctl.textEdit?.id !== id) return; if (Date.now() - started.current < 120) return; ctl.endTextEdit(true); }}
        style={{
          ...(vert ? { writingMode: 'vertical-rl' as const, textOrientation: 'upright' as const, whiteSpace: 'pre' as const, textAlign: 'start' as const } : {}),
          fontFamily: f.stack, fontSize: px, fontWeight: T.bold ? 700 : f.weight, fontStyle: T.italic ? 'italic' : 'normal', lineHeight: vert ? 1.25 : (T.lineHeight ?? f.lineHeight),
          letterSpacing: vert ? `${((T.lineHeight ?? f.lineHeight) - 1 + T.letterSpacing / 100)}em` : `${T.letterSpacing / 100}em`, textAlign: vert ? 'start' : (align as never), color: T.fx.color, textTransform: T.uppercase ? 'uppercase' : 'none', opacity: T.opacity,
          textDecoration: [T.underline && 'underline', T.strike && 'line-through'].filter(Boolean).join(' ') || 'none', whiteSpace: vert ? 'pre' : 'pre-wrap', overflowWrap: vert ? 'normal' : 'anywhere', minHeight: px * 1.2,
          direction: T.dir === 'rtl' ? 'rtl' : T.dir === 'ltr' ? 'ltr' : undefined, outline: 'none', caretColor: T.fx.color, textShadow: '0 0 1px rgba(0,0,0,.35)',
        }} />
      <div className="absolute -top-5 left-0 text-[10px] leading-none px-1 py-0.5 rounded bg-panel/90 text-dim whitespace-nowrap pointer-events-none">Ctrl+Enter = apply · Esc = cancel</div>
    </div>
  );
};
