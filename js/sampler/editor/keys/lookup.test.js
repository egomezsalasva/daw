import { beforeEach, describe, expect, it, vi } from "vitest";

const openInSampler = vi.fn();
const select = vi.fn();

vi.mock("../../sample-recordings/index.js", () => ({
  SampleRecordings: {
    selectedId: "take-a",
    items: [],
    openInSampler,
    select,
  },
}));

vi.mock("../../slice-pack/index.js", () => ({
  SlicePack: {
    keys: {},
    midi: {},
  },
}));

vi.mock("../playback.js", () => ({
  playbackApi: {
    playBinding: vi.fn(),
  },
}));

describe("goToBindingSlice", () => {
  beforeEach(() => {
    openInSampler.mockClear();
    select.mockClear();
  });

  it("resolves a normal key binding to takeId + start", async () => {
    const { keysLookupApi } = await import("./lookup.js");
    const target = keysLookupApi.sliceTargetFromBinding({
      takeId: "take-b",
      start: 4200,
      pitched: false,
      semitone: 0,
    });
    expect(target).toEqual({
      takeId: "take-b",
      start: 4200,
      pitched: false,
      semitone: 0,
    });
  });

  it("accepts sampleRecordingId when takeId is missing", async () => {
    const { keysLookupApi } = await import("./lookup.js");
    const target = keysLookupApi.sliceTargetFromBinding({
      sampleRecordingId: "take-c",
      start: 100,
    });
    expect(target).toEqual({
      takeId: "take-c",
      start: 100,
      pitched: false,
      semitone: 0,
    });
  });

  it("loads the sample and selects the slice", async () => {
    const { keysLookupApi } = await import("./lookup.js");
    const api = {
      ...keysLookupApi,
      selectedChunk: null,
      selectedPitch: 3,
      selectedTransient: 99,
      hideKeyAssignMenu: vi.fn(),
      closeBatchPanel: vi.fn(),
      closeTagSearch: vi.fn(),
      focusSlice: vi.fn(),
      syncSlices: vi.fn(),
      syncPitchKeys: vi.fn(),
      syncChunkButtons: vi.fn(),
      draw: vi.fn(),
    };

    const ok = api.goToBindingSlice({
      takeId: "take-b",
      start: 4200,
      pitched: false,
      semitone: 0,
    });

    expect(ok).toBe(true);
    expect(openInSampler).toHaveBeenCalledWith("take-b");
    expect(api.selectedChunk).toBe(4200);
    expect(api.selectedPitch).toBe(null);
    expect(api.selectedTransient).toBe(null);
    expect(api.focusSlice).toHaveBeenCalledWith(4200);
    expect(api.syncSlices).toHaveBeenCalled();
    expect(api.draw).toHaveBeenCalled();
  });

  it("selects pitched semitone when binding is pitched", async () => {
    const { keysLookupApi } = await import("./lookup.js");
    const api = {
      ...keysLookupApi,
      selectedChunk: null,
      selectedPitch: null,
      selectedTransient: null,
      focusSlice: vi.fn(),
      syncSlices: vi.fn(),
      syncPitchKeys: vi.fn(),
      syncChunkButtons: vi.fn(),
      draw: vi.fn(),
    };

    api.goToBindingSlice({
      sampleRecordingId: "take-a",
      start: 50,
      pitched: true,
      semitone: -5,
    });

    expect(api.selectedChunk).toBe(50);
    expect(api.selectedPitch).toBe(-5);
  });

  it("for a random batch, prefers a slice on the current take", async () => {
    const { keysLookupApi } = await import("./lookup.js");
    const target = keysLookupApi.sliceTargetFromBinding({
      random: true,
      takeId: "take-other",
      start: 1,
      entries: [
        { takeId: "take-other", start: 1 },
        { takeId: "take-a", start: 900 },
      ],
    });
    expect(target).toEqual({
      takeId: "take-a",
      start: 900,
      pitched: false,
      semitone: 0,
    });
  });

  it("opens the batch panel for a random key instead of a single slice", async () => {
    const { keysLookupApi } = await import("./lookup.js");
    const openBatchEntry = vi.fn();
    const api = {
      ...keysLookupApi,
      selectedChunk: null,
      hideKeyAssignMenu: vi.fn(),
      closeTagSearch: vi.fn(),
      closeBatchPanel: vi.fn(),
      openBatchEntry,
      focusSlice: vi.fn(),
      syncSlices: vi.fn(),
      draw: vi.fn(),
    };
    const binding = {
      random: true,
      takeId: "take-b",
      start: 1,
      entries: [
        { takeId: "take-b", start: 1 },
        { takeId: "take-b", start: 200 },
      ],
    };

    const ok = api.goToBindingSlice(binding, { kind: "letter", id: "q" });

    expect(ok).toBe(true);
    expect(openInSampler).toHaveBeenCalledWith("take-b");
    expect(openBatchEntry).toHaveBeenCalledWith(
      { kind: "letter", id: "q", binding },
      { play: false }
    );
    expect(api.closeBatchPanel).not.toHaveBeenCalled();
    expect(api.focusSlice).not.toHaveBeenCalled();
    expect(api.selectedChunk).toBe(null);
  });
});
