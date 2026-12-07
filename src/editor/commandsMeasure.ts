/** Phase 3 menu commands: Image > Analysis (measurement scale, record, ruler/count tools, scale marker) and the Measurement Log. Maths in measure.ts. */
import type { EditorController } from './controller';
import type { CommandDef } from './commandRegistry';
import { ui } from './uiState';
import { exportTextFile } from './exportImage';
import { barPixels, cleanColumns, cleanUnit, countRow, fmt, LOG_COLUMNS, logCsv, rulerRow, unitName } from './measure';

const COLS_KEY = 'logColumns';
function getColumns() { try { return cleanColumns(JSON.parse(localStorage.getItem(COLS_KEY) || 'null')); } catch { return cleanColumns(null); } }

export function measureDefs(ctl: EditorController): CommandDef[] {
  const doc = () => ctl.doc;
  return [
    { id: 'image-analysis-ruler-tool', title: 'Ruler Tool', category: 'Image', run: () => { ctl.setTool('ruler'); } },
    { id: 'image-analysis-count-tool', title: 'Count Tool', category: 'Image', run: () => { ctl.setTool('count'); } },
    { id: 'image-analysis-set-scale', title: 'Set Measurement Scale…', category: 'Image', run: () => {
      const m = ctl.measureInfo(), s = doc().measureScale;
      ui.askValues({ title: 'Measurement scale', note: `Tells the Ruler how long a distance is in real units. Now: ${s ? `${fmt(s.pixels)} px = ${fmt(s.value)} ${s.unit}` : 'pixels only'}. Drag the Ruler across a known length first to fill in the pixels. Set Logical length to 0 to go back to pixels.`, fields: [{ id: 'px', label: 'Pixel length', value: m ? Number(m.len.toFixed(2)) : s?.pixels ?? 100, min: 1, max: 100000, step: 0.01 }, { id: 'val', label: 'Logical length', value: s?.value ?? 1, min: 0, max: 1000000, step: 0.001 }, { id: 'unit', label: 'Logical units', value: s?.unit ?? 'mm' }], onOk: v => {
        const px = Number(v.px), val = Number(v.val);
        if (val === 0) { doc().measureScale = null; ctl.markDirty(); ctl.emit(); ctl.message('Measurements are in pixels again.', 'ok'); return; }
        if (!(px > 0) || !(val > 0)) { ctl.message('Both lengths must be larger than zero.', 'info'); return; }
        doc().measureScale = { pixels: px, value: val, unit: cleanUnit(v.unit) }; ctl.markDirty(); ctl.emit(); ctl.message(`Scale set: ${fmt(px)} px = ${fmt(val)} ${cleanUnit(v.unit)}.`, 'ok');
      } });
    } },
    { id: 'image-analysis-record', title: 'Record Measurements', category: 'Image', enabled: () => Boolean(ctl.measureInfo()) || ctl.counts.length > 0, run: () => {
      const rows = doc().measureLog, m = ctl.measureInfo(); let n = (rows.at(-1)?.n ?? 0), added = 0;
      if (m && m.len > 0) { rows.push(rulerRow(++n, m, doc().measureScale)); added++; }
      if (ctl.counts.length) { rows.push(countRow(++n, ctl.counts.length)); added++; }
      if (!added) { ctl.message('Nothing to record. Drag the Ruler or place Count marks first.', 'info'); return; }
      ctl.markDirty(); ctl.emit(); ctl.message(`Recorded ${added} measurement${added === 1 ? '' : 's'}. See Window > Measurement Log.`, 'ok');
    } },
    { id: 'image-analysis-select-data-points', title: 'Select Data Points…', category: 'Image', run: () => {
      const cur = new Set<string>(getColumns());
      ui.askValues({ title: 'Select Data Points', note: 'Choose which columns the measurement log saves to CSV. Number and Kind are the usual minimum; at least one column is always kept.', fields: LOG_COLUMNS.map(c => ({ id: c, label: c, value: cur.has(c) ? 'yes' : 'no', options: [['yes', 'Include'], ['no', 'Leave out']] as [string, string][] })), onOk: v => {
        const picked = cleanColumns(LOG_COLUMNS.filter(c => v[c] === 'yes'));
        try { localStorage.setItem(COLS_KEY, JSON.stringify(picked)); } catch { /* storage blocked: applies until reload */ }
        ctl.message(`The log will save ${picked.length} column${picked.length === 1 ? '' : 's'}: ${picked.join(', ')}.`, 'ok');
      } });
    } },
    { id: 'window-measurement-log', title: 'Measurement Log…', category: 'Window', run: () => {
      const rows = doc().measureLog, last = rows.slice(-6).map(r => (r.kind === 'ruler' ? `#${r.n} ruler ${fmt(r.length ?? 0)} ${r.unit}, ${fmt(r.angle ?? 0)}°` : `#${r.n} count ${r.count}`)).join('  |  ');
      ui.askValues({ title: 'Measurement log', note: rows.length ? `${rows.length} recorded. Latest: ${last}` : 'Nothing recorded yet. Use the Ruler or Count tool, then Image > Analysis > Record Measurements.', fields: [{ id: 'act', label: 'Action', value: rows.length ? 'csv' : 'none', options: [['none', 'Close'], ['csv', 'Save as CSV file'], ['clear', 'Clear the log']] }], onOk: async v => {
        if (v.act === 'clear') { doc().measureLog = []; ctl.markDirty(); ctl.emit(); ctl.message('Measurement log cleared.', 'ok'); }
        else if (v.act === 'csv' && rows.length) { const r = await exportTextFile(logCsv(rows, getColumns()), `${doc().name || 'image'}-measurements`, 'csv', 'text/csv'); ctl.message(r.ok ? (r.path ? 'Saved the measurement log.' : 'Export cancelled.') : (r.error ?? 'Could not save the log.'), r.ok ? 'ok' : 'error'); }
      } });
    } },
    { id: 'image-analysis-scale-marker', title: 'Place Scale Marker…', category: 'Image', run: () => {
      const s = doc().measureScale; if (!s) { ctl.message('Set the measurement scale first (Image > Analysis > Set Measurement Scale).', 'info'); return; }
      ui.askValues({ title: 'Place Scale Marker', note: `Adds a labelled bar as a new layer. The scale is ${fmt(s.pixels)} px = ${fmt(s.value)} ${s.unit}.`, fields: [{ id: 'len', label: `Bar length (${unitName(s)})`, value: s.value, min: 0.001, max: 1000000, step: 0.001 }, { id: 'pos', label: 'Position', value: 'bl', options: [['bl', 'Bottom left'], ['br', 'Bottom right'], ['tl', 'Top left'], ['tr', 'Top right']] }, { id: 'col', label: 'Colour', value: '#FFFFFF' }, { id: 'lab', label: 'Show label', value: 'yes', options: [['yes', 'Yes'], ['no', 'No']] }], onOk: v => {
        const b = barPixels(Number(v.len), s, doc().w); if ('error' in b) { ctl.message(b.error, 'info'); return; }
        const col = /^#[0-9a-f]{6}$/i.test(String(v.col)) ? String(v.col) : '#FFFFFF', label = `${fmt(Number(v.len))} ${s.unit}`, pad = 10, th = v.lab === 'yes' ? 34 : 18, c = document.createElement('canvas');
        c.width = b.px + pad * 2; c.height = th + pad; const x = c.getContext('2d')!;
        x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 3; x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 3;
        const y = c.height - pad - 4; x.beginPath(); x.moveTo(pad, y); x.lineTo(pad + b.px, y); x.moveTo(pad, y - 7); x.lineTo(pad, y + 7); x.moveTo(pad + b.px, y - 7); x.lineTo(pad + b.px, y + 7); x.stroke();
        if (v.lab === 'yes') { x.font = 'bold 14px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'bottom'; x.fillText(label, pad + b.px / 2, y - 8); }
        const m = 16, cx = String(v.pos).endsWith('l') ? m + c.width / 2 : doc().w - m - c.width / 2, cy = String(v.pos).startsWith('t') ? m + c.height / 2 : doc().h - m - c.height / 2;
        ctl.change(() => { const L = doc().addImage(c, 'Scale marker', 'image', false); L.cx = cx; L.cy = cy; }, 'Place scale marker');
      } });
    } },
  ];
}
