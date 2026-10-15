const { app } = require("electron");
const fs = require("fs");
const path = require("path");
const { removeDir } = require("./removeDir");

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
        ids: Array.isArray(song?.tracks?.ids)
          ? song.tracks.ids.map(String)
          : [],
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
    writeLastSong(name);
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
      writeLastSong(name);
      return { ...data, name: data.name || name, clipWavs };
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
      if (readLastSong() === name) {
        writeLastSong(null);
      }
      return true;
    } catch {
      return false;
    }
  });
}

module.exports = { registerSongsIpc, songName, readLastSong, writeLastSong };
