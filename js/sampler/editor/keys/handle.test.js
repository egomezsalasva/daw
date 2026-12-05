import { beforeEach, describe, expect, it, vi } from "vitest";

const assign = vi.fn();
const assignMidi = vi.fn();
const get = vi.fn(() => null);
const getMidi = vi.fn(() => null);
const letterFor = vi.fn(() => null);
const midiFor = vi.fn(() => null);

vi.mock("../../../arrangement/tracks/core.js", () => ({
  Tracks: { recordHitKeyAt: 0 },
}));

vi.mock("../../sample-recordings/index.js", () => ({
  SampleRecordings: {
    selectedId: "sample-recording-1",
    items: [],
  },
}));

vi.mock("../../slice-pack/index.js", () => ({
  SlicePack: {
    get,
    getMidi,
    letterFor,
    midiFor,
    assign,
    assignMidi,
  },
}));

describe("handleLetter", () => {
  beforeEach(() => {
    assign.mockClear();
    get.mockClear();
    letterFor.mockClear();
    get.mockReturnValue(null);
    letterFor.mockReturnValue(null);
  });

  it("when a sample slice is selected and a key is pressed, assigns that key to the slice", async () => {
    const { keysHandleApi } = await import("./handle.js");
    const playSlice = vi.fn();
    const storeMap = vi.fn();
    const api = {
      ...keysHandleApi,
      buffer: { length: 1000 },
      selectedChunk: 100,
      selectedPitch: null,
      batchOpen: false,
      chunkKeys: {},
      pitchKeys: {},
      startForKey: vi.fn(() => null),
      pitchBindingForKey: vi.fn(() => null),
      rangeForStart: vi.fn((start) =>
        start === 100 ? { start: 100, end: 400 } : null
      ),
      reverbFor: vi.fn(() => 0),
      filterFor: vi.fn(() => ({ low: 20, high: 20000 })),
      playSlice,
      storeMap,
      syncSlices: vi.fn(),
      draw: vi.fn(),
    };

    api.handleLetter("q", false);

    expect(assign).toHaveBeenCalledWith(
      "q",
      expect.objectContaining({
        takeId: "sample-recording-1",
        start: 100,
        end: 400,
        pitched: false,
      })
    );
    expect(playSlice).toHaveBeenCalledWith(100, 0, false);
    expect(storeMap).toHaveBeenCalled();
  });
});

describe("handleMidi", () => {
  beforeEach(() => {
    assignMidi.mockClear();
    getMidi.mockClear();
    midiFor.mockClear();
    getMidi.mockReturnValue(null);
    midiFor.mockReturnValue(null);
  });

  function baseApi(overrides = {}) {
    return {
      buffer: { length: 1000 },
      selectedChunk: 100,
      selectedPitch: null,
      batchOpen: false,
      chunkKeys: {},
      chunkMidi: {},
      pitchKeys: {},
      pitchMidi: {},
      noteGainAmount: 1,
      velocityGainFromMidi: vi.fn((velocity) => velocity / 127),
      rangeForStart: vi.fn((start) =>
        start === 100 ? { start: 100, end: 400 } : null
      ),
      reverbFor: vi.fn(() => 0),
      filterFor: vi.fn(() => ({ low: 20, high: 20000 })),
      playSlice: vi.fn(),
      recallLetter: vi.fn(),
      storeMap: vi.fn(),
      syncSlices: vi.fn(),
      syncPitchKeys: vi.fn(),
      syncMidiKeys: vi.fn(),
      draw: vi.fn(),
      ...overrides,
    };
  }

  it("plays an existing MIDI binding with velocity gain", async () => {
    const { keysHandleApi } = await import("./handle.js");
    const binding = { takeId: "sample-recording-1", start: 100 };
    getMidi.mockReturnValue(binding);
    const api = { ...keysHandleApi, ...baseApi() };

    api.handleMidi(60, 64);

    expect(api.velocityGainFromMidi).toHaveBeenCalledWith(64);
    expect(api.recallLetter).toHaveBeenCalledWith(binding, 64 / 127);
    expect(api.playSlice).not.toHaveBeenCalled();
  });

  it("plays a chunkMidi assignment with velocity gain", async () => {
    const { keysHandleApi } = await import("./handle.js");
    const api = {
      ...keysHandleApi,
      ...baseApi({
        chunkMidi: { 100: 60 },
      }),
    };

    api.handleMidi(60, 127);

    expect(api.playSlice).toHaveBeenCalledWith(100, 0, false, 1);
  });

  it("assigns MIDI to the selected slice and plays it with gain", async () => {
    const { keysHandleApi } = await import("./handle.js");
    const api = { ...keysHandleApi, ...baseApi() };

    api.handleMidi(72, 100);

    expect(assignMidi).toHaveBeenCalledWith(
      72,
      expect.objectContaining({
        takeId: "sample-recording-1",
        start: 100,
        end: 400,
        pitched: false,
      })
    );
    expect(api.playSlice).toHaveBeenCalledWith(100, 0, false, 100 / 127);
    expect(api.storeMap).toHaveBeenCalled();
  });

  it("still plays at full level when velocity helper is missing", async () => {
    const { keysHandleApi } = await import("./handle.js");
    const binding = { takeId: "sample-recording-1", start: 50 };
    getMidi.mockReturnValue(binding);
    const api = {
      ...keysHandleApi,
      ...baseApi({
        velocityGainFromMidi: undefined,
      }),
    };

    api.handleMidi(60, 10);

    expect(api.recallLetter).toHaveBeenCalledWith(binding, 1);
  });
});
