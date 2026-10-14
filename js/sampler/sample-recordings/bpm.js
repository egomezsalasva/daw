import { resampleBuffer } from "../../shared/audio.js";
import { formatSeconds } from "../../shared/util.js";
import { Sampler } from "../editor/core.js";
import { samplerTime } from "../editor/dom.js";
import { SlicePack } from "../slice-pack/index.js";

export const bpmApi = {
  /** Source tempo from sample recording meta (unchanged by sampler retargets). */
  sampleRecordingOriginalBpm(item) {
    if (!item) {
      return null;
    }
    const meta = Number(item.meta?.bpm ?? item.meta?.tempo);
    return Number.isFinite(meta) && meta > 0 ? meta : null;
  },

  /** Working tempo for the loaded buffer (map), falling back to source meta. */
  sampleRecordingWorkingBpm(item) {
    if (!item) {
      return null;
    }
    const mapped = Number(item.map?.bpm);
    if (Number.isFinite(mapped) && mapped > 0) {
      return mapped;
    }
    return this.sampleRecordingOriginalBpm(item);
  },

  async resetSampleRecordingBpm(sampleRecordingId) {
    const item = this.items.find(
      (entry) => String(entry.id) === String(sampleRecordingId)
    );
    const original = this.sampleRecordingOriginalBpm(item);
    if (!original) {
      return false;
    }
    return this.setSampleRecordingBpm(sampleRecordingId, original);
  },

  scaleSampleIndex(sample, ratio, maxSample) {
    const next = Math.round(Number(sample) * ratio);
    if (!Number.isFinite(next)) {
      return 0;
    }
    return Math.max(0, Math.min(maxSample, next));
  },

  scaleSampleList(list, ratio, maxSample) {
    if (!Array.isArray(list)) {
      return [];
    }
    return [
      ...new Set(
        list
          .map((sample) => this.scaleSampleIndex(sample, ratio, maxSample))
          .filter((sample) => Number.isFinite(sample))
      ),
    ].sort((left, right) => left - right);
  },

  /** Scale batch lists that may be numbers or `{ takeId, start }` entries. */
  scaleBatchEntries(list, ratio, maxSample, takeId) {
    if (!Array.isArray(list)) {
      return [];
    }
    const id = String(takeId || "");
    return list.map((item) => {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const entryTake = String(item.takeId ?? item.sampleRecordingId ?? "");
        if (entryTake && entryTake !== id) {
          return { takeId: entryTake, start: Number(item.start) };
        }
        return {
          takeId: entryTake || id,
          start: this.scaleSampleIndex(item.start, ratio, maxSample),
        };
      }
      return this.scaleSampleIndex(item, ratio, maxSample);
    });
  },

  scaleSampleKeyedMap(map, ratio, maxSample) {
    const next = {};
    Object.entries(map || {}).forEach(([key, value]) => {
      const scaled = this.scaleSampleIndex(key, ratio, maxSample);
      next[String(scaled)] = value;
    });
    return next;
  },

  scaleSampleRecordingMap(map, ratio, maxSample, takeId = null) {
    const source = map && typeof map === "object" ? map : {};
    const pitchKeys = {};
    Object.entries(source.pitchKeys || {}).forEach(([letter, binding]) => {
      if (!binding) {
        return;
      }
      pitchKeys[letter] = {
        ...binding,
        start: this.scaleSampleIndex(binding.start, ratio, maxSample),
      };
    });
    const pitchMidi = {};
    Object.entries(source.pitchMidi || {}).forEach(([note, binding]) => {
      if (!binding) {
        return;
      }
      pitchMidi[note] = {
        ...binding,
        start: this.scaleSampleIndex(binding.start, ratio, maxSample),
      };
    });
    const chunkBatches = {};
    Object.entries(source.chunkBatches || {}).forEach(([letter, starts]) => {
      chunkBatches[letter] = this.scaleBatchEntries(
        starts,
        ratio,
        maxSample,
        takeId
      );
    });
    const midiBatches = {};
    Object.entries(source.midiBatches || {}).forEach(([note, starts]) => {
      midiBatches[note] = this.scaleBatchEntries(
        starts,
        ratio,
        maxSample,
        takeId
      );
    });
    return {
      ...source,
      manualTransients: this.scaleSampleList(
        source.manualTransients,
        ratio,
        maxSample
      ),
      suppressedTransients: this.scaleSampleList(
        source.suppressedTransients,
        ratio,
        maxSample
      ),
      chunkKeys: this.scaleSampleKeyedMap(source.chunkKeys, ratio, maxSample),
      chunkMidi: this.scaleSampleKeyedMap(source.chunkMidi, ratio, maxSample),
      sliceReverb: this.scaleSampleKeyedMap(
        source.sliceReverb,
        ratio,
        maxSample
      ),
      sliceFilter: this.scaleSampleKeyedMap(
        source.sliceFilter,
        ratio,
        maxSample
      ),
      sliceTags: this.scaleSampleKeyedMap(source.sliceTags, ratio, maxSample),
      pitchKeys,
      pitchMidi,
      chunkBatches,
      midiBatches,
    };
  },

  /**
   * Retarget the loaded sample to a new BPM from the Sampler tab.
   * Source meta tempo is left unchanged; working BPM is stored on the map.
   */
  async setSampleRecordingBpm(sampleRecordingId, nextBpm) {
    if (this.bpmBusy) {
      return false;
    }
    const item = this.items.find(
      (entry) => String(entry.id) === String(sampleRecordingId)
    );
    if (!item?.buffer) {
      return false;
    }
    const oldBpm = this.sampleRecordingWorkingBpm(item);
    const newBpm = Number(nextBpm);
    if (!Number.isFinite(oldBpm) || oldBpm <= 0) {
      return false;
    }
    if (!Number.isFinite(newBpm) || newBpm < 20 || newBpm > 400) {
      Sampler.syncBpmUi?.();
      return false;
    }
    if (Math.abs(oldBpm - newBpm) < 0.05) {
      Sampler.syncBpmUi?.();
      return false;
    }

    const selected = String(this.selectedId) === String(item.id);
    if (selected) {
      this.stash();
    }
    const map = item.map || {};
    const playRate = newBpm / oldBpm;
    const sampleRatio = oldBpm / newBpm;

    this.bpmBusy = true;
    Sampler.syncBpmUi?.();

    try {
      const newBuffer = await resampleBuffer(item.buffer, playRate);
      const maxSample = Math.max(0, newBuffer.length - 1);
      const scaledMap = this.scaleSampleRecordingMap(
        map,
        sampleRatio,
        maxSample,
        item.id
      );
      const rounded =
        Math.abs(newBpm - Math.round(newBpm)) < 0.05
          ? Math.round(newBpm)
          : Math.round(newBpm * 10) / 10;
      scaledMap.bpm = rounded;

      item.buffer = newBuffer;
      item.duration = newBuffer.duration;
      item.peaks = null;
      item.map = scaledMap;
      // Keep item.meta.bpm as the original source tempo.

      if (selected) {
        Sampler.stopPlayback();
        Sampler.buffer = newBuffer;
        Sampler.sampleRecordingBpm = rounded;
        Sampler.cachedPeaks = null;
        Sampler.previewPeaks = null;
        Sampler.preferSample = true;
        samplerTime.textContent = formatSeconds(item.duration);
        Sampler.showRecorded();
      }
      SlicePack.importSampleRecording(item.id, scaledMap, newBuffer);
      this.persist(item);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    } finally {
      this.bpmBusy = false;
      Sampler.syncBpmUi?.();
      this.syncMetaPanel();
    }
  },
};
