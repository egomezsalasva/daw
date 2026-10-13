import { SampleRecordings } from "../sample-recordings/index.js";
import { Sampler } from "../editor/core.js";
import { playbackApi } from "../editor/playback.js";
import {
  isDefaultFilter,
  normalizeFilter,
  readFilterMap,
} from "../editor/filter-map.js";
import { clampReverb, readReverbMap } from "../editor/reverb-map.js";

export const slicePackIoApi = {
  play(letter) {
    const binding = this.get(letter);
    if (!binding) {
      return false;
    }
    const pick = Sampler.pickBatchEntry?.(binding) || {
      takeId: String(binding.takeId || ""),
      start: Number(binding.start) || 0,
    };
    const item = SampleRecordings.items.find(
      (entry) => String(entry.id) === String(pick.takeId || binding.takeId)
    );
    if (!item?.buffer) {
      return false;
    }
    return playbackApi.playBinding.call(Sampler, item, binding);
  },

  apply(data) {
    this.name = data?.name || "";
    this.keys = {};
    this.midi = {};
    Object.entries(data?.keys || {}).forEach(([letter, binding]) => {
      if (letter.length !== 1 || !binding) {
        return;
      }
      this.keys[letter.toLowerCase()] = this.bindingShape({
        takeId: String(binding.takeId),
        start: Number(binding.start),
        end: Number(binding.end),
        starts: binding.starts,
        entries: binding.entries,
        random: Boolean(binding.random),
        semitone: Number(binding.semitone) || 0,
        pitched: Boolean(binding.pitched) || Number(binding.semitone) !== 0,
        reverb: clampReverb(binding.reverb),
        filterLow: binding.filterLow,
        filterHigh: binding.filterHigh,
      });
    });
    Object.entries(data?.midi || {}).forEach(([note, binding]) => {
      const key = String(Number(note));
      if (!Number.isFinite(Number(note)) || !binding) {
        return;
      }
      this.midi[key] = this.bindingShape({
        takeId: String(binding.takeId),
        start: Number(binding.start),
        end: Number(binding.end),
        starts: binding.starts,
        entries: binding.entries,
        random: Boolean(binding.random),
        semitone: Number(binding.semitone) || 0,
        pitched: Boolean(binding.pitched) || Number(binding.semitone) !== 0,
        reverb: clampReverb(binding.reverb),
        filterLow: binding.filterLow,
        filterHigh: binding.filterHigh,
      });
    });
    this.applyMaps(data?.maps);
    [...Object.values(this.keys), ...Object.values(this.midi)].forEach(
      (binding) => {
        const item = SampleRecordings.items.find(
          (entry) => entry.id === binding.takeId
        );
        if (!item) {
          return;
        }
        item.map = item.map || {};
        if (binding.reverb > 0) {
          item.map.sliceReverb = {
            ...(item.map.sliceReverb || {}),
            [binding.start]: clampReverb(binding.reverb),
          };
        }
        if (binding.filterLow != null || binding.filterHigh != null) {
          const filter = normalizeFilter(binding.filterLow, binding.filterHigh);
          if (!isDefaultFilter(filter.low, filter.high)) {
            item.map.sliceFilter = {
              ...(item.map.sliceFilter || {}),
              [binding.start]: filter,
            };
          }
        }
      }
    );
    const current = SampleRecordings.items.find(
      (item) => item.id === SampleRecordings.selectedId
    );
    if (current?.map) {
      Sampler.applyMap(current.map);
    }
    Sampler.pullFromSlicePack();
  },

  snapshotMaps() {
    SampleRecordings.stash();
    const maps = {};
    SampleRecordings.items.forEach((item) => {
      const map = item.map || {};
      maps[item.id] = {
        transientStep: Number(map.transientStep) || 1,
        manualTransients: Array.isArray(map.manualTransients)
          ? map.manualTransients.map(Number)
          : [],
        suppressedTransients: Array.isArray(map.suppressedTransients)
          ? map.suppressedTransients.map(Number)
          : [],
        sliceReverb: readReverbMap(map.sliceReverb),
        sliceFilter: readFilterMap(map.sliceFilter),
      };
    });
    return maps;
  },

  applyMaps(maps) {
    if (!maps || typeof maps !== "object") {
      return;
    }
    SampleRecordings.items.forEach((item) => {
      const snap = maps[item.id] || maps[String(item.id)];
      if (!snap) {
        return;
      }
      item.map = {
        ...(item.map || {}),
        transientStep: Math.min(
          3,
          Math.max(1, Number(snap.transientStep) || 1)
        ),
        manualTransients: Array.isArray(snap.manualTransients)
          ? snap.manualTransients.map(Number)
          : [],
        suppressedTransients: Array.isArray(snap.suppressedTransients)
          ? snap.suppressedTransients.map(Number)
          : [],
        sliceReverb: readReverbMap(snap.sliceReverb),
        sliceFilter: readFilterMap(snap.sliceFilter),
      };
      window.daw?.sampleRecordings?.saveMeta({
        id: item.id,
        map: item.map,
      });
    });
  },

  reset() {
    this.closeReset();
    this.keys = {};
    this.midi = {};
    this.name = "";
    Sampler.selectedPitch = null;
    Sampler.batchStarts = [];
    Sampler.batchLetter = null;
    Sampler.batchMidi = null;
    SampleRecordings.items.forEach((item) => {
      if (!item.map) {
        return;
      }
      item.map.chunkKeys = {};
      item.map.pitchKeys = {};
      item.map.chunkMidi = {};
      item.map.pitchMidi = {};
      item.map.chunkBatches = {};
      item.map.midiBatches = {};
      item.map.sliceReverb = {};
      item.map.sliceFilter = {};
      window.daw?.sampleRecordings?.saveMeta({
        id: item.id,
        map: item.map,
      });
    });
    Sampler.pullFromSlicePack();
    Sampler.storeMap();
    Sampler.syncBatchUi?.();
  },
};
