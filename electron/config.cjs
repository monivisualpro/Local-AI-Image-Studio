'use strict';
/** Persistent app settings (one JSON file, atomic writes, validated patches). */
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  modelsPath: '',        // empty -> <userData>/models
  outputsPath: '',       // empty -> <Pictures>/Local AI Image Studio
  hfToken: '',
  downloadLimitBps: 0,   // 0 = unlimited
  memoryMode: 'auto',    // auto | low | high
  idleMinutes: 15,       // unload the model after N idle minutes (0 = never)
  engineChannel: 'tested', // tested | latest
  customServerPath: '',  // "use my own engine"
  customModels: [],
  lastModelId: '',
  threads: 0,
  acknowledgedNotice: false,
};

class Config {
  constructor(file) {
    this.file = file;
    this.data = { ...DEFAULTS };
    try { Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* first run */ }
  }

  get() { return { ...this.data }; }

  /** Safe copy for the renderer: never exposes the token itself. */
  view() {
    const { hfToken, ...rest } = this.data;
    return { ...rest, hasToken: Boolean(hfToken) };
  }

  patch(p = {}) {
    const d = this.data;
    const str = (k) => { if (typeof p[k] === 'string') d[k] = p[k].trim(); };
    ['modelsPath', 'outputsPath', 'hfToken', 'customServerPath', 'lastModelId'].forEach(str);
    if (['tested', 'latest'].includes(p.engineChannel)) d.engineChannel = p.engineChannel;
    if (['auto', 'low', 'high'].includes(p.memoryMode)) d.memoryMode = p.memoryMode;
    for (const [k, lo, hi] of [['downloadLimitBps', 0, 1e10], ['idleMinutes', 0, 24 * 60], ['threads', 0, 256]]) {
      if (typeof p[k] === 'number' && Number.isFinite(p[k])) d[k] = Math.max(lo, Math.min(hi, Math.round(p[k])));
    }
    if (typeof p.acknowledgedNotice === 'boolean') d.acknowledgedNotice = p.acknowledgedNotice;
    if (Array.isArray(p.customModels)) d.customModels = p.customModels.filter((m) => m && typeof m.id === 'string' && m.files && typeof m.files === 'object');
    this.save();
    return this.view();
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Config, DEFAULTS };
