import { describe, expect, it, vi } from "vitest";

vi.mock("./dom.js", () => ({
  samplerDrop: { classList: { contains: () => false } },
  waveformCanvas: {
    getBoundingClientRect: () => ({ width: 800 }),
  },
}));

describe("focusSlice", () => {
  it("centers the slice so it occupies about 25% of the view", async () => {
    const { viewApi } = await import("./view.js");
    const sampleRate = 44100;
    const bufferLength = sampleRate * 20;
    const sliceStart = sampleRate * 5;
    const sliceLen = sampleRate; // 1s chop
    const api = {
      ...viewApi,
      buffer: { length: bufferLength, sampleRate },
      viewStart: 0,
      viewEnd: null,
      cachedPeaks: [],
      rangeForStart: vi.fn(() => ({
        start: sliceStart,
        end: sliceStart + sliceLen,
      })),
    };

    api.focusSlice(sliceStart);

    const span = (api.viewEnd ?? bufferLength) - api.viewStart;
    const mid = api.viewStart + span / 2;
    const sliceMid = sliceStart + sliceLen / 2;
    expect(Math.abs(mid - sliceMid)).toBeLessThan(2);
    expect(span).toBeCloseTo(sliceLen * 4, -2);
    expect(sliceLen / span).toBeCloseTo(0.25, 1);
  });

  it("clamps near the start of the buffer", async () => {
    const { viewApi } = await import("./view.js");
    const sampleRate = 48000;
    const bufferLength = sampleRate * 4;
    const api = {
      ...viewApi,
      buffer: { length: bufferLength, sampleRate },
      viewStart: 0,
      viewEnd: null,
      cachedPeaks: null,
      rangeForStart: vi.fn(() => ({ start: 0, end: 500 })),
    };

    api.focusSlice(0);

    expect(api.viewStart).toBe(0);
    expect(api.viewEnd).toBeGreaterThan(0);
    expect(api.viewEnd).toBeLessThanOrEqual(bufferLength);
  });
});
