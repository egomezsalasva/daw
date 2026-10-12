/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const setTab = vi.fn();
const stopPlayback = vi.fn();
const showRecorded = vi.fn();

vi.mock("../rack.js", () => ({
  Rack: { setTab },
}));

vi.mock("../editor/core.js", () => ({
  Sampler: {
    buffer: null,
    sampleName: "",
    previewPeaks: null,
    cachedPeaks: null,
    preferSample: false,
    stopPlayback,
    showRecorded,
  },
}));

vi.mock("../editor/dom.js", () => ({
  samplerTime: { textContent: "" },
}));

vi.mock("../stems.js", () => ({
  splitSampleRecording: vi.fn(),
}));

const sampleRecordingId = "sample-recording-1";
const buffer = { length: 10 };
const sampleRecording = {
  id: sampleRecordingId,
  name: "kick.wav",
  buffer,
  duration: 1.5,
  peaks: null,
};

async function makeApi() {
  const { samplerApi } = await import("./sampler.js");
  const { renderApi } = await import("./render.js");
  const setSelection = vi.fn();
  return {
    api: {
      ...samplerApi,
      ...renderApi,
      items: [sampleRecording],
      selectedId: null,
      stash: vi.fn(),
      setSampleRecordingSelection: setSelection,
      paintSelection: vi.fn(),
      isSampleRecordingSelected: vi.fn(() => false),
      selectItem: vi.fn(),
      highlight: vi.fn(),
      askRemove: vi.fn(),
    },
    setSelection,
  };
}

describe("sample recording row", () => {
  beforeEach(() => {
    setTab.mockClear();
    stopPlayback.mockClear();
    showRecorded.mockClear();
  });

  it("on double-click opens the sampler editor", async () => {
    const { api } = await makeApi();
    const { Sampler } = await import("../editor/core.js");
    const row = api.makeItemRow(sampleRecording);

    row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

    expect(Sampler.buffer).toBe(buffer);
    expect(setTab).toHaveBeenCalledWith("sampler");
  });
});

describe("loadIntoSampler", () => {
  beforeEach(() => {
    stopPlayback.mockClear();
    showRecorded.mockClear();
  });

  it("selects the sample recording", async () => {
    const { api, setSelection } = await makeApi();
    api.loadIntoSampler(sampleRecordingId);
    expect(setSelection).toHaveBeenCalledWith(
      [sampleRecordingId],
      sampleRecordingId
    );
  });

  it("loads the audio into the sampler editor", async () => {
    const { api } = await makeApi();
    const { Sampler } = await import("../editor/core.js");
    const { samplerTime } = await import("../editor/dom.js");

    api.loadIntoSampler(sampleRecordingId);

    expect(stopPlayback).toHaveBeenCalled();
    expect(Sampler.buffer).toBe(buffer);
    expect(Sampler.sampleName).toBe("kick.wav");
    expect(Sampler.preferSample).toBe(true);
    expect(showRecorded).toHaveBeenCalled();
    expect(samplerTime.textContent).toBe("1s");
  });
});

describe("openInSampler", () => {
  beforeEach(() => {
    setTab.mockClear();
    stopPlayback.mockClear();
    showRecorded.mockClear();
  });

  it("loads into the sampler then switches to the sampler editor tab", async () => {
    const { api } = await makeApi();
    const loadIntoSampler = vi.spyOn(api, "loadIntoSampler");

    api.openInSampler(sampleRecordingId);

    expect(loadIntoSampler).toHaveBeenCalledWith(sampleRecordingId);
    expect(setTab).toHaveBeenCalledWith("sampler");
  });
});
