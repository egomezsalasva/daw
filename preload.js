const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("daw", {
  library: {
    loadAll: () => ipcRenderer.invoke("library:loadAll"),
    save: (item) => ipcRenderer.invoke("library:save", item),
    saveMeta: (item) => ipcRenderer.invoke("library:saveMeta", item),
    remove: (id) => ipcRenderer.invoke("library:remove", id),
  },
  pack: {
    list: () => ipcRenderer.invoke("pack:list"),
    save: (pack) => ipcRenderer.invoke("pack:save", pack),
    load: (name) => ipcRenderer.invoke("pack:load", name),
    remove: (name) => ipcRenderer.invoke("pack:remove", name),
  },
});
