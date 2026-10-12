const { app, BrowserWindow, ipcMain, session } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  registerSampletteIpc,
  registerSampletteProtocol,
} = require("./samplette");

const projectRoot = path.join(__dirname, "..");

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

  win.maximize();
  win.loadFile(path.join(projectRoot, "index.html"));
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
    if (!Array.isArray(index.items)) {
      index.items = [];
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

/** Safe single path segment matching library folder/take names. */
function sanitizeSegment(name) {
  const cleaned = String(name || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 80);
  return cleaned || "untitled";
}

function toPosixRel(rel) {
  return String(rel || "")
    .split(path.sep)
    .join("/")
    .replace(/^\/+/, "");
}

function absFromRel(rel) {
  const parts = String(rel || "")
    .split(/[/\\]/)
    .filter(Boolean);
  return path.join(libraryDir(), ...parts);
}

function folderNameChain(index, folderId) {
  const byId = new Map(
    (index.folders || []).map((folder) => [String(folder.id), folder])
  );
  const chain = [];
  const seen = new Set();
  let current = folderId ? byId.get(String(folderId)) : null;
  while (current && !seen.has(String(current.id))) {
    seen.add(String(current.id));
    chain.unshift(sanitizeSegment(current.name));
    current = current.parentId ? byId.get(String(current.parentId)) : null;
  }
  return chain;
}

function uniqueTakeRel(index, entry, claimed) {
  const dirs = folderNameChain(index, entry.folderId);
  const base = sanitizeSegment(entry.name || `Take ${entry.id}`);
  let fileName = `${base}.wav`;
  let rel = toPosixRel(path.join(...dirs, fileName));
  if (claimed.has(rel)) {
    fileName = `${base} [${entry.id}].wav`;
    rel = toPosixRel(path.join(...dirs, fileName));
  }
  return rel;
}

function resolveExistingTakePath(entry) {
  if (entry?.file) {
    const current = absFromRel(entry.file);
    if (fs.existsSync(current)) {
      return current;
    }
  }
  const flat = path.join(libraryDir(), `${entry.id}.wav`);
  if (fs.existsSync(flat)) {
    return flat;
  }
  return null;
}

function moveTakeFile(fromAbs, toAbs) {
  if (!fromAbs || !toAbs) {
    return false;
  }
  if (path.resolve(fromAbs) === path.resolve(toAbs)) {
    return true;
  }
  fs.mkdirSync(path.dirname(toAbs), { recursive: true });
  try {
    fs.renameSync(fromAbs, toAbs);
    return true;
  } catch {
    try {
      fs.copyFileSync(fromAbs, toAbs);
      fs.unlinkSync(fromAbs);
      return true;
    } catch {
      return false;
    }
  }
}

function pruneEmptyDirs(dir, { isRoot = true } = {}) {
  if (!fs.existsSync(dir)) {
    return;
  }
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    if (entry.name === "." || entry.name === "..") {
      continue;
    }
    pruneEmptyDirs(path.join(dir, entry.name), { isRoot: false });
  }
  if (isRoot) {
    return;
  }
  try {
    const left = fs.readdirSync(dir);
    if (left.length === 0) {
      fs.rmdirSync(dir);
    }
  } catch {
    // Ignore.
  }
}

function ensureLibraryFolderDirs(index) {
  for (const folder of index.folders || []) {
    const chain = folderNameChain(index, folder.id);
    if (!chain.length) {
      continue;
    }
    fs.mkdirSync(path.join(libraryDir(), ...chain), { recursive: true });
  }
}

/** Move take WAVs into folder tree with human-readable names. */
function syncLibraryLayout(index) {
  ensureLibraryFolderDirs(index);
  const claimed = new Set();
  const ordered = [...(index.items || [])].sort(
    (left, right) => Number(left.id) - Number(right.id)
  );
  let changed = false;
  for (const entry of ordered) {
    const rel = uniqueTakeRel(index, entry, claimed);
    claimed.add(rel);
    const toAbs = absFromRel(rel);
    const fromAbs = resolveExistingTakePath(entry);
    if (fromAbs) {
      if (path.resolve(fromAbs) !== path.resolve(toAbs)) {
        if (moveTakeFile(fromAbs, toAbs)) {
          changed = true;
        }
      }
    }
    if (entry.file !== rel) {
      entry.file = rel;
      changed = true;
    }
  }
  pruneEmptyDirs(libraryDir());
  return changed;
}

ipcMain.handle("library:loadAll", async () => {
  const index = readIndex();
  if (syncLibraryLayout(index)) {
    writeIndex(index);
  }
  const items = [];
  for (const entry of index.items) {
    try {
      const wav = fs.readFileSync(absFromRel(entry.file));
      items.push({
        id: entry.id,
        name: entry.name,
        duration: entry.duration,
        folderId: entry.folderId || null,
        map: entry.map || {},
        meta: entry.meta && typeof entry.meta === "object" ? entry.meta : null,
        recordedAt: entry.recordedAt != null ? Number(entry.recordedAt) : null,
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
  const index = readIndex();
  const previous = index.items.find((entry) => entry.id === id);
  index.items = index.items.filter((entry) => entry.id !== id);
  const meta =
    item.meta && typeof item.meta === "object"
      ? item.meta
      : previous?.meta && typeof previous.meta === "object"
        ? previous.meta
        : null;
  const recordedAt =
    item.recordedAt != null && Number.isFinite(Number(item.recordedAt))
      ? Number(item.recordedAt)
      : previous?.recordedAt != null &&
          Number.isFinite(Number(previous.recordedAt))
        ? Number(previous.recordedAt)
        : Date.now();
  const entry = {
    id,
    name: String(item.name || `Take ${id}`),
    duration: Number(item.duration) || 0,
    folderId:
      item.folderId != null
        ? String(item.folderId)
        : previous?.folderId || null,
    file: previous?.file || `${id}.wav`,
    map:
      item.map && typeof item.map === "object" ? item.map : previous?.map || {},
    meta,
    recordedAt,
  };
  index.items.unshift(entry);
  const claimed = new Set(
    index.items
      .filter((row) => row.id !== id)
      .map((row) => toPosixRel(row.file))
  );
  const rel = uniqueTakeRel(index, entry, claimed);
  const toAbs = absFromRel(rel);
  fs.mkdirSync(path.dirname(toAbs), { recursive: true });
  fs.writeFileSync(toAbs, Buffer.from(item.wav));
  if (previous?.file && toPosixRel(previous.file) !== rel) {
    const oldAbs = absFromRel(previous.file);
    if (path.resolve(oldAbs) !== path.resolve(toAbs) && fs.existsSync(oldAbs)) {
      try {
        fs.unlinkSync(oldAbs);
      } catch {
        // Ignore.
      }
    }
  }
  const flat = path.join(libraryDir(), `${id}.wav`);
  if (path.resolve(flat) !== path.resolve(toAbs) && fs.existsSync(flat)) {
    try {
      fs.unlinkSync(flat);
    } catch {
      // Ignore.
    }
  }
  entry.file = rel;
  index.nextId = Math.max(Number(index.nextId) || 1, Number(id) + 1);
  pruneEmptyDirs(libraryDir());
  writeIndex(index);
  return { id, meta, recordedAt };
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
  if ("name" in item && item.name != null) {
    entry.name = String(item.name);
  }
  if ("folderId" in item) {
    entry.folderId = item.folderId != null ? String(item.folderId) : null;
  }
  if ("meta" in item) {
    entry.meta = item.meta && typeof item.meta === "object" ? item.meta : null;
  }
  if ("recordedAt" in item) {
    const ms = Number(item.recordedAt);
    entry.recordedAt =
      Number.isFinite(ms) && ms > 0 ? ms : entry.recordedAt || Date.now();
  }
  syncLibraryLayout(index);
  writeIndex(index);
  return {
    id,
    meta: entry.meta || null,
    recordedAt: entry.recordedAt ?? null,
  };
});

ipcMain.handle("library:saveFolders", async (_event, payload) => {
  const index = readIndex();
  index.folders = Array.isArray(payload?.folders)
    ? payload.folders
        .map((folder) => ({
          id: String(folder.id),
          name: String(folder.name || "Folder").slice(0, 60),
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
  syncLibraryLayout(index);
  writeIndex(index);
});

function packsDir() {
  const dir = path.join(app.getPath("userData"), "packs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function songsDir() {
  const dir = path.join(app.getPath("userData"), "songs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function songName(value) {
  const name = String(value || "")
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .slice(0, 60);
  return name || null;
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

ipcMain.handle("song:list", async () => {
  try {
    return fs
      .readdirSync(songsDir(), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => fs.existsSync(path.join(songsDir(), name, "song.json")))
      .sort();
  } catch {
    return [];
  }
});

ipcMain.handle("song:save", async (_event, song) => {
  const name = songName(song?.name);
  if (!name) {
    return false;
  }
  const dir = path.join(songsDir(), name);
  const clipsDir = path.join(dir, "clips");
  removeDir(dir);
  fs.mkdirSync(clipsDir, { recursive: true });

  const clips = {};
  const trackClips = song?.tracks?.clips || {};
  Object.entries(trackClips).forEach(([trackId, list]) => {
    clips[trackId] = (Array.isArray(list) ? list : []).map((clip) => {
      const id = String(clip.id || "");
      const file = `${id.replace(/[^\w.-]+/g, "_") || "clip"}.wav`;
      if (clip?.wav) {
        fs.writeFileSync(path.join(clipsDir, file), Buffer.from(clip.wav));
      }
      return {
        id,
        file,
        startBeat: Number(clip.startBeat) || 0,
        offset: Number(clip.offset) || 0,
        duration: Number(clip.duration) || 0,
        rate: Number(clip.rate) > 0 ? Number(clip.rate) : 1,
        z: Number.isFinite(clip.z) ? Number(clip.z) : 0,
        warps: Array.isArray(clip.warps)
          ? clip.warps.map((warp) => ({ ...warp }))
          : [],
        transientStep:
          clip.transientStep == null ? 1 : Number(clip.transientStep) || 1,
      };
    });
  });

  const payload = {
    name,
    version: 1,
    transport:
      song?.transport && typeof song.transport === "object"
        ? song.transport
        : {},
    tracks: {
      ids: Array.isArray(song?.tracks?.ids) ? song.tracks.ids.map(String) : [],
      nextId: Math.max(1, Number(song?.tracks?.nextId) || 1),
      nextClip: Math.max(1, Number(song?.tracks?.nextClip) || 1),
      activeId: String(song?.tracks?.activeId || ""),
      listWidth: Number(song?.tracks?.listWidth) || 180,
      heights:
        song?.tracks?.heights && typeof song.tracks.heights === "object"
          ? song.tracks.heights
          : {},
      muted:
        song?.tracks?.muted && typeof song.tracks.muted === "object"
          ? song.tracks.muted
          : {},
      volumeDb:
        song?.tracks?.volumeDb && typeof song.tracks.volumeDb === "object"
          ? song.tracks.volumeDb
          : {},
      clips,
    },
  };
  fs.writeFileSync(path.join(dir, "song.json"), JSON.stringify(payload));
  return true;
});

ipcMain.handle("song:load", async (_event, value) => {
  const name = songName(value);
  if (!name) {
    return null;
  }
  const dir = path.join(songsDir(), name);
  try {
    const data = JSON.parse(
      fs.readFileSync(path.join(dir, "song.json"), "utf8")
    );
    const clipWavs = {};
    const trackClips = data?.tracks?.clips || {};
    Object.values(trackClips).forEach((list) => {
      (Array.isArray(list) ? list : []).forEach((clip) => {
        if (!clip?.file || !clip?.id) {
          return;
        }
        try {
          const wav = fs.readFileSync(path.join(dir, "clips", clip.file));
          clipWavs[String(clip.id)] = new Uint8Array(wav);
        } catch {
          // Missing clip audio.
        }
      });
    });
    return { ...data, clipWavs };
  } catch {
    return null;
  }
});

ipcMain.handle("song:remove", async (_event, value) => {
  const name = songName(value);
  if (!name) {
    return false;
  }
  try {
    removeDir(path.join(songsDir(), name));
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
    const candidates = [
      entry.file ? absFromRel(entry.file) : null,
      path.join(libraryDir(), `${id}.wav`),
    ];
    for (const filePath of candidates) {
      if (!filePath || !fs.existsSync(filePath)) {
        continue;
      }
      try {
        fs.unlinkSync(filePath);
      } catch {
        // Already gone.
      }
    }
  }
  index.items = index.items.filter((item) => item.id !== id);
  pruneEmptyDirs(libraryDir());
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

  const workerPath = path.join(
    projectRoot,
    "js",
    "sampler",
    "stems-worker.mjs"
  );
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
        cwd: projectRoot,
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

registerSampletteIpc(ipcMain);

/** YouTube rejects embeds from file:// (no Referer) with error 153. */
function installYoutubeEmbedReferer() {
  const referer = "https://samplette.io/";
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        "https://www.youtube.com/embed/*",
        "https://www.youtube-nocookie.com/embed/*",
      ],
    },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      let hasReferer = false;
      for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === "referer") {
          if (headers[name]) {
            hasReferer = true;
          } else {
            delete headers[name];
          }
        }
      }
      if (!hasReferer) {
        headers.Referer = referer;
      }
      callback({ requestHeaders: headers });
    }
  );
}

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
