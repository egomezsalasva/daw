const fs = require("fs");
const path = require("path");
const { removeDir } = require("./removeDir");

function clipFileName(id) {
  return `${String(id || "").replace(/[^\w.-]+/g, "_") || "clip"}.wav`;
}

function hasWavBytes(wav) {
  if (!wav) {
    return false;
  }
  if (typeof wav.byteLength === "number") {
    return wav.byteLength > 0;
  }
  if (typeof wav.length === "number") {
    return wav.length > 0;
  }
  return false;
}

/** Clip entries that have no wav bytes and no reusable file in previousClipsDir. */
function missingAudioClips(trackClips, previousClipsDir = null) {
  const missing = [];
  Object.entries(trackClips || {}).forEach(([trackId, list]) => {
    (Array.isArray(list) ? list : []).forEach((clip, index) => {
      const id = String(clip?.id || "");
      if (!id) {
        missing.push({ trackId: String(trackId), id: `(index ${index})` });
        return;
      }
      if (hasWavBytes(clip?.wav)) {
        return;
      }
      const prev = previousClipsDir
        ? path.join(previousClipsDir, clipFileName(id))
        : null;
      if (prev && fs.existsSync(prev)) {
        return;
      }
      missing.push({ trackId: String(trackId), id });
    });
  });
  return missing;
}

function clipMeta(clip, id, file) {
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
}

function buildSongPayload(name, song, clips) {
  return {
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
      inputMode:
        song?.tracks?.inputMode && typeof song.tracks.inputMode === "object"
          ? song.tracks.inputMode
          : {},
      fxChains:
        song?.tracks?.fxChains && typeof song.tracks.fxChains === "object"
          ? song.tracks.fxChains
          : {},
      clips,
    },
  };
}

/**
 * Write a song into songDir atomically (temp → swap). Never deletes the
 * existing song until the new folder is fully written.
 * @returns {{ ok: true } | { ok: false, reason: string, missing?: object[] }}
 */
function saveSongToDirectory(songDir, song) {
  const name = String(song?.name || "").trim();
  if (!name) {
    return { ok: false, reason: "invalid-name" };
  }

  const trackClips = song?.tracks?.clips || {};
  const previousClipsDir = fs.existsSync(path.join(songDir, "clips"))
    ? path.join(songDir, "clips")
    : null;

  const missing = missingAudioClips(trackClips, previousClipsDir);
  if (missing.length > 0) {
    return { ok: false, reason: "missing-audio", missing };
  }

  const parent = path.dirname(songDir);
  const base = path.basename(songDir);
  const tmpDir = path.join(parent, `.${base}.tmp`);
  const bakDir = path.join(parent, `.${base}.bak`);

  removeDir(tmpDir);
  const clipsDir = path.join(tmpDir, "clips");
  fs.mkdirSync(clipsDir, { recursive: true });

  try {
    const clips = {};
    Object.entries(trackClips).forEach(([trackId, list]) => {
      clips[trackId] = (Array.isArray(list) ? list : []).map((clip) => {
        const id = String(clip.id || "");
        const file = clipFileName(id);
        const dest = path.join(clipsDir, file);
        if (hasWavBytes(clip.wav)) {
          fs.writeFileSync(dest, Buffer.from(clip.wav));
        } else {
          fs.copyFileSync(path.join(previousClipsDir, file), dest);
        }
        return clipMeta(clip, id, file);
      });
    });

    const payload = buildSongPayload(name, song, clips);
    fs.writeFileSync(path.join(tmpDir, "song.json"), JSON.stringify(payload));

    removeDir(bakDir);
    if (fs.existsSync(songDir)) {
      fs.renameSync(songDir, bakDir);
    }
    try {
      fs.renameSync(tmpDir, songDir);
    } catch (err) {
      if (fs.existsSync(bakDir) && !fs.existsSync(songDir)) {
        try {
          fs.renameSync(bakDir, songDir);
        } catch {
          // Best-effort restore.
        }
      }
      throw err;
    }
    removeDir(bakDir);
    return { ok: true };
  } catch (err) {
    removeDir(tmpDir);
    return {
      ok: false,
      reason: "write-failed",
      error: String(err?.message || err),
    };
  }
}

/**
 * @returns {{ data: object, clipWavs: object, missingClipIds: string[] } | null}
 */
function loadSongFromDirectory(songDir) {
  try {
    const data = JSON.parse(
      fs.readFileSync(path.join(songDir, "song.json"), "utf8")
    );
    const clipWavs = {};
    const missingClipIds = [];
    const trackClips = data?.tracks?.clips || {};
    Object.values(trackClips).forEach((list) => {
      (Array.isArray(list) ? list : []).forEach((clip) => {
        if (!clip?.file || !clip?.id) {
          if (clip?.id) {
            missingClipIds.push(String(clip.id));
          }
          return;
        }
        try {
          const wav = fs.readFileSync(path.join(songDir, "clips", clip.file));
          if (!wav || wav.length < 1) {
            missingClipIds.push(String(clip.id));
            return;
          }
          clipWavs[String(clip.id)] = Uint8Array.from(wav);
        } catch {
          missingClipIds.push(String(clip.id));
        }
      });
    });
    return { data, clipWavs, missingClipIds };
  } catch {
    return null;
  }
}

module.exports = {
  clipFileName,
  hasWavBytes,
  missingAudioClips,
  buildSongPayload,
  saveSongToDirectory,
  loadSongFromDirectory,
};
