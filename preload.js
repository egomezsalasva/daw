const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("daw", {
  library: {
    loadAll: () => ipcRenderer.invoke("library:loadAll"),
    save: (item) => ipcRenderer.invoke("library:save", item),
    remove: (id) => ipcRenderer.invoke("library:remove", id),
  },
});
