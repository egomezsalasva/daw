import { afterEach, describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const {
  missingAudioClips,
  saveSongToDirectory,
  loadSongFromDirectory,
} = require("./song-persist.js");

function makeTempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "daw-song-persist-"));
}

function tinyWav(seed = 1) {
  // Minimal non-empty bytes so hasWavBytes / file writes succeed.
  return Uint8Array.from([82, 73, 70, 70, seed, 0, 0, 0]);
}

function songWithClips(clipsByTrack, extras = {}) {
  return {
    name: "Demo",
    transport: { bpm: 120 },
    tracks: {
      ids: Object.keys(clipsByTrack),
      nextId: 3,
      nextClip: 10,
      activeId: "1",
      listWidth: 180,
      heights: {},
      muted: {},
      volumeDb: {},
      inputMode: { 1: "audio" },
      fxChains: { 1: [{ id: "fx-1", type: "reverb", params: { mix: 0.2 } }] },
      clips: clipsByTrack,
      ...extras.tracks,
    },
  };
}

describe("missingAudioClips", () => {
  it("lists clips with no wav bytes", () => {
    const missing = missingAudioClips({
      1: [{ id: "c1", wav: tinyWav() }],
      2: [{ id: "c2", wav: null }],
    });
    expect(missing).toEqual([{ trackId: "2", id: "c2" }]);
  });

  it("allows missing wav when a previous clip file exists", () => {
    const root = makeTempRoot();
    const clipsDir = path.join(root, "clips");
    fs.mkdirSync(clipsDir);
    fs.writeFileSync(path.join(clipsDir, "c2.wav"), Buffer.from(tinyWav(2)));
    const missing = missingAudioClips(
      {
        1: [{ id: "c1", wav: tinyWav() }],
        2: [{ id: "c2", wav: null }],
      },
      clipsDir
    );
    expect(missing).toEqual([]);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe("saveSongToDirectory / loadSongFromDirectory", () => {
  let root;

  afterEach(() => {
    if (root && fs.existsSync(root)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("writes clips for every track and reloads them", () => {
    root = makeTempRoot();
    const songDir = path.join(root, "Demo");
    const song = songWithClips({
      1: [{ id: "c1", startBeat: 0, duration: 1, wav: tinyWav(1) }],
      2: [
        { id: "c2", startBeat: 1, duration: 2, wav: tinyWav(2) },
        { id: "c3", startBeat: 2, duration: 1, wav: tinyWav(3) },
      ],
    });

    expect(saveSongToDirectory(songDir, song)).toEqual({ ok: true });

    const loaded = loadSongFromDirectory(songDir);
    expect(loaded).not.toBeNull();
    expect(loaded.missingClipIds).toEqual([]);
    expect(Object.keys(loaded.clipWavs).sort()).toEqual(["c1", "c2", "c3"]);
    expect(loaded.data.tracks.clips["2"]).toHaveLength(2);
    expect(loaded.data.tracks.inputMode).toEqual({ 1: "audio" });
    expect(loaded.data.tracks.fxChains["1"][0].type).toBe("reverb");
  });

  it("refuses incomplete saves and leaves the existing song untouched", () => {
    root = makeTempRoot();
    const songDir = path.join(root, "Demo");
    const first = songWithClips({
      1: [{ id: "c1", wav: tinyWav(1) }],
      2: [{ id: "c2", wav: tinyWav(2) }],
    });
    expect(saveSongToDirectory(songDir, first).ok).toBe(true);

    const before = fs.readFileSync(path.join(songDir, "clips", "c2.wav"));

    const bad = songWithClips({
      1: [{ id: "c1", wav: tinyWav(9) }],
      2: [{ id: "c2", wav: null }],
    });
    // Pretend previous clips were wiped so copy-from-previous cannot help.
    fs.rmSync(path.join(songDir, "clips", "c2.wav"));
    // Put c2 back for the "existing song" assertion after aborted save —
    // missingAudioClips checks previousClipsDir; delete alone makes it missing.
    // Re-create a prior good song folder state:
    fs.writeFileSync(path.join(songDir, "clips", "c2.wav"), before);

    // Force incomplete by omitting wav AND deleting the prior file mid-check:
    // saveSongToDirectory reads previous before write; to simulate missing both,
    // pass a song whose clip id has no prior file.
    const incomplete = songWithClips({
      1: [{ id: "c1", wav: tinyWav(1) }],
      2: [{ id: "c-missing", wav: null }],
    });
    const result = saveSongToDirectory(songDir, incomplete);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("missing-audio");

    expect(fs.existsSync(path.join(songDir, "clips", "c2.wav"))).toBe(true);
    expect(fs.readFileSync(path.join(songDir, "clips", "c2.wav"))).toEqual(
      before
    );
    const still = JSON.parse(
      fs.readFileSync(path.join(songDir, "song.json"), "utf8")
    );
    expect(still.tracks.clips["2"][0].id).toBe("c2");
  });

  it("copies prior clip files when re-saving without in-memory wav", () => {
    root = makeTempRoot();
    const songDir = path.join(root, "Demo");
    expect(
      saveSongToDirectory(
        songDir,
        songWithClips({
          1: [{ id: "c1", wav: tinyWav(1) }],
          2: [{ id: "c2", wav: tinyWav(2) }],
        })
      ).ok
    ).toBe(true);

    const prior = fs.readFileSync(path.join(songDir, "clips", "c2.wav"));
    const result = saveSongToDirectory(
      songDir,
      songWithClips({
        1: [{ id: "c1", wav: tinyWav(1) }],
        2: [{ id: "c2", wav: null }],
      })
    );
    expect(result).toEqual({ ok: true });
    expect(fs.readFileSync(path.join(songDir, "clips", "c2.wav"))).toEqual(
      prior
    );
  });

  it("reports missingClipIds when wav files are absent on disk", () => {
    root = makeTempRoot();
    const songDir = path.join(root, "Demo");
    expect(
      saveSongToDirectory(
        songDir,
        songWithClips({
          1: [{ id: "c1", wav: tinyWav(1) }],
          2: [{ id: "c2", wav: tinyWav(2) }],
        })
      ).ok
    ).toBe(true);

    fs.rmSync(path.join(songDir, "clips", "c2.wav"));

    const loaded = loadSongFromDirectory(songDir);
    expect(loaded.missingClipIds).toEqual(["c2"]);
    expect(Object.keys(loaded.clipWavs)).toEqual(["c1"]);
  });

  it("keeps the original song.json when a save is refused", () => {
    root = makeTempRoot();
    const songDir = path.join(root, "Demo");
    expect(
      saveSongToDirectory(
        songDir,
        songWithClips({
          1: [{ id: "c1", wav: tinyWav(1) }],
        })
      ).ok
    ).toBe(true);

    const original = fs.readFileSync(path.join(songDir, "song.json"), "utf8");
    const refused = saveSongToDirectory(
      songDir,
      songWithClips({
        1: [{ id: "brand-new", wav: null }],
      })
    );
    expect(refused.ok).toBe(false);
    expect(fs.readFileSync(path.join(songDir, "song.json"), "utf8")).toBe(
      original
    );
    expect(fs.existsSync(path.join(root, ".Demo.tmp"))).toBe(false);
    expect(fs.existsSync(path.join(root, ".Demo.bak"))).toBe(false);
  });
});
