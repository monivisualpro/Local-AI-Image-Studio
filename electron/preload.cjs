'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const listen = (channel) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('studio', {
  isDesktop: true,
  app: {
    info: call('app:info'),
    openExternal: call('app:open-external'),
    reveal: call('app:reveal'),
    selectFolder: call('app:select-folder'),
    selectImages: call('app:select-images'),
    selectModelFile: call('app:select-model-file'),
  },
  hardware: { get: call('hw:get') },
  diagnostics: { get: call('diag:get'), logs: call('diag:logs') },
  network: { check: call('network:check') },
  settings: { get: call('settings:get'), patch: call('settings:patch') },
  engine: {
    status: call('engine:status'),
    install: call('engine:install'),
    pause: call('engine:pause'),
    remove: call('engine:remove'),
    checkUpdate: call('engine:check-update'),
    devices: call('engine:devices'),
    onProgress: listen('engine:progress'),
  },
  server: { status: call('server:status'), diagnostics: call('server:diagnostics'), unload: call('server:unload'), onEvent: listen('server:event') },
  models: {
    list: call('catalog:list'),
    inspect: call('catalog:inspect'),
    download: call('models:download'),
    pause: call('models:pause'),
    remove: call('models:delete'),
    addCustom: call('models:custom-add'),
    removeCustom: call('models:custom-remove'),
    disk: call('models:disk'),
    onProgress: listen('models:progress'),
  },
  generate: { start: call('gen:start'), cancel: call('gen:cancel'), onEvent: listen('gen:event') },
  gallery: {
    list: call('gallery:list'),
    favorite: call('gallery:favorite'),
    remove: call('gallery:delete'),
    reveal: call('gallery:reveal'),
    export: call('gallery:export'),
    count: call('gallery:count'),
  },
  upscale: {
    list: call('upscale:list'), download: call('upscale:download'), pause: call('upscale:pause'), remove: call('upscale:remove'),
    run: call('upscale:run'), cancel: call('upscale:cancel'), onProgress: listen('upscale:progress'), onEvent: listen('upscale:event'),
  },
  vision: { list: call('vision:list'), download: call('vision:download'), pause: call('vision:pause'), remove: call('vision:remove'), importFile: call('vision:import'), onProgress: listen('vision:progress') },
  editor: { save: call('editor:save'), openImage: call('editor:open-image'), projectSave: call('editor:project-save'), projectOpen: call('editor:project-open'), exportFile: call('editor:export-file'), recentList: call('editor:recent-list'), runCommand: listen('editor:run-command') },
  design: { save: call('design:save'), export: call('design:export') },
  batch: { import: call('batch:import'), exportItem: call('batch:export-item') },
  ocr: { run: call('ocr:run') },
  fonts: { list: call('fonts:list'), add: call('fonts:add'), remove: call('fonts:remove'), clear: call('fonts:clear') },
});
