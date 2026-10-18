const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("daw", {
  log: (...args) => ipcRenderer.send("daw:log", args),
  sampleRecordings: {
    loadAll: () => ipcRenderer.invoke("library:loadAll"),
    save: (item) => ipcRenderer.invoke("library:save", item),
    saveMeta: (item) => ipcRenderer.invoke("library:saveMeta", item),
    saveFolders: (payload) =>
      ipcRenderer.invoke("library:saveFolders", payload),
    remove: (id) => ipcRenderer.invoke("library:remove", id),
  },
  slicePack: {
    list: () => ipcRenderer.invoke("pack:list"),
    save: (pack) => ipcRenderer.invoke("pack:save", pack),
    load: (name) => ipcRenderer.invoke("pack:load", name),
    remove: (name) => ipcRenderer.invoke("pack:remove", name),
  },
  song: {
    list: () => ipcRenderer.invoke("song:list"),
    save: (song) => ipcRenderer.invoke("song:save", song),
    load: (name) => ipcRenderer.invoke("song:load", name),
    remove: (name) => ipcRenderer.invoke("song:remove", name),
    getLast: () => ipcRenderer.invoke("song:getLast"),
    clearLast: () => ipcRenderer.invoke("song:clearLast"),
  },
  stems: {
    split: (payload) => ipcRenderer.invoke("stems:split", payload),
    onProgress: (callback) => {
      const handler = (_event, message) => callback(message);
      ipcRenderer.on("stems:progress", handler);
      return () => ipcRenderer.removeListener("stems:progress", handler);
    },
  },
  samplette: {
    lovs: () => ipcRenderer.invoke("samplette:lovs"),
    random: (payload) => ipcRenderer.invoke("samplette:random", payload),
    audioUrl: (videoId) => ipcRenderer.invoke("samplette:audioUrl", videoId),
  },
  descriptors: {
    list: () => ipcRenderer.invoke("descriptors:list"),
    set: (list) => ipcRenderer.invoke("descriptors:set", list),
    add: (value) => ipcRenderer.invoke("descriptors:add", value),
    remove: (value) => ipcRenderer.invoke("descriptors:remove", value),
  },
});
