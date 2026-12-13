const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sacko', {
  setupStatus:()=>ipcRenderer.invoke('setup-status'), setupAdmin:p=>ipcRenderer.invoke('setup-admin',p), login:p=>ipcRenderer.invoke('login-admin',p), logout:()=>ipcRenderer.invoke('logout-admin'),
  getStore:()=>ipcRenderer.invoke('get-store'), adminGet:()=>ipcRenderer.invoke('admin-get'), saveProduct:p=>ipcRenderer.invoke('save-product',p), deleteProduct:id=>ipcRenderer.invoke('delete-product',id), saveSettings:s=>ipcRenderer.invoke('save-settings',s), recordOrder:o=>ipcRenderer.invoke('record-order',o), backup:()=>ipcRenderer.invoke('backup-db')
});
