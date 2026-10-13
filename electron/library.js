const { app } = require("electron");
const fs = require("fs");
const path = require("path");

function libraryDir() {
  const dir = path.join(app.getPath("userData"), "sample-recordings");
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

function sampleRecordingId(value) {
  const id = String(value);
  return /^\d+$/.test(id) ? id : null;
}

/** Safe single path segment matching library folder/sample-recording names. */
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

function uniqueSampleRecordingRel(index, entry, claimed) {
  const dirs = folderNameChain(index, entry.folderId);
  const base = sanitizeSegment(entry.name || `Sample recording ${entry.id}`);
  let fileName = `${base}.wav`;
  let rel = toPosixRel(path.join(...dirs, fileName));
  if (claimed.has(rel)) {
    fileName = `${base} [${entry.id}].wav`;
    rel = toPosixRel(path.join(...dirs, fileName));
  }
  return rel;
}

function resolveExistingSampleRecordingPath(entry) {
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

function moveSampleRecordingFile(fromAbs, toAbs) {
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

/** Move sample-recording WAVs into folder tree with human-readable names. */
function syncLibraryLayout(index) {
  ensureLibraryFolderDirs(index);
  const claimed = new Set();
  const ordered = [...(index.items || [])].sort(
    (left, right) => Number(left.id) - Number(right.id)
  );
  let changed = false;
  for (const entry of ordered) {
    const rel = uniqueSampleRecordingRel(index, entry, claimed);
    claimed.add(rel);
    const toAbs = absFromRel(rel);
    const fromAbs = resolveExistingSampleRecordingPath(entry);
    if (fromAbs) {
      if (path.resolve(fromAbs) !== path.resolve(toAbs)) {
        if (moveSampleRecordingFile(fromAbs, toAbs)) {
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

function registerLibraryIpc(ipcMain) {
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
          meta:
            entry.meta && typeof entry.meta === "object" ? entry.meta : null,
          recordedAt:
            entry.recordedAt != null ? Number(entry.recordedAt) : null,
          wav: new Uint8Array(wav),
        });
      } catch {
        // Skip a sample recording whose file is missing.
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
    const id = sampleRecordingId(item?.id);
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
      name: String(item.name || `Sample recording ${id}`),
      duration: Number(item.duration) || 0,
      folderId:
        item.folderId != null
          ? String(item.folderId)
          : previous?.folderId || null,
      file: previous?.file || `${id}.wav`,
      map:
        item.map && typeof item.map === "object"
          ? item.map
          : previous?.map || {},
      meta,
      recordedAt,
    };
    index.items.unshift(entry);
    const claimed = new Set(
      index.items
        .filter((row) => row.id !== id)
        .map((row) => toPosixRel(row.file))
    );
    const rel = uniqueSampleRecordingRel(index, entry, claimed);
    const toAbs = absFromRel(rel);
    fs.mkdirSync(path.dirname(toAbs), { recursive: true });
    fs.writeFileSync(toAbs, Buffer.from(item.wav));
    if (previous?.file && toPosixRel(previous.file) !== rel) {
      const oldAbs = absFromRel(previous.file);
      if (
        path.resolve(oldAbs) !== path.resolve(toAbs) &&
        fs.existsSync(oldAbs)
      ) {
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
    const id = sampleRecordingId(item?.id);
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
      entry.meta =
        item.meta && typeof item.meta === "object" ? item.meta : null;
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

  ipcMain.handle("library:remove", async (_event, value) => {
    const id = sampleRecordingId(value);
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
}

module.exports = { registerLibraryIpc };
