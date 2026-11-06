const { app } = require("electron");
const fs = require("fs");
const path = require("path");
const { removeDir } = require("./removeDir");
const {
  saveSongToDirectory,
  loadSongFromDirectory,
} = require("./song-persist");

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

function lastSongPath() {
  return path.join(app.getPath("userData"), "last-song.json");
}

function writeLastSong(name) {
  const clean = songName(name);
  if (!clean) {
    try {
      fs.unlinkSync(lastSongPath());
    } catch {
      // Already gone.
    }
    return;
  }
  fs.writeFileSync(lastSongPath(), JSON.stringify({ name: clean }));
}

function readLastSong() {
  try {
    const data = JSON.parse(fs.readFileSync(lastSongPath(), "utf8"));
    return songName(data?.name);
  } catch {
    return null;
  }
}

function registerSongsIpc(ipcMain) {
  ipcMain.handle("song:getLast", async () => readLastSong());
  ipcMain.handle("song:clearLast", async () => {
    writeLastSong(null);
    return true;
  });
  ipcMain.handle("song:list", async () => {
    try {
      return fs
        .readdirSync(songsDir(), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .filter((name) =>
          fs.existsSync(path.join(songsDir(), name, "song.json"))
        )
        .sort();
    } catch {
      return [];
    }
  });

  ipcMain.handle("song:save", async (_event, song) => {
    const name = songName(song?.name);
    if (!name) {
      return { ok: false, reason: "invalid-name" };
    }
    const dir = path.join(songsDir(), name);
    const result = saveSongToDirectory(dir, { ...song, name });
    if (result.ok) {
      writeLastSong(name);
    }
    return result;
  });

  ipcMain.handle("song:load", async (_event, value) => {
    const name = songName(value);
    if (!name) {
      return null;
    }
    const loaded = loadSongFromDirectory(path.join(songsDir(), name));
    if (!loaded) {
      return null;
    }
    writeLastSong(name);
    return {
      ...loaded.data,
      name: loaded.data.name || name,
      clipWavs: loaded.clipWavs,
      missingClipIds: loaded.missingClipIds,
    };
  });

  ipcMain.handle("song:remove", async (_event, value) => {
    const name = songName(value);
    if (!name) {
      return false;
    }
    try {
      removeDir(path.join(songsDir(), name));
      if (readLastSong() === name) {
        writeLastSong(null);
      }
      return true;
    } catch {
      return false;
    }
  });
}

module.exports = {
  registerSongsIpc,
  songName,
  readLastSong,
  writeLastSong,
  songsDir,
};
