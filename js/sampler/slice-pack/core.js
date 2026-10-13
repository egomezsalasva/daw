import { Sampler } from "../editor/core.js";
import {
  batchEntriesFromBinding,
  normalizeBatchEntries,
} from "../editor/batch-entries.js";
import { isDefaultFilter, normalizeFilter } from "../editor/filter-map.js";
import { clampReverb } from "../editor/reverb-map.js";

export const SlicePack = {
  name: "",
  keys: {},
  /** @type {Record<string, object>} MIDI note number → binding */
  midi: {},
  pendingRemoveName: null,
};

export const slicePackCoreApi = {
  get(letter) {
    return this.keys[letter] || null;
  },

  getMidi(note) {
    return this.midi[String(note)] || null;
  },

  letterFor(takeId, start, semitone, pitched) {
    const sample = Number(start);
    const id = String(takeId);
    return (
      Object.keys(this.keys).find((letter) => {
        const binding = this.keys[letter];
        if (
          binding.semitone !== semitone ||
          Boolean(binding.pitched) !== Boolean(pitched)
        ) {
          return false;
        }
        const entries = batchEntriesFromBinding(binding);
        if (binding.random && entries.length > 1) {
          return entries.some(
            (entry) => entry.takeId === id && entry.start === sample
          );
        }
        return binding.takeId === id && binding.start === sample;
      }) || null
    );
  },

  midiFor(takeId, start, semitone, pitched) {
    const sample = Number(start);
    const id = String(takeId);
    const found = Object.keys(this.midi).find((note) => {
      const binding = this.midi[note];
      if (
        binding.semitone !== semitone ||
        Boolean(binding.pitched) !== Boolean(pitched)
      ) {
        return false;
      }
      const entries = batchEntriesFromBinding(binding);
      if (binding.random && entries.length > 1) {
        return entries.some(
          (entry) => entry.takeId === id && entry.start === sample
        );
      }
      return binding.takeId === id && binding.start === sample;
    });
    return found == null ? null : Number(found);
  },

  bindingShape(binding) {
    const sampleRecordingId = String(
      binding.sampleRecordingId ?? binding.takeId
    );
    const shape = {
      sampleRecordingId,
      // Legacy alias for older pack JSON / callers.
      takeId: sampleRecordingId,
      start: Number(binding.start),
      end: Number(binding.end),
      semitone: Number(binding.semitone) || 0,
      pitched: Boolean(binding.pitched),
      reverb: clampReverb(binding.reverb),
    };
    if (binding.filterLow != null || binding.filterHigh != null) {
      const filter = normalizeFilter(binding.filterLow, binding.filterHigh);
      if (!isDefaultFilter(filter.low, filter.high)) {
        shape.filterLow = filter.low;
        shape.filterHigh = filter.high;
      }
    }
    const entries = normalizeBatchEntries(
      Array.isArray(binding.entries) && binding.entries.length
        ? binding.entries
        : binding.random && Array.isArray(binding.starts)
          ? binding.starts
          : [],
      sampleRecordingId
    );
    if (binding.random && entries.length > 1) {
      shape.random = true;
      shape.entries = entries;
      shape.starts = entries
        .filter((entry) => entry.takeId === entries[0].takeId)
        .map((entry) => entry.start);
      shape.takeId = entries[0].takeId;
      shape.sampleRecordingId = entries[0].takeId;
      shape.start = entries[0].start;
    }
    return shape;
  },

  assign(letter, binding) {
    this.keys[letter] = this.bindingShape(binding);
    Sampler.pullFromSlicePack();
  },

  assignMidi(note, binding) {
    this.midi[String(note)] = this.bindingShape(binding);
    Sampler.pullFromSlicePack();
  },
};
