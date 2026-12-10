const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tzsDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  appVersion: '1.0.0',
  getPrinters: () => ipcRenderer.invoke('tzs:get-printers'),
  printRaw: (params) => ipcRenderer.invoke('tzs:print-raw', params),
  printSilentHtml: (params) => ipcRenderer.invoke('tzs:print-silent-html', params),
  printEscPosHtml: (params) => ipcRenderer.invoke('tzs:print-escpos-html', params),
  saveAutoBackup: (params) => ipcRenderer.invoke('tzs:save-auto-backup', params),
  openBackupsFolder: () => ipcRenderer.invoke('tzs:open-backups-folder'),
});
