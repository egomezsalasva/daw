import {
  filterTransients,
  findTransientCandidates,
} from "../../shared/audio.js";
import { SampleRecordings } from "../sample-recordings/index.js";
import { SlicePack } from "../slice-pack/index.js";
import { batchEntriesFromBinding } from "./batch-entries.js";
import { readFilterMap } from "./filter-map.js";
import { readReverbMap } from "./reverb-map.js";
import { cloneTagMap, readTagMap } from "./tags.js";

export const mapApi = {
  exportMap() {
    const chunkBatches = {};
    const midiBatches = {};
    const takeId = SampleRecordings.selectedId
      ? String(SampleRecordings.selectedId)
      : "";
    if (takeId) {
      Object.entries(SlicePack.keys).forEach(([letter, binding]) => {
        const entries = batchEntriesFromBinding(binding);
        if (binding.random && entries.length > 1) {
          if (entries.some((entry) => entry.takeId === takeId)) {
            chunkBatches[letter] = entries;
          }
        }
      });
      Object.entries(SlicePack.midi || {}).forEach(([note, binding]) => {
        const entries = batchEntriesFromBinding(binding);
        if (binding.random && entries.length > 1) {
          if (entries.some((entry) => entry.takeId === takeId)) {
            midiBatches[note] = entries;
          }
        }
      });
    }
    const map = {
      transientStep: this.transientStep,
      manualTransients: this.manualTransients.slice(),
      suppressedTransients: this.suppressedTransients.slice(),
      chunkKeys: { ...this.chunkKeys },
      chunkMidi: { ...this.chunkMidi },
      chunkBatches,
      midiBatches,
      sliceReverb: { ...this.sliceReverb },
      sliceFilter: { ...this.sliceFilter },
      sliceTags: cloneTagMap(this.sliceTags),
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
    const bpm = Number(this.sampleRecordingBpm);
    if (Number.isFinite(bpm) && bpm > 0) {
      map.bpm = bpm;
    }
    return map;
  },
  applyMap(map) {
    if (!map) {
      return;
    }
    const mappedBpm = Number(map.bpm);
    this.sampleRecordingBpm =
      Number.isFinite(mappedBpm) && mappedBpm > 0
        ? mappedBpm
        : this.sampleRecordingBpm;
    this.transientStep = Math.min(
      3,
      Math.max(1, Number(map.transientStep) || 1)
    );
    // Apply map fields before splitOnTransients so a fresh buffer does not
    // rebuild from an empty in-memory map.
    this.manualTransients = Array.isArray(map.manualTransients)
      ? map.manualTransients.map(Number).filter((n) => Number.isFinite(n))
      : [];
    this.suppressedTransients = Array.isArray(map.suppressedTransients)
      ? map.suppressedTransients.map(Number).filter((n) => Number.isFinite(n))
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
    this.sliceTags = readTagMap(map.sliceTags);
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
    SampleRecordings.stash();
  },

  syncBpmUi() {
    const input = document.getElementById("sampleBpm");
    const reset = document.getElementById("sampleBpmReset");
    if (!input) {
      return;
    }
    const item = SampleRecordings.items.find(
      (entry) => String(entry.id) === String(SampleRecordings.selectedId)
    );
    const bpm =
      Number(this.sampleRecordingBpm) > 0
        ? Number(this.sampleRecordingBpm)
        : SampleRecordings.sampleRecordingWorkingBpm?.(item);
    const original = SampleRecordings.sampleRecordingOriginalBpm?.(item);
    const formatBpm = (value) =>
      Number.isInteger(value)
        ? String(value)
        : String(Math.round(value * 10) / 10);
    const available = Boolean(this.buffer) && Number(bpm) > 0;
    const busy = Boolean(SampleRecordings.bpmBusy);
    input.disabled = !available || busy;
    if (reset) {
      const originalLabel = Number(original) > 0 ? formatBpm(original) : null;
      reset.textContent = originalLabel
        ? `original (${originalLabel}bpm)`
        : "original";
      reset.title = originalLabel
        ? `Reset to original tempo (${originalLabel} BPM)`
        : "Reset to original tempo";
      reset.disabled =
        !available ||
        busy ||
        !(Number(original) > 0) ||
        Math.abs(Number(bpm) - Number(original)) < 0.05;
    }
    if (!available) {
      input.value = "";
      return;
    }
    if (document.activeElement === input && !busy) {
      return;
    }
    input.value = formatBpm(Number(bpm));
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
      // New AudioBuffer identity — refresh detection only.
      // Never wipe manualTransients / keys / tags here: applyMap restores
      // the saved map right after a sample switch, and clearing first was
      // destroying slices (and could stash an empty map over a good one).
      this.transientCandidates = findTransientCandidates(this.buffer);
      this.transientBuffer = this.buffer;
      this.selectedChunk = null;
      this.selectedTransient = null;
      this.selectedPitch = null;
      this.dragTransient = null;
      this.resetView?.();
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
    // Keep sliceTags even if a start is temporarily off-grid (sensitivity /
    // chop edits) so Search still lists them; remove only on explicit delete.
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
    if (SampleRecordings.selectedId) {
      SlicePack.refreshEnds(SampleRecordings.selectedId);
      this.pullFromSlicePack();
    }
    this.syncBatchUi?.();
    this.draw();
    this.storeMap();
  },
};
