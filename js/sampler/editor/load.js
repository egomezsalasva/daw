import { AUDIO_NAME } from "../../shared/constants.js";
import { SampleRecordings } from "../sample-recordings/index.js";
import { formatSeconds } from "../../shared/util.js";
import {
  samplerDrop,
  samplerHint,
  samplerName,
  samplerRecDot,
  samplerTime,
} from "./dom.js";

export const loadApi = {
  isAudioFile(file) {
    return file.type.startsWith("audio/") || AUDIO_NAME.test(file.name);
  },
  loadBuffer(buffer, name, duration, meta = null, recordedAt = undefined) {
    SampleRecordings.stash();
    this.buffer = buffer;
    this.sampleName = name;
    this.preferSample = true;
    this.previewSamples = null;
    this.previewPeaks = null;
    this.cachedPeaks = null;
    const length = duration ?? buffer.duration;
    samplerTime.textContent = formatSeconds(length);
    const when = recordedAt ?? Date.now();
    const item = SampleRecordings.add({
      buffer,
      name,
      peaks: this.previewPeaks ? this.previewPeaks.slice() : null,
      duration: length,
      meta,
      recordedAt: when,
    });
    this.sampleName = item.name;
    this.showRecorded();
    return item;
  },
  showRecorded() {
    if (this.liveRaf !== null) {
      cancelAnimationFrame(this.liveRaf);
      this.liveRaf = null;
    }
    samplerDrop.classList.remove("is-live", "is-recording");
    samplerDrop.classList.add("has-sample");
    samplerName.textContent = this.sampleName;
    if (!samplerTime.textContent) {
      samplerTime.textContent = this.buffer
        ? formatSeconds(this.buffer.duration)
        : "";
    }
    samplerHint.textContent = "Drop an audio file";
    const status = document.getElementById("sampleStatus");
    if (status) {
      status.textContent = this.sampleName;
    }
    this.syncTransport();
    // Apply the saved map first (includes splitOnTransients). Calling split
    // alone before apply used to wipe map state on a new buffer identity.
    SampleRecordings.applyCurrent();
    if (this.transientBuffer !== this.buffer) {
      this.splitOnTransients();
    }
    this.draw();
  },
  beginCapture() {
    this.stopPlayback();
    this.preferSample = false;
    this.previewSamples = [];
    this.previewPeaks = [];
    this.cachedPeaks = null;
    this.transients = [];
    this.transientCandidates = [];
    this.transientBuffer = null;
    this.selectedChunk = null;
    this.selectedTransient = null;
    this.batchOpen = false;
    this.batchStarts = [];
    this.batchLetter = null;
    this.batchMidi = null;
    this.closeTagSearch?.();
    this.chunkKeys = {};
    this.chunkMidi = {};
    this.sliceReverb = {};
    this.sliceFilter = {};
    this.sliceTags = {};
    this.selectedPitch = null;
    this.pitchKeys = {};
    this.pitchMidi = {};
    this.manualTransients = [];
    this.suppressedTransients = [];
    this.dragTransient = null;
    this.resetView();
    this.syncSlices();
    this.syncPitchKeys();
    this.syncBatchUi?.();
  },
  clear(message) {
    this.buffer = null;
    this.sampleName = "";
    this.sampleRecordingBpm = null;
    this.preferSample = false;
    this.previewSamples = null;
    this.previewPeaks = null;
    this.cachedPeaks = null;
    this.transients = [];
    this.transientCandidates = [];
    this.transientBuffer = null;
    this.selectedChunk = null;
    this.selectedTransient = null;
    this.batchOpen = false;
    this.batchStarts = [];
    this.batchLetter = null;
    this.batchMidi = null;
    this.closeTagSearch?.();
    this.chunkKeys = {};
    this.chunkMidi = {};
    this.sliceReverb = {};
    this.sliceFilter = {};
    this.sliceTags = {};
    this.selectedPitch = null;
    this.pitchKeys = {};
    this.pitchMidi = {};
    this.manualTransients = [];
    this.suppressedTransients = [];
    this.dragTransient = null;
    this.resetView();
    if (!samplerDrop.classList.contains("is-live")) {
      samplerName.textContent = "";
    }
    samplerTime.textContent = "";
    samplerRecDot.hidden = true;
    samplerDrop.classList.remove("has-sample", "is-recording");
    samplerHint.textContent = message;
    const status = document.getElementById("sampleStatus");
    if (status) {
      status.textContent = "No recording yet";
    }
    this.stopPlayback();
    this.syncTransport();
    this.syncSlices();
    this.syncPitchKeys();
    this.syncBatchUi?.();
    this.draw();
  },
  bufferFromPreview() {
    const samples = this.previewSamples;
    if (!samples || samples.length === 0) {
      return null;
    }
    const ctx = this.context();
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(Float32Array.from(samples));
    return buffer;
  },
  async loadFile(file) {
    if (!this.isAudioFile(file)) {
      this.clear("Drop an audio file");
      return;
    }

    const bytes = await file.arrayBuffer();
    await this.loadBytes(bytes, file.name, undefined, {
      title: file.name,
      source: "file",
    });
  },
  async loadBytes(bytes, name, duration, meta = null, recordedAt = undefined) {
    try {
      const buffer = await this.context().decodeAudioData(bytes.slice(0));
      return this.loadBuffer(buffer, name, duration, meta, recordedAt);
    } catch {
      const preview = this.bufferFromPreview();
      if (preview) {
        return this.loadBuffer(preview, name, duration, meta, recordedAt);
      }
      this.clear("Could not read that file");
      return null;
    }
  },
};
