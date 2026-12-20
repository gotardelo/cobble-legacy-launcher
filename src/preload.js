const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const listen = (channel, cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('launcher', {
  info: () => call('info'),
  accounts: {
    list: () => call('accounts:list'),
    microsoft: () => call('accounts:microsoft'),
    offline: (name) => call('accounts:offline', name),
    select: (id) => call('accounts:select', id),
    remove: (id) => call('accounts:remove', id),
  },
  serverStatus: () => call('server:status'),
  news: () => call('news:get'),
  openExternal: (url) => call('open:external', url),
  openDiscord: () => call('open:discord'),
  saveSettings: (s) => call('settings:save', s),
  openGameDir: () => call('open:gameDir'),
  openMods: () => call('open:mods'),
  launch: () => call('game:launch'),
  launcherUpdate: () => call('launcher:update'),
  installUpdate: () => call('launcher:installUpdate'),
  onLauncherUpdate: (cb) => listen('launcher:update', cb),
  checkUpdates: () => call('launcher:checkNow'),
  onUpdateProgress: (cb) => listen('update:progress', cb),
  onStatus: (cb) => listen('game:status', cb),
  onServerStatus: (cb) => listen('server:status', cb),
  onLog: (cb) => listen('game:log', cb),
  onClosed: (cb) => listen('game:closed', cb),
});
