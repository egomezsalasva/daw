const { app, BrowserWindow, ipcMain, session } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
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
    const index = JSON.parse(fs.readFileSync(indexPath(), "utf8"));
    if (!Array.isArray(index.folders)) {
      index.folders = [];
    }
    if (!Number.isFinite(index.nextFolderId)) {
      index.nextFolderId = 1;
    }
    return index;
  } catch {
    return { nextId: 1, nextFolderId: 1, folders: [], items: [] };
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
        folderId: entry.folderId || null,
        map: entry.map || {},
        wav: new Uint8Array(wav),
      });
    } catch {
      // Skip a take whose file is missing.
    }
  }
  return {
    nextId: index.nextId,
    nextFolderId: index.nextFolderId,
    folders: index.folders || [],
    items,
  };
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
    folderId:
      item.folderId != null
        ? String(item.folderId)
        : previous?.folderId || null,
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
  if (item.map && typeof item.map === "object") {
    entry.map = item.map;
  }
  if ("folderId" in item) {
    entry.folderId = item.folderId != null ? String(item.folderId) : null;
  }
  writeIndex(index);
});

ipcMain.handle("library:saveFolders", async (_event, payload) => {
  const index = readIndex();
  index.folders = Array.isArray(payload?.folders)
    ? payload.folders
        .map((folder) => ({
          id: String(folder.id),
          name: String(folder.name || "Folder").slice(0, 40),
          parentId:
            folder.parentId != null && /^\d+$/.test(String(folder.parentId))
              ? String(folder.parentId)
              : null,
        }))
        .filter((folder) => /^\d+$/.test(folder.id))
    : [];
  index.nextFolderId = Math.max(
    1,
    Number(payload?.nextFolderId) || index.nextFolderId || 1
  );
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

function stemsTempDir() {
  const dir = path.join(os.tmpdir(), "daw-stems");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup.
  }
}

function resolveNodeBinary() {
  if (
    process.env.npm_node_execpath &&
    fs.existsSync(process.env.npm_node_execpath)
  ) {
    return process.env.npm_node_execpath;
  }
  const candidates = [
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "node";
}

ipcMain.handle("stems:split", async (event, payload) => {
  if (!payload?.wav) {
    throw new Error("Missing audio data");
  }
  const jobId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const jobDir = path.join(stemsTempDir(), jobId);
  const inputPath = path.join(jobDir, "input.wav");
  const outputDir = path.join(jobDir, "out");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(inputPath, Buffer.from(payload.wav));

  const workerPath = path.join(__dirname, "js", "stems-worker.mjs");
  const send = (message) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send("stems:progress", message);
    }
  };

  return new Promise((resolve, reject) => {
    const child = spawn(
      resolveNodeBinary(),
      [workerPath, inputPath, outputDir],
      {
        cwd: __dirname,
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let buffer = "";
    let settled = false;
    let result = null;

    const finish = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      removeDir(jobDir);
      if (error) {
        reject(error);
        return;
      }
      resolve(result);
    };

    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) {
          continue;
        }
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message.type === "done") {
          const stems = {};
          for (const [name, file] of Object.entries(message.stems || {})) {
            try {
              stems[name] = new Uint8Array(fs.readFileSync(file));
            } catch {
              // Skip a stem that failed to write.
            }
          }
          result = { stems };
          continue;
        }
        if (message.type === "error") {
          finish(new Error(message.message || "Stem split failed"));
          child.kill();
          return;
        }
        send(message);
      }
    });

    child.stderr.on("data", () => {
      // onnxruntime prints noisy telemetry; progress comes via stdout JSON.
    });

    child.on("error", (error) => {
      if (error.code === "ENOENT") {
        finish(
          new Error(
            "Stem split needs Node.js on your PATH (onnxruntime cannot run inside Electron)."
          )
        );
        return;
      }
      finish(error);
    });

    child.on("close", (code) => {
      if (code === 0 && result) {
        finish(null);
        return;
      }
      finish(
        new Error(
          code ? `Stem split exited with code ${code}` : "Stem split failed"
        )
      );
    });
  });
});

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      if (permission === "midi" || permission === "midiSysex") {
        callback(true);
        return;
      }
      callback(false);
    }
  );
  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission) =>
      permission === "midi" || permission === "midiSysex"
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
