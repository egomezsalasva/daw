/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const handleMidi = vi.fn();

vi.mock("./editor/core.js", () => ({
  Sampler: {
    handleMidi,
  },
}));

vi.mock("./slice-pack/index.js", () => ({
  SlicePack: { keys: {}, midi: {} },
}));

vi.mock("../shared/util.js", () => ({
  isTypingTarget: vi.fn(() => false),
}));

describe("Midi.onMessage", () => {
  beforeEach(() => {
    handleMidi.mockReset();
    document.body.innerHTML = `
      <button id="midiConnect"></button>
      <select id="midiInput"></select>
      <p id="midiStatus"></p>
    `;
  });

  async function loadMidi() {
    const mod = await import("./midi.js");
    mod.Midi.access = { inputs: { values: () => [] } };
    mod.Midi.inputs = [{ id: "kb-1", name: "Test" }];
    mod.Midi.selectedId = "kb-1";
    mod.Midi.held = new Set();
    return mod.Midi;
  }

  it("routes note-on to Sampler.handleMidi with note and velocity", async () => {
    const Midi = await loadMidi();
    Midi.onMessage({
      target: { id: "kb-1" },
      data: [0x90, 60, 100],
    });
    expect(handleMidi).toHaveBeenCalledWith(60, 100);
    expect(Midi.held.has(60)).toBe(true);
  });

  it("ignores note-off and clears held notes", async () => {
    const Midi = await loadMidi();
    Midi.held.add(60);
    Midi.onMessage({
      target: { id: "kb-1" },
      data: [0x80, 60, 0],
    });
    expect(handleMidi).not.toHaveBeenCalled();
    expect(Midi.held.has(60)).toBe(false);
  });

  it("does not retrigger while a note is held", async () => {
    const Midi = await loadMidi();
    Midi.onMessage({ target: { id: "kb-1" }, data: [0x90, 60, 90] });
    Midi.onMessage({ target: { id: "kb-1" }, data: [0x90, 60, 90] });
    expect(handleMidi).toHaveBeenCalledTimes(1);
  });

  it("unblocks a note if handleMidi throws", async () => {
    const Midi = await loadMidi();
    handleMidi.mockImplementation(() => {
      throw new Error("boom");
    });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    Midi.onMessage({ target: { id: "kb-1" }, data: [0x90, 64, 80] });
    expect(Midi.held.has(64)).toBe(false);
    handleMidi.mockReset();
    handleMidi.mockImplementation(() => {});
    Midi.onMessage({ target: { id: "kb-1" }, data: [0x90, 64, 80] });
    expect(handleMidi).toHaveBeenCalledWith(64, 80);
    err.mockRestore();
  });

  it("ignores messages from a non-selected input", async () => {
    const Midi = await loadMidi();
    Midi.onMessage({
      target: { id: "other" },
      data: [0x90, 60, 100],
    });
    expect(handleMidi).not.toHaveBeenCalled();
  });
});
