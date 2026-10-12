import { beforeEach, describe, expect, it, vi } from "vitest";

const assign = vi.fn();
const get = vi.fn(() => null);
const letterFor = vi.fn(() => null);

vi.mock("../../sample-recordings/index.js", () => ({
  SampleRecordings: {
    selectedId: "sample-recording-1",
    items: [],
  },
}));

vi.mock("../../slice-pack/index.js", () => ({
  SlicePack: {
    get,
    letterFor,
    assign,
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
