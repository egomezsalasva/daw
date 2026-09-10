const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("fs");
const path = require("path");

function createWindow() {
  const win = new BrowserWindow({
    width: 1300,
    height: 800,
    backgroundColor: "#111111",
    title: "DAW",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile("index.html");
}

function libraryDir() {
  const dir = path.join(app.getPath("userData"), "takes");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function indexPath() {
  return path.join(libraryDir(), "index.json");
}

function readIndex() {
  try {
    return JSON.parse(fs.readFileSync(indexPath(), "utf8"));
  } catch {
    return { nextId: 1, items: [] };
  }
}

function writeIndex(index) {
  fs.writeFileSync(indexPath(), JSON.stringify(index));
}

function takeId(value) {
  const id = String(value);
  return /^\d+$/.test(id) ? id : null;
}

ipcMain.handle("library:loadAll", async () => {
  const index = readIndex();
  const items = [];
  for (const entry of index.items) {
    try {
      const wav = fs.readFileSync(path.join(libraryDir(), entry.file));
      items.push({
        id: entry.id,
        name: entry.name,
        duration: entry.duration,
        map: entry.map || {},
        wav: new Uint8Array(wav),
      });
    } catch {
      // Skip a take whose file is missing.
    }
  }
  return { nextId: index.nextId, items };
});

ipcMain.handle("library:save", async (_event, item) => {
  const id = takeId(item?.id);
  if (!id || !item?.wav) {
    return;
  }
  const file = `${id}.wav`;
  fs.writeFileSync(path.join(libraryDir(), file), Buffer.from(item.wav));
  const index = readIndex();
  const previous = index.items.find((entry) => entry.id === id);
  index.items = index.items.filter((entry) => entry.id !== id);
  index.items.unshift({
    id,
    name: String(item.name || `Take ${id}`),
    duration: Number(item.duration) || 0,
    file,
    map:
      item.map && typeof item.map === "object" ? item.map : previous?.map || {},
  });
  index.nextId = Math.max(Number(index.nextId) || 1, Number(id) + 1);
  writeIndex(index);
});

ipcMain.handle("library:saveMeta", async (_event, item) => {
  const id = takeId(item?.id);
  if (!id) {
    return;
  }
  const index = readIndex();
  const entry = index.items.find((row) => row.id === id);
  if (!entry) {
    return;
  }
  entry.map = item.map && typeof item.map === "object" ? item.map : {};
  writeIndex(index);
});

function packsDir() {
  const dir = path.join(app.getPath("userData"), "packs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function packName(value) {
  const name = String(value || "")
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .slice(0, 60);
  return name || null;
}

ipcMain.handle("pack:list", async () => {
  try {
    return fs
      .readdirSync(packsDir())
      .filter((file) => file.endsWith(".json"))
      .map((file) => file.replace(/\.json$/, ""))
      .sort();
  } catch {
    return [];
  }
});

ipcMain.handle("pack:save", async (_event, pack) => {
  const name = packName(pack?.name);
  if (!name) {
    return false;
  }
  fs.writeFileSync(
    path.join(packsDir(), `${name}.json`),
    JSON.stringify({
      name,
      keys: pack.keys && typeof pack.keys === "object" ? pack.keys : {},
      maps: pack.maps && typeof pack.maps === "object" ? pack.maps : {},
    })
  );
  return true;
});

ipcMain.handle("pack:load", async (_event, value) => {
  const name = packName(value);
  if (!name) {
    return null;
  }
  try {
    return JSON.parse(
      fs.readFileSync(path.join(packsDir(), `${name}.json`), "utf8")
    );
  } catch {
    return null;
  }
});

ipcMain.handle("pack:remove", async (_event, value) => {
  const name = packName(value);
  if (!name) {
    return false;
  }
  try {
    fs.unlinkSync(path.join(packsDir(), `${name}.json`));
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle("library:remove", async (_event, value) => {
  const id = takeId(value);
  if (!id) {
    return;
  }
  const index = readIndex();
  const entry = index.items.find((item) => item.id === id);
  if (entry) {
    try {
      fs.unlinkSync(path.join(libraryDir(), entry.file));
    } catch {
      // Already gone.
    }
  }
  index.items = index.items.filter((item) => item.id !== id);
  writeIndex(index);
});

app.whenReady().then(createWindow);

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
