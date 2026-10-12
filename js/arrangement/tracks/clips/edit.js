import {
  detectKey,
  formatKeyResult,
  semitonesFromRate,
  transposeKeyResult,
} from "../../../shared/key-detect.js";
import { Transport } from "../../transport.js";

export const clipsEditApi = {
  /** Average playback rate of the clip as heard on the timeline. */
  clipPlaybackRate(clip) {
    if (!clip?.buffer) {
      return 1;
    }
    const srcSec = Math.max(0.001, Number(clip.duration) || 0);
    const beats = Math.max(0.001, this.clipBeats(clip));
    const destSec = beats * (60 / Math.max(1, Transport.bpm));
    const rate = srcSec / destSec;
    return Number.isFinite(rate) && rate > 0 ? rate : clip.rate || 1;
  },

  detectClipKey(trackId, clipId) {
    const clip = this.findClip(trackId, clipId);
    const menu = this.clipMenu;
    const keyButton = menu?.querySelector('[data-action="detect-key"]');
    if (!clip?.buffer) {
      if (keyButton) {
        keyButton.textContent = "No audio";
      }
      window.setTimeout(() => this.hideClipMenu(), 700);
      return;
    }
    if (keyButton) {
      keyButton.textContent = "Detecting…";
      keyButton.disabled = true;
    }
    window.setTimeout(() => {
      const sampleRate = clip.buffer.sampleRate;
      const start = Math.max(
        0,
        Math.floor((Number(clip.offset) || 0) * sampleRate)
      );
      const end = Math.min(
        clip.buffer.length,
        Math.ceil(
          (Number(clip.offset) || 0) * sampleRate +
            Math.max(0, Number(clip.duration) || 0) * sampleRate
        )
      );
      const source = detectKey(clip.buffer, start, end);
      const playRate = this.clipPlaybackRate(clip);
      const shift = semitonesFromRate(playRate);
      const result = transposeKeyResult(source, shift);
      let detail = formatKeyResult(result);
      if (result?.sourceLabel && shift) {
        detail = `${result.label} · from ${result.sourceLabel} @ ×${playRate.toFixed(2)}`;
      }
      if (result?.label) {
        clip.detectedKey = result.label;
        clip.detectedKeyDetail = detail;
      }
      if (keyButton) {
        keyButton.disabled = false;
        keyButton.textContent = result?.label
          ? `Key: ${result.label}`
          : "Detect key";
        keyButton.title = detail;
      }
      const el = this.clipEl(trackId, clipId);
      if (el && result?.label) {
        el.title = detail;
      }
      window.setTimeout(() => this.hideClipMenu(), result?.label ? 1000 : 0);
    }, 0);
  },

  addClip(trackId, buffer, startBeat, options = {}) {
    if (!options.skipHistory) {
      this.pushHistory();
    }
    const id = `c${this.nextClip}`;
    this.nextClip += 1;
    const offset = Number.isFinite(options.offset)
      ? Math.max(0, options.offset)
      : 0;
    const duration = Number.isFinite(options.duration)
      ? Math.min(buffer.duration, Math.max(0.05, options.duration))
      : buffer.duration;
    const rate =
      Number.isFinite(options.rate) && options.rate > 0 ? options.rate : 1;
    const z = Number.isFinite(options.z) ? options.z : this.nextClipZ(trackId);
    const clip = {
      id,
      buffer,
      startBeat,
      offset,
      duration,
      rate,
      z,
      warps: [],
    };
    this.prepareClipTransients(clip);
    this.clips[trackId].push(clip);
    this.mountClipEl(trackId, clip);
    this.layoutClips();
    this.selectClip(trackId, id);
    requestAnimationFrame(() => this.redrawClip(trackId, id));
  },

  removeSelected() {
    if (!this.selected || this.selectedClipIds.length === 0) {
      return;
    }
    this.pushHistory();
    const trackId = this.selected.trackId;
    const ids = new Set(this.selectedClipIds.map(String));
    this.clips[trackId] = (this.clips[trackId] || []).filter(
      (clip) => !ids.has(String(clip.id))
    );
    const { lane } = this.els(trackId);
    ids.forEach((clipId) => {
      lane?.querySelector(`.track-clip[data-clip="${clipId}"]`)?.remove();
    });
    this.selected = null;
    this.selectedClipIds = [];
    this.selectionAnchorId = null;
    this.syncTransientSlider();
    if (Transport.state === "playing") {
      this.startPlayback();
    }
  },
};
