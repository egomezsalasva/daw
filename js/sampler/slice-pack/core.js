import { Sampler } from "../editor/core.js";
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
    return (
      Object.keys(this.keys).find((letter) => {
        const binding = this.keys[letter];
        if (
          binding.takeId !== String(takeId) ||
          binding.semitone !== semitone ||
          Boolean(binding.pitched) !== Boolean(pitched)
        ) {
          return false;
        }
        if (binding.random && Array.isArray(binding.starts)) {
          return binding.starts.map(Number).includes(sample);
        }
        return binding.start === sample;
      }) || null
    );
  },

  midiFor(takeId, start, semitone, pitched) {
    const sample = Number(start);
    const found = Object.keys(this.midi).find((note) => {
      const binding = this.midi[note];
      if (
        binding.takeId !== String(takeId) ||
        binding.semitone !== semitone ||
        Boolean(binding.pitched) !== Boolean(pitched)
      ) {
        return false;
      }
      if (binding.random && Array.isArray(binding.starts)) {
        return binding.starts.map(Number).includes(sample);
      }
      return binding.start === sample;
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
    const starts = Array.isArray(binding.starts)
      ? [
          ...new Set(
            binding.starts.map(Number).filter((value) => Number.isFinite(value))
          ),
        ].sort((left, right) => left - right)
      : [];
    if (binding.random && starts.length > 1) {
      shape.random = true;
      shape.starts = starts;
      shape.start = starts[0];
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
