/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadSong, stop, setBpm, layoutLoop, syncUi } = vi.hoisted(() => ({
  loadSong: vi.fn(async () => {}),
  stop: vi.fn(),
  setBpm: vi.fn(),
  layoutLoop: vi.fn(),
  syncUi: vi.fn(),
}));

vi.mock("../shared/audio.js", () => ({ encodeWav: vi.fn() }));
vi.mock("../sampler/editor/core.js", () => ({ Sampler: {} }));
vi.mock("../sampler/slice-pack/index.js", () => ({
  SlicePack: { keys: {}, midi: {} },
}));
vi.mock("./tracks/core.js", () => ({
  Tracks: { loadSong },
}));
vi.mock("./transport.js", () => ({
  Transport: {
    stop,
    setBpm,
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
    stop.mockClear();
    setBpm.mockClear();
    layoutLoop.mockClear();
    syncUi.mockClear();
    window.daw = {
      song: {
        getLast: vi.fn(),
        load: vi.fn(),
      },
    };
  });

  it("loads and applies the last song that was open", async () => {
    const { Song } = await import("./song.js");
    Song.name = "";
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
