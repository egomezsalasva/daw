import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/audio.js", () => ({
  findTransientCandidates: vi.fn(() => [0, 1000, 2000]),
  filterTransients: vi.fn((candidates) => candidates),
}));

vi.mock("../sample-recordings/index.js", () => ({
  SampleRecordings: {
    selectedId: "1",
    stash: vi.fn(),
  },
}));

vi.mock("../slice-pack/index.js", () => ({
  SlicePack: {
    keys: {},
    midi: {},
    refreshEnds: vi.fn(),
  },
}));

vi.mock("./batch-entries.js", () => ({
  batchEntriesFromBinding: vi.fn(() => []),
}));

vi.mock("./filter-map.js", () => ({
  readFilterMap: vi.fn(() => ({})),
}));

vi.mock("./reverb-map.js", () => ({
  readReverbMap: vi.fn(() => ({})),
}));

vi.mock("./tags.js", () => ({
  cloneTagMap: vi.fn((value) => ({ ...(value || {}) })),
  readTagMap: vi.fn((value) => ({ ...(value || {}) })),
}));

describe("applyMap / splitOnTransients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps manual slices when the AudioBuffer identity changes", async () => {
    const { mapApi } = await import("./map.js");
    const oldBuffer = { length: 5000, sampleRate: 44100 };
    const newBuffer = { length: 5000, sampleRate: 44100 };
    const api = {
      ...mapApi,
      buffer: oldBuffer,
      transientBuffer: oldBuffer,
      transientCandidates: [0, 1000],
      transientStep: 1,
      manualTransients: [1500],
      suppressedTransients: [],
      transients: [],
      chunkKeys: { 1500: "q" },
      chunkMidi: {},
      sliceReverb: {},
      sliceFilter: {},
      sliceTags: {},
      pitchKeys: {},
      pitchMidi: {},
      selectedChunk: 1500,
      selectedTransient: null,
      selectedPitch: null,
      dragTransient: null,
      sampleRecordingBpm: null,
      syncSlices: vi.fn(),
      syncPitchKeys: vi.fn(),
      syncMidiKeys: vi.fn(),
      syncBatchUi: vi.fn(),
      pruneReverb: vi.fn(),
      pruneFilter: vi.fn(),
      resetView: vi.fn(),
      draw: vi.fn(),
      sliceRanges() {
        const starts = this.transients.length ? this.transients : [0];
        return starts.map((start, index) => ({
          start,
          end:
            index + 1 < starts.length ? starts[index + 1] : this.buffer.length,
        }));
      },
    };

    api.buffer = newBuffer;
    api.applyMap({
      transientStep: 1,
      manualTransients: [1500, 3000],
      suppressedTransients: [1000],
      chunkKeys: { 1500: "q", 3000: "w" },
      chunkMidi: {},
      sliceReverb: {},
      sliceFilter: {},
      sliceTags: {},
      pitchKeys: {},
      pitchMidi: {},
    });

    expect(api.manualTransients).toEqual([1500, 3000]);
    expect(api.suppressedTransients).toEqual([1000]);
    expect(api.chunkKeys).toEqual({ 1500: "q", 3000: "w" });
    expect(api.transients).toContain(1500);
    expect(api.transients).toContain(3000);
  });

  it("does not clear keys just because candidates were recomputed", async () => {
    const { mapApi } = await import("./map.js");
    const buffer = { length: 4000, sampleRate: 44100 };
    const api = {
      ...mapApi,
      buffer,
      transientBuffer: null,
      transientCandidates: [],
      transientStep: 1,
      manualTransients: [1200],
      suppressedTransients: [],
      transients: [],
      chunkKeys: { 1200: "a" },
      chunkMidi: {},
      sliceReverb: {},
      sliceFilter: {},
      sliceTags: {},
      pitchKeys: {},
      pitchMidi: {},
      selectedChunk: null,
      selectedTransient: null,
      selectedPitch: null,
      dragTransient: null,
      syncSlices: vi.fn(),
      syncPitchKeys: vi.fn(),
      pruneReverb: vi.fn(),
      pruneFilter: vi.fn(),
      resetView: vi.fn(),
      sliceRanges: vi.fn(() => [
        { start: 0, end: 1200 },
        { start: 1200, end: 4000 },
      ]),
    };

    api.splitOnTransients();

    expect(api.manualTransients).toEqual([1200]);
    expect(api.chunkKeys).toEqual({ 1200: "a" });
    expect(api.transientBuffer).toBe(buffer);
  });
});
