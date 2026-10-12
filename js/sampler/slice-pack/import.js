import { SampleRecordings } from "../sample-recordings/index.js";
import { Sampler } from "../editor/core.js";
import { isDefaultFilter, normalizeFilter } from "../editor/filter-map.js";
import { clampReverb } from "../editor/reverb-map.js";

export const slicePackImportApi = {
  attachFilter(binding, map, sample) {
    const stored =
      map?.sliceFilter?.[sample] || map?.sliceFilter?.[String(sample)];
    if (!stored) {
      return binding;
    }
    const filter = normalizeFilter(stored.low, stored.high);
    if (!isDefaultFilter(filter.low, filter.high)) {
      binding.filterLow = filter.low;
      binding.filterHigh = filter.high;
    }
    return binding;
  },

  importSampleRecording(sampleRecordingId, map, buffer) {
    const ranges = buffer
      ? Sampler.rangesFromMap(buffer, map)
      : Sampler.sliceRanges();
    const endOf = (start) =>
      ranges.find((range) => range.start === start)?.end ?? start;

    const batchStarts = new Set();
    Object.entries(map?.chunkBatches || {}).forEach(([letter, starts]) => {
      const key = String(letter || "").toLowerCase();
      const list = Array.isArray(starts)
        ? [
            ...new Set(
              starts.map(Number).filter((value) => Number.isFinite(value))
            ),
          ].sort((left, right) => left - right)
        : [];
      if (!key || key.length !== 1 || list.length < 2 || this.keys[key]) {
        return;
      }
      list.forEach((sample) => batchStarts.add(sample));
      this.keys[key] = this.attachFilter(
        {
          takeId: String(sampleRecordingId),
          start: list[0],
          end: endOf(list[0]),
          starts: list,
          random: true,
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[list[0]]),
        },
        map,
        list[0]
      );
    });
    Object.entries(map?.midiBatches || {}).forEach(([note, starts]) => {
      const key = String(Number(note));
      const list = Array.isArray(starts)
        ? [
            ...new Set(
              starts.map(Number).filter((value) => Number.isFinite(value))
            ),
          ].sort((left, right) => left - right)
        : [];
      if (!Number.isFinite(Number(note)) || list.length < 2 || this.midi[key]) {
        return;
      }
      list.forEach((sample) => batchStarts.add(sample));
      this.midi[key] = this.attachFilter(
        {
          takeId: String(sampleRecordingId),
          start: list[0],
          end: endOf(list[0]),
          starts: list,
          random: true,
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[list[0]]),
        },
        map,
        list[0]
      );
    });

    Object.entries(map?.chunkKeys || {}).forEach(([start, letter]) => {
      const key = String(letter || "").toLowerCase();
      const sample = Number(start);
      if (
        !key ||
        key.length !== 1 ||
        this.keys[key] ||
        batchStarts.has(sample)
      ) {
        return;
      }
      this.keys[key] = this.attachFilter(
        {
          takeId: String(sampleRecordingId),
          start: sample,
          end: endOf(sample),
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
    Object.entries(map?.pitchKeys || {}).forEach(([letter, binding]) => {
      const key = String(letter || "").toLowerCase();
      if (!key || key.length !== 1 || this.keys[key] || !binding) {
        return;
      }
      const sample = Number(binding.start);
      this.keys[key] = this.attachFilter(
        {
          takeId: String(sampleRecordingId),
          start: sample,
          end: endOf(sample),
          semitone: Number(binding.semitone) || 0,
          pitched: true,
          reverb: clampReverb(binding.reverb ?? map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
    Object.entries(map?.chunkMidi || {}).forEach(([start, note]) => {
      const key = String(Number(note));
      const sample = Number(start);
      if (
        !Number.isFinite(Number(note)) ||
        this.midi[key] ||
        batchStarts.has(sample)
      ) {
        return;
      }
      this.midi[key] = this.attachFilter(
        {
          takeId: String(sampleRecordingId),
          start: sample,
          end: endOf(sample),
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
    Object.entries(map?.pitchMidi || {}).forEach(([note, binding]) => {
      const key = String(Number(note));
      if (!Number.isFinite(Number(note)) || this.midi[key] || !binding) {
        return;
      }
      const sample = Number(binding.start);
      this.midi[key] = this.attachFilter(
        {
          takeId: String(sampleRecordingId),
          start: sample,
          end: endOf(sample),
          semitone: Number(binding.semitone) || 0,
          pitched: true,
          reverb: clampReverb(binding.reverb ?? map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
  },

  remove(takeId, start, semitone, pitched) {
    const letter = this.letterFor(takeId, start, semitone, pitched);
    if (letter) {
      delete this.keys[letter];
    }
    const note = this.midiFor(takeId, start, semitone, pitched);
    if (note != null) {
      delete this.midi[String(note)];
    }
    if (letter || note != null) {
      Sampler.pullFromSlicePack();
    }
  },

  relocate(takeId, from, to) {
    Object.values(this.keys).forEach((binding) => {
      if (binding.takeId === String(takeId) && binding.start === from) {
        binding.start = to;
      }
    });
    Object.values(this.midi).forEach((binding) => {
      if (binding.takeId === String(takeId) && binding.start === from) {
        binding.start = to;
      }
    });
    this.refreshEnds(takeId);
    Sampler.pullFromSlicePack();
  },

  refreshEnds(takeId) {
    if (SampleRecordings.selectedId !== String(takeId)) {
      return;
    }
    const ranges = Sampler.sliceRanges();
    const update = (binding) => {
      if (binding.takeId !== String(takeId)) {
        return;
      }
      const range = ranges.find((entry) => entry.start === binding.start);
      if (range) {
        binding.end = range.end;
      }
    };
    Object.values(this.keys).forEach(update);
    Object.values(this.midi).forEach(update);
  },

  dropSampleRecording(sampleRecordingId) {
    const id = String(sampleRecordingId);
    Object.keys(this.keys).forEach((letter) => {
      if (this.keys[letter].takeId === id) {
        delete this.keys[letter];
      }
    });
    Object.keys(this.midi).forEach((note) => {
      if (this.midi[note].takeId === id) {
        delete this.midi[note];
      }
    });
  },

  dropStart(takeId, start) {
    const id = String(takeId);
    const sample = Number(start);
    let changed = false;
    Object.keys(this.keys).forEach((letter) => {
      const binding = this.keys[letter];
      if (binding.takeId !== id) {
        return;
      }
      if (binding.random && Array.isArray(binding.starts)) {
        const next = binding.starts
          .map(Number)
          .filter((value) => value !== sample);
        if (next.length === binding.starts.length) {
          return;
        }
        changed = true;
        if (next.length > 1) {
          binding.starts = next;
          binding.start = next[0];
        } else {
          delete this.keys[letter];
        }
        return;
      }
      if (binding.start === sample) {
        delete this.keys[letter];
        changed = true;
      }
    });
    Object.keys(this.midi).forEach((note) => {
      const binding = this.midi[note];
      if (binding.takeId !== id) {
        return;
      }
      if (binding.random && Array.isArray(binding.starts)) {
        const next = binding.starts
          .map(Number)
          .filter((value) => value !== sample);
        if (next.length === binding.starts.length) {
          return;
        }
        changed = true;
        if (next.length > 1) {
          binding.starts = next;
          binding.start = next[0];
        } else {
          delete this.midi[note];
        }
        return;
      }
      if (binding.start === sample) {
        delete this.midi[note];
        changed = true;
      }
    });
    if (changed) {
      Sampler.pullFromSlicePack();
    }
  },
};
