const { app, BrowserWindow, ipcMain, session } = require("electron");
const {
  registerSampletteIpc,
  registerSampletteProtocol,
} = require("./samplette");
const { createWindow } = require("./window");
const { registerLibraryIpc } = require("./library");
const { registerPacksIpc } = require("./packs");
const { registerSongsIpc } = require("./songs");
const { registerStemsIpc } = require("./stems");
const { registerDescriptorsIpc } = require("./descriptors");
const { installYoutubeEmbedReferer } = require("./youtube-referer");

registerLibraryIpc(ipcMain);
registerPacksIpc(ipcMain);
registerSongsIpc(ipcMain);
registerStemsIpc(ipcMain);
registerDescriptorsIpc(ipcMain);
registerSampletteIpc(ipcMain);

ipcMain.on("daw:log", (_event, args) => {
  console.log(...(Array.isArray(args) ? args : [args]));
});

app.whenReady().then(() => {
  registerSampletteProtocol();
  installYoutubeEmbedReferer();
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      if (
        permission === "midi" ||
        permission === "midiSysex" ||
        permission === "media" ||
        permission === "microphone" ||
        permission === "audioCapture"
      ) {
        callback(true);
        return;
      }
      callback(false);
    }
  );
  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission) =>
      permission === "midi" ||
      permission === "midiSysex" ||
      permission === "media" ||
      permission === "microphone" ||
      permission === "audioCapture"
  );
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
