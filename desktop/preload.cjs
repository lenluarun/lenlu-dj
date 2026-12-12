const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame) contextBridge.exposeInMainWorld("studioDesktop", {
  open: () => ipcRenderer.invoke("read-workspace"),
  save: (doc, handle) => ipcRenderer.invoke("save-workspace", doc, handle),
  readRecovery: () => ipcRenderer.invoke("recovery-read"),
  writeRecovery: doc => ipcRenderer.invoke("recovery-write", doc),
  layout: () => ipcRenderer.invoke("window-layout"),
  applyLayout: layout => ipcRenderer.invoke("apply-layout", layout),
  remote: () => ipcRenderer.invoke("open-remote"),
  shareRemote: (action, index) => ipcRenderer.invoke("remote-share", action, index),
  onClose: callback => ipcRenderer.on("close-request", () => callback()),
  close: () => ipcRenderer.invoke("close-approved")
});
