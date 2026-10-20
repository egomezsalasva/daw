import { samplerDrop, waveformCanvas } from "./dom.js";

export const viewApi = {
  resetView() {
    this.viewStart = 0;
    this.viewEnd = null;
    this.cachedPeaks = null;
  },
  viewRange() {
    if (!this.buffer) {
      return { start: 0, end: 1 };
    }
    return {
      start: this.viewStart,
      end: this.viewEnd == null ? this.buffer.length : this.viewEnd,
    };
  },
  sampleAtRatio(ratio) {
    const { start, end } = this.viewRange();
    return start + ratio * (end - start);
  },
  xOfSample(sample, width) {
    const { start, end } = this.viewRange();
    return ((sample - start) / Math.max(1, end - start)) * width;
  },
  minViewSpan() {
    if (!this.buffer) {
      return 1;
    }
    return Math.max(256, Math.floor(this.buffer.sampleRate * 0.05));
  },

  /**
   * Zoom so the selected slice fills ~25% of the view and is centered.
   * Used when navigating to a key/batch/search slice.
   */
  focusSlice(start) {
    if (!this.buffer) {
      return;
    }
    const sample = Number(start);
    if (!Number.isFinite(sample)) {
      return;
    }
    const range =
      this.rangeForStart?.(sample) ||
      this.sliceRanges?.()?.find(
        (entry) => sample >= entry.start && sample < entry.end
      ) ||
      null;
    const sliceStart = Math.max(
      0,
      range ? range.start : Math.min(this.buffer.length - 1, sample)
    );
    const sliceEnd = range
      ? range.end
      : Math.min(
          this.buffer.length,
          sliceStart + Math.floor(this.buffer.sampleRate * 0.2)
        );
    const sliceLen = Math.max(1, sliceEnd - sliceStart);
    const mid = sliceStart + sliceLen / 2;
    // Slice width ≈ 25% of the viewport → span ≈ 4× slice length.
    const targetSpan = Math.min(
      this.buffer.length,
      Math.max(this.minViewSpan(), Math.floor(sliceLen * 4))
    );
    let nextStart = mid - targetSpan / 2;
    let nextEnd = mid + targetSpan / 2;
    if (nextStart < 0) {
      nextEnd -= nextStart;
      nextStart = 0;
    }
    if (nextEnd > this.buffer.length) {
      nextStart -= nextEnd - this.buffer.length;
      nextEnd = this.buffer.length;
      nextStart = Math.max(0, nextStart);
    }
    this.viewStart = Math.floor(nextStart);
    this.viewEnd =
      nextEnd >= this.buffer.length - 1 ? null : Math.ceil(nextEnd);
    this.cachedPeaks = null;
  },

  zoomAt(anchorRatio, factor) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const { start, end } = this.viewRange();
    const span = end - start;
    const anchor = start + anchorRatio * span;
    const nextSpan = Math.min(
      this.buffer.length,
      Math.max(this.minViewSpan(), span / factor)
    );
    let nextStart = anchor - anchorRatio * nextSpan;
    let nextEnd = nextStart + nextSpan;
    if (nextStart < 0) {
      nextEnd -= nextStart;
      nextStart = 0;
    }
    if (nextEnd > this.buffer.length) {
      nextStart -= nextEnd - this.buffer.length;
      nextEnd = this.buffer.length;
      nextStart = Math.max(0, nextStart);
    }
    this.viewStart = Math.floor(nextStart);
    this.viewEnd =
      nextEnd >= this.buffer.length - 1 ? null : Math.ceil(nextEnd);
    this.cachedPeaks = null;
    this.draw();
    this.syncChunkButtons();
  },
  panBy(pixels) {
    if (!this.buffer || this.viewEnd == null) {
      return;
    }
    const width = waveformCanvas.getBoundingClientRect().width;
    if (width <= 0) {
      return;
    }
    const { start, end } = this.viewRange();
    const shift = (pixels / width) * (end - start);
    let nextStart = start + shift;
    let nextEnd = end + shift;
    if (nextStart < 0) {
      nextEnd -= nextStart;
      nextStart = 0;
    }
    if (nextEnd > this.buffer.length) {
      nextStart -= nextEnd - this.buffer.length;
      nextEnd = this.buffer.length;
    }
    this.viewStart = Math.floor(Math.max(0, nextStart));
    this.viewEnd =
      nextEnd >= this.buffer.length - 1 ? null : Math.ceil(nextEnd);
    this.cachedPeaks = null;
    this.draw();
    this.syncChunkButtons();
  },
};
