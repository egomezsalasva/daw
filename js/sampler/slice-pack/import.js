import { SampleRecordings } from "../sample-recordings/index.js";
import { Sampler } from "../editor/core.js";
import {
  batchEntriesFromBinding,
  normalizeBatchEntries,
} from "../editor/batch-entries.js";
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
    const takeId = String(sampleRecordingId);
    Object.entries(map?.chunkBatches || {}).forEach(([letter, starts]) => {
      const key = String(letter || "").toLowerCase();
      const entries = normalizeBatchEntries(starts, takeId);
      if (!key || key.length !== 1 || entries.length < 2 || this.keys[key]) {
        return;
      }
      entries.forEach((entry) => {
        if (entry.takeId === takeId) {
          batchStarts.add(entry.start);
        }
      });
      const first = entries[0];
      this.keys[key] = this.attachFilter(
        {
          takeId: first.takeId,
          start: first.start,
          end: first.takeId === takeId ? endOf(first.start) : first.start,
          entries,
          starts: entries
            .filter((entry) => entry.takeId === first.takeId)
            .map((entry) => entry.start),
          random: true,
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[first.start]),
        },
        map,
        first.start
      );
    });
    Object.entries(map?.midiBatches || {}).forEach(([note, starts]) => {
      const key = String(Number(note));
      const entries = normalizeBatchEntries(starts, takeId);
      if (
        !Number.isFinite(Number(note)) ||
        entries.length < 2 ||
        this.midi[key]
      ) {
        return;
      }
      entries.forEach((entry) => {
        if (entry.takeId === takeId) {
          batchStarts.add(entry.start);
        }
      });
      const first = entries[0];
      this.midi[key] = this.attachFilter(
        {
          takeId: first.takeId,
          start: first.start,
          end: first.takeId === takeId ? endOf(first.start) : first.start,
          entries,
          starts: entries
            .filter((entry) => entry.takeId === first.takeId)
            .map((entry) => entry.start),
          random: true,
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[first.start]),
        },
        map,
        first.start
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
    const pruneRandom = (map, key, binding) => {
      if (!binding?.random) {
        return false;
      }
      const entries = batchEntriesFromBinding(binding);
      const next = entries.filter(
        (entry) =>
          !(String(entry.takeId) === id && Number(entry.start) === sample)
      );
      if (next.length === entries.length) {
        return false;
      }
      if (next.length < 2) {
        delete map[key];
      } else {
        binding.entries = next;
        binding.takeId = next[0].takeId;
        binding.sampleRecordingId = next[0].takeId;
        binding.start = next[0].start;
        binding.starts = next
          .filter((entry) => entry.takeId === next[0].takeId)
          .map((entry) => entry.start);
        binding.random = true;
        const item = SampleRecordings.items.find(
          (row) => String(row.id) === next[0].takeId
        );
        if (item && SampleRecordings.selectedId === next[0].takeId) {
          const range = Sampler.sliceRanges?.().find(
            (row) => row.start === next[0].start
          );
          if (range) {
            binding.end = range.end;
          }
        }
      }
      return true;
    };
    Object.keys(this.keys).forEach((letter) => {
      const binding = this.keys[letter];
      if (pruneRandom(this.keys, letter, binding)) {
        changed = true;
        return;
      }
      if (binding.takeId === id && binding.start === sample) {
        delete this.keys[letter];
        changed = true;
      }
    });
    Object.keys(this.midi).forEach((note) => {
      const binding = this.midi[note];
      if (pruneRandom(this.midi, note, binding)) {
        changed = true;
        return;
      }
      if (binding.takeId === id && binding.start === sample) {
        delete this.midi[note];
        changed = true;
      }
    });
    if (changed) {
      Sampler.pullFromSlicePack();
      if (Sampler.batchOpen || Sampler.batchStarts?.length) {
        Sampler.batchStarts = normalizeBatchEntries(
          Sampler.batchStarts,
          SampleRecordings.selectedId
        ).filter(
          (entry) =>
            !(String(entry.takeId) === id && Number(entry.start) === sample)
        );
        Sampler.syncBatchUi?.();
      }
    }
  },
};
