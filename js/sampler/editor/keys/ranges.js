import {
  filterTransients,
  findTransientCandidates,
} from "../../../shared/audio.js";
import { samplerDrop } from "../dom.js";

export const keysRangesApi = {
  sliceRanges() {
    if (!this.buffer) {
      return [];
    }
    const starts = (this.transients.length > 0 ? this.transients : [0])
      .map((sample) => this.markerSample(sample))
      .sort((left, right) => left - right);
    const ranges = [];
    for (let i = 0; i < starts.length; i += 1) {
      ranges.push({
        start: starts[i],
        end: i + 1 < starts.length ? starts[i + 1] : this.buffer.length,
      });
    }
    return ranges;
  },

  rangesFromMap(buffer, map) {
    if (!buffer) {
      return [];
    }
    const skipped = new Set((map?.suppressedTransients || []).map(Number));
    const starts = new Set([0]);
    filterTransients(
      findTransientCandidates(buffer),
      Math.min(3, Math.max(1, Number(map?.transientStep) || 1))
    ).forEach((sample) => {
      if (!skipped.has(sample) && sample > 0) {
        starts.add(sample);
      }
    });
    (map?.manualTransients || []).forEach((sample) => {
      const value = Number(sample);
      if (value > 0) {
        starts.add(value);
      }
    });
    const list = [...starts].sort((left, right) => left - right);
    return list.map((start, index) => ({
      start,
      end: index + 1 < list.length ? list[index + 1] : buffer.length,
    }));
  },

  rangeForStart(start) {
    return this.sliceRanges().find((range) => range.start === start) || null;
  },

  selectChunkAt(ratio) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const sample = Math.max(
      0,
      Math.min(this.buffer.length - 1, this.sampleAtRatio(ratio))
    );
    const range = this.sliceRanges().find(
      (entry) => sample >= entry.start && sample < entry.end
    );
    if (!range) {
      return;
    }
    this.selectedTransient = null;
    this.selectedPitch = null;
    this.selectedChunk =
      this.selectedChunk === range.start ? null : range.start;
    this.syncSlices();
    this.syncPitchKeys();
    this.draw();
  },
};
