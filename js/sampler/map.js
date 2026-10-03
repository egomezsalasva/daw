import { filterTransients, findTransientCandidates } from "../audio.js";
import { Library } from "../library.js";
import { Pack } from "../pack.js";
import { readFilterMap } from "./filter-map.js";
import { readReverbMap } from "./reverb-map.js";

export const mapApi = {
  exportMap() {
    const chunkBatches = {};
    const midiBatches = {};
    const takeId = Library.selectedId;
    if (takeId) {
      Object.entries(Pack.keys).forEach(([letter, binding]) => {
        if (
          binding.takeId === String(takeId) &&
          binding.random &&
          Array.isArray(binding.starts) &&
          binding.starts.length > 1
        ) {
          chunkBatches[letter] = binding.starts.slice();
        }
      });
      Object.entries(Pack.midi || {}).forEach(([note, binding]) => {
        if (
          binding.takeId === String(takeId) &&
          binding.random &&
          Array.isArray(binding.starts) &&
          binding.starts.length > 1
        ) {
          midiBatches[note] = binding.starts.slice();
        }
      });
    }
    return {
      transientStep: this.transientStep,
      manualTransients: this.manualTransients.slice(),
      suppressedTransients: this.suppressedTransients.slice(),
      chunkKeys: { ...this.chunkKeys },
      chunkMidi: { ...this.chunkMidi },
      chunkBatches,
      midiBatches,
      sliceReverb: { ...this.sliceReverb },
      sliceFilter: { ...this.sliceFilter },
      pitchKeys: Object.fromEntries(
        Object.entries(this.pitchKeys).map(([letter, binding]) => [
          letter,
          {
            start: Number(binding.start),
            semitone: Number(binding.semitone),
          },
        ])
      ),
      pitchMidi: Object.fromEntries(
        Object.entries(this.pitchMidi).map(([note, binding]) => [
          note,
          {
            start: Number(binding.start),
            semitone: Number(binding.semitone),
          },
        ])
      ),
    };
  },
  applyMap(map) {
    if (!map) {
      return;
    }
    this.transientStep = Math.min(
      3,
      Math.max(1, Number(map.transientStep) || 1)
    );
    this.manualTransients = Array.isArray(map.manualTransients)
      ? map.manualTransients.map(Number)
      : [];
    this.suppressedTransients = Array.isArray(map.suppressedTransients)
      ? map.suppressedTransients.map(Number)
      : [];
    this.chunkKeys = { ...(map.chunkKeys || {}) };
    this.chunkMidi = {};
    Object.entries(map.chunkMidi || {}).forEach(([start, note]) => {
      if (Number.isFinite(Number(note))) {
        this.chunkMidi[Number(start)] = Number(note);
      }
    });
    this.sliceReverb = readReverbMap(map.sliceReverb);
    this.sliceFilter = readFilterMap(map.sliceFilter);
    this.pitchKeys = {};
    Object.entries(map.pitchKeys || {}).forEach(([letter, binding]) => {
      if (letter && binding) {
        this.pitchKeys[letter] = {
          start: Number(binding.start),
          semitone: Number(binding.semitone),
        };
      }
    });
    this.pitchMidi = {};
    Object.entries(map.pitchMidi || {}).forEach(([note, binding]) => {
      if (Number.isFinite(Number(note)) && binding) {
        this.pitchMidi[Number(note)] = {
          start: Number(binding.start),
          semitone: Number(binding.semitone),
        };
      }
    });
    this.splitOnTransients();
    this.syncPitchKeys();
    this.syncMidiKeys?.();
    this.draw();
  },
  storeMap() {
    Library.stash();
  },
  splitOnTransients() {
    if (!this.buffer) {
      this.transientCandidates = [];
      this.transientBuffer = null;
      this.transients = [];
      this.syncSlices();
      return;
    }
    if (this.transientBuffer !== this.buffer) {
      this.transientCandidates = findTransientCandidates(this.buffer);
      this.transientBuffer = this.buffer;
      this.selectedChunk = null;
      this.selectedTransient = null;
      this.chunkKeys = {};
      this.chunkMidi = {};
      this.sliceReverb = {};
      this.sliceFilter = {};
      this.selectedPitch = null;
      this.pitchKeys = {};
      this.pitchMidi = {};
      this.manualTransients = [];
      this.suppressedTransients = [];
      this.resetView();
    }
    const skipped = new Set(this.suppressedTransients);
    const auto = filterTransients(this.transientCandidates, this.transientStep);
    const starts = new Set();
    auto.forEach((sample) => {
      if (!skipped.has(sample)) {
        starts.add(sample);
      }
    });
    this.manualTransients.forEach((sample) => starts.add(sample));
    this.transients = [...starts].sort((left, right) => left - right);
    const ranges = this.sliceRanges();
    if (
      this.selectedChunk !== null &&
      !ranges.some((range) => range.start === this.selectedChunk)
    ) {
      this.selectedChunk = null;
    }
    if (
      this.selectedTransient !== null &&
      !this.transients.includes(this.selectedTransient)
    ) {
      this.selectedTransient = null;
    }
    const liveStarts = new Set(ranges.map((range) => range.start));
    Object.keys(this.chunkKeys).forEach((key) => {
      if (!liveStarts.has(Number(key))) {
        delete this.chunkKeys[key];
      }
    });
    this.pruneReverb(liveStarts);
    this.pruneFilter(liveStarts);
    Object.keys(this.pitchKeys).forEach((letter) => {
      if (!liveStarts.has(this.pitchKeys[letter].start)) {
        delete this.pitchKeys[letter];
      }
    });
    this.syncSlices();
    this.syncPitchKeys();
  },
  setTransientStep(step) {
    this.transientStep = Math.min(3, Math.max(1, Number(step) || 1));
    this.splitOnTransients();
    if (Library.selectedId) {
      Pack.refreshEnds(Library.selectedId);
      this.pullFromPack();
    }
    this.draw();
    this.storeMap();
  },
};
