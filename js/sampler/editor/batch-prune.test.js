import { describe, expect, it, vi } from "vitest";

const SlicePack = {
  keys: {},
  midi: {},
};

vi.mock("../sample-recordings/index.js", () => ({
  SampleRecordings: {
    selectedId: "take-a",
    items: [
      {
        id: "take-a",
        buffer: { length: 100000 },
      },
    ],
  },
}));

vi.mock("../slice-pack/index.js", () => ({
  SlicePack,
}));

vi.mock("../../shared/midi-notes.js", () => ({
  midiNoteName: (n) => `N${n}`,
}));

vi.mock("./playback.js", () => ({
  playbackApi: { playBinding: vi.fn() },
}));

vi.mock("./dom.js", () => ({
  samplerDrop: { classList: { toggle: vi.fn() } },
}));

describe("pruneStaleBatchState", () => {
  it("does not wipe a batch key when slice ranges are temporarily missing", async () => {
    const { batchApi } = await import("./batch.js");
    SlicePack.keys = {
      q: {
        random: true,
        takeId: "take-a",
        start: 1000,
        entries: [
          { takeId: "take-a", start: 1000 },
          { takeId: "take-a", start: 5000 },
        ],
      },
    };

    const api = {
      ...batchApi,
      batchStarts: [
        { takeId: "take-a", start: 1000 },
        { takeId: "take-a", start: 5000 },
      ],
      batchLetter: "q",
      batchMidi: null,
      // Live-range check fails (as during play/UI sync), library check passes.
      rangeForStart: vi.fn(() => null),
      rangeCacheFor: vi.fn(() => []),
      isBatchKeyLocked: batchApi.isBatchKeyLocked,
      buildBatchBinding: batchApi.buildBatchBinding,
      persistCurrentBatchBinding: vi.fn(),
    };

    api.pruneStaleBatchState();

    expect(SlicePack.keys.q).toBeTruthy();
    expect(SlicePack.keys.q.entries).toHaveLength(2);
  });

  it("removes a batch key only when the take is gone from the library", async () => {
    const { batchApi } = await import("./batch.js");
    SlicePack.keys = {
      w: {
        random: true,
        takeId: "missing",
        start: 1000,
        entries: [
          { takeId: "missing", start: 1000 },
          { takeId: "missing", start: 5000 },
        ],
      },
    };

    const api = {
      ...batchApi,
      batchStarts: [],
      batchLetter: null,
      batchMidi: null,
      rangeForStart: vi.fn(() => null),
      persistCurrentBatchBinding: vi.fn(),
    };

    api.pruneStaleBatchState();

    expect(SlicePack.keys.w).toBeUndefined();
  });
});
