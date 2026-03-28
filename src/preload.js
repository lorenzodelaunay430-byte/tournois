const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcherApi', {
  getBootstrap: () => ipcRenderer.invoke('app:get-bootstrap'),
  getNews: () => ipcRenderer.invoke('app:get-news'),
  getServerStatus: () => ipcRenderer.invoke('app:get-server-status'),

  loginPremium: () => ipcRenderer.invoke('user:login-premium'),
  logout: () => ipcRenderer.invoke('user:logout'),

  saveSettings: (payload) => ipcRenderer.invoke('settings:save', payload),
  play: () => ipcRenderer.invoke('launcher:play'),

  openDataFolder: () => ipcRenderer.invoke('launcher:open-data-folder'),
  pickJava: () => ipcRenderer.invoke('launcher:pick-java'),
  openExternal: (url) => ipcRenderer.invoke('launcher:open-external', url),

  checkForLauncherUpdates: () => ipcRenderer.invoke('updater:check-now'),

  onProgress: (callback) => ipcRenderer.on('launcher:progress', (_event, payload) => callback(payload)),
  onLog: (callback) => ipcRenderer.on('launcher:log', (_event, payload) => callback(payload)),
  onUpdaterStatus: (callback) => ipcRenderer.on('updater:status', (_event, payload) => callback(payload)),
  onUpdaterProgress: (callback) => ipcRenderer.on('updater:progress', (_event, payload) => callback(payload))
});