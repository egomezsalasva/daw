/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadSong, stop, setBpm, layoutLoop, syncUi } = vi.hoisted(() => ({
  loadSong: vi.fn(async () => ({ missingClipIds: [] })),
  stop: vi.fn(),
  setBpm: vi.fn(),
  layoutLoop: vi.fn(),
  syncUi: vi.fn(),
}));

const tracksState = vi.hoisted(() => ({
  ids: ["1", "2"],
  nextId: 3,
  nextClip: 3,
  activeId: "1",
  listWidth: 180,
  heights: { 1: 80, 2: 80 },
  muted: {},
  volumeDb: { 1: 0, 2: 0 },
  inputMode: { 1: "sampler", 2: "sampler" },
  fxChains: { 1: [], 2: [] },
  clips: {
    1: [
      {
        id: "c1",
        buffer: { duration: 1 },
        startBeat: 0,
        offset: 0,
        duration: 1,
        rate: 1,
        z: 0,
        warps: [],
      },
    ],
    2: [
      {
        id: "c2",
        buffer: { duration: 1 },
        startBeat: 0,
        offset: 0,
        duration: 1,
        rate: 1,
        z: 0,
        warps: [],
      },
    ],
  },
}));

vi.mock("../shared/audio.js", () => ({
  encodeWav: vi.fn(() => new ArrayBuffer(8)),
}));
vi.mock("../sampler/editor/core.js", () => ({ Sampler: {} }));
vi.mock("../sampler/slice-pack/index.js", () => ({
  SlicePack: { keys: {}, midi: {}, reset: vi.fn() },
}));
vi.mock("./tracks/core.js", () => ({
  Tracks: {
    loadSong,
    get ids() {
      return tracksState.ids;
    },
    get nextId() {
      return tracksState.nextId;
    },
    get nextClip() {
      return tracksState.nextClip;
    },
    get activeId() {
      return tracksState.activeId;
    },
    get listWidth() {
      return tracksState.listWidth;
    },
    get heights() {
      return tracksState.heights;
    },
    get muted() {
      return tracksState.muted;
    },
    get volumeDb() {
      return tracksState.volumeDb;
    },
    get inputMode() {
      return tracksState.inputMode;
    },
    get fxChains() {
      return tracksState.fxChains;
    },
    get clips() {
      return tracksState.clips;
    },
  },
}));
vi.mock("./transport.js", () => ({
  Transport: {
    stop,
    setBpm,
    bpm: 120,
    loop: false,
    loopStart: 0,
    loopEnd: 8,
    metronome: false,
    position: 0,
    layoutLoop,
    syncUi,
  },
}));

describe("Song.restoreLast", () => {
  beforeEach(() => {
    loadSong.mockClear();
    loadSong.mockResolvedValue({ missingClipIds: [] });
    stop.mockClear();
    setBpm.mockClear();
    layoutLoop.mockClear();
    syncUi.mockClear();
    window.daw = {
      song: {
        getLast: vi.fn(),
        load: vi.fn(),
        save: vi.fn(),
      },
    };
    window.alert = vi.fn();
  });

  it("loads and applies the last song that was open", async () => {
    const { Song } = await import("./song.js");
    Song.name = "";
    Song.loadIssues = null;
    const data = {
      name: "Demo",
      tracks: { ids: ["1"], clips: {} },
      transport: {
        bpm: 140,
        loop: false,
        loopStart: 0,
        loopEnd: 8,
        metronome: true,
        position: 2,
      },
    };
    window.daw.song.getLast.mockResolvedValue("Demo");
    window.daw.song.load.mockResolvedValue(data);

    await expect(Song.restoreLast()).resolves.toBe("Demo");
    expect(window.daw.song.load).toHaveBeenCalledWith("Demo");
    expect(loadSong).toHaveBeenCalledWith(data);
    expect(Song.name).toBe("Demo");
    expect(setBpm).toHaveBeenCalledWith(140);
    expect(Song.loadIssues).toBeNull();
  });

  it("returns null when no last song is stored", async () => {
    const { Song } = await import("./song.js");
    window.daw.song.getLast.mockResolvedValue(null);

    await expect(Song.restoreLast()).resolves.toBeNull();
    expect(window.daw.song.load).not.toHaveBeenCalled();
    expect(loadSong).not.toHaveBeenCalled();
  });

  it("returns null when the last song cannot be loaded", async () => {
    const { Song } = await import("./song.js");
    window.daw.song.getLast.mockResolvedValue("Gone");
    window.daw.song.load.mockResolvedValue(null);

    await expect(Song.restoreLast()).resolves.toBeNull();
    expect(loadSong).not.toHaveBeenCalled();
  });
});

describe("Song incomplete load / save guards", () => {
  beforeEach(() => {
    loadSong.mockClear();
    loadSong.mockResolvedValue({ missingClipIds: [] });
    window.daw = {
      song: {
        getLast: vi.fn(),
        load: vi.fn(),
        save: vi.fn(async () => ({ ok: true })),
      },
    };
    window.alert = vi.fn();
    tracksState.clips = {
      1: [
        {
          id: "c1",
          buffer: { duration: 1 },
          startBeat: 0,
          offset: 0,
          duration: 1,
          rate: 1,
          z: 0,
          warps: [],
        },
      ],
      2: [
        {
          id: "c2",
          buffer: { duration: 1 },
          startBeat: 0,
          offset: 0,
          duration: 1,
          rate: 1,
          z: 0,
          warps: [],
        },
      ],
    };
  });

  it("records loadIssues and alerts when clips are missing", async () => {
    const { Song } = await import("./song.js");
    Song.loadIssues = null;
    loadSong.mockResolvedValue({ missingClipIds: ["c2", "c3"] });

    await Song.apply({
      name: "Demo",
      tracks: { ids: ["1", "2"], clips: {} },
      transport: {},
      missingClipIds: ["c2"],
    });

    expect(Song.loadIssues?.missingClipIds.sort()).toEqual(["c2", "c3"]);
    expect(window.alert).toHaveBeenCalled();
  });

  it("blocks prepareSavePayload after an incomplete load", async () => {
    const { Song } = await import("./song.js");
    Song.loadIssues = { missingClipIds: ["c2"] };

    expect(Song.prepareSavePayload("Demo")).toBeNull();
    expect(window.alert).toHaveBeenCalled();
    expect(window.daw.song.save).not.toHaveBeenCalled();
  });

  it("clipIdsMissingWav finds clips without wav bytes", async () => {
    const { clipIdsMissingWav } = await import("./song.js");
    expect(
      clipIdsMissingWav({
        tracks: {
          clips: {
            1: [{ id: "c1", wav: new Uint8Array([1, 2]) }],
            2: [{ id: "c2", wav: null }],
          },
        },
      })
    ).toEqual([{ trackId: "2", id: "c2" }]);
  });

  it("saveNamed does not call save when load is incomplete", async () => {
    const { Song } = await import("./song.js");
    Song.loadIssues = { missingClipIds: ["c2"] };
    document.body.innerHTML = `
      <dialog id="songSaveModal" open></dialog>
      <input id="songNameInput" value="Demo" />
    `;

    await Song.saveNamed();

    expect(window.daw.song.save).not.toHaveBeenCalled();
  });
});
