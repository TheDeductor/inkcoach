// src/preload.js
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('inkcoach', {
  ping: () => ipcRenderer.invoke('ping'),
  analyze: (text) => ipcRenderer.invoke('analyze', text),
  rewriteStream: (text, tone) => ipcRenderer.invoke('rewrite-stream', text, tone),
  generateStream: (prompt) => ipcRenderer.invoke('generate-stream', prompt),

  onStreamToken: (callback) => {
    const handler = (event, data) => callback(data)
    ipcRenderer.on('stream-token', handler)
    return () => ipcRenderer.removeListener('stream-token', handler)
  },

  // Storage
  createDocument: (a) => ipcRenderer.invoke('create_document', a),
  saveDocument:   (a) => ipcRenderer.invoke('save_document', a),
  loadDocument:   (a) => ipcRenderer.invoke('load_document', a),
  listDocuments:  ()  => ipcRenderer.invoke('list_documents', {}),
  deleteDocument: (a) => ipcRenderer.invoke('delete_document', a),
  getVersions:    (a) => ipcRenderer.invoke('get_versions', a),
  restoreVersion: (a) => ipcRenderer.invoke('restore_version', a),
  getSetting:     (a) => ipcRenderer.invoke('get_setting', a),
  setSetting:     (a) => ipcRenderer.invoke('set_setting', a),
// Export
  exportPDF:  (html, title) => ipcRenderer.invoke('export-pdf', html, title),
  exportDOCX: (html, title) => ipcRenderer.invoke('export-docx', html, title),
  // Window chrome
  window: {
    minimize:    () => ipcRenderer.invoke('window-minimize'),
    maximize:    () => ipcRenderer.invoke('window-maximize'),
    close:       () => ipcRenderer.invoke('window-close'),
    isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
    onStateChange: (callback) => {
      const handler = (event, data) => callback(data)
      ipcRenderer.on('window-state-changed', handler)
      return () => ipcRenderer.removeListener('window-state-changed', handler)
    },
  },
})