import { Sampler } from "../../../sampler/editor/core.js";
import { Transport } from "../../transport.js";
import { mergePcmChunks } from "./util.js";

export const recordCaptureApi = {
  toggleKeyRecordMode() {
    if (this.recording) {
      return;
    }
    this.keyRecordMode = !this.keyRecordMode;
    this.syncRecordUi();
  },

  async toggleRecord() {
    if (this.recording) {
      this.stopRecord();
      return;
    }
    await this.startRecord();
  },

  logKeyToMarker(beat, extra = {}) {
    const ms =
      this.recordHitKeyAt != null
        ? performance.now() - this.recordHitKeyAt
        : null;
    const line = [
      "[record] key → marker",
      ms != null ? `${ms.toFixed(1)}ms` : "(no key timestamp)",
      `beat=${Number(beat).toFixed(3)}`,
      extra,
    ];
    if (window.daw?.log) {
      window.daw.log(...line);
    } else {
      console.warn(...line);
    }
    this.recordHitKeyAt = null;
  },

  /** First sampler/MIDI hit while armed (capture mode) — clip starts here. */
  markRecordHit() {
    if (
      !this.recording ||
      this.isAudioTrack(this.activeId) ||
      this.keyRecordMode ||
      this.pendingCapture ||
      Transport.countInRemaining > 0 ||
      this.recordFirstHitBeat != null
    ) {
      return;
    }
    this.recordFirstHitBeat = Math.max(0, Transport.position);
    this.recordFirstHitTime = Sampler.context().currentTime;
    this.logKeyToMarker(this.recordFirstHitBeat, {
      mode: "capture",
      audioTime: this.recordFirstHitTime.toFixed(3),
    });
  },

  tearDownCapture() {
    if (this.captureNode) {
      try {
        Sampler.bus().disconnect(this.captureNode);
      } catch {
        // Already disconnected.
      }
      try {
        this.inputSource?.disconnect(this.captureNode);
      } catch {
        // Already disconnected.
      }
      try {
        this.captureNode.disconnect();
      } catch {
        // Already disconnected.
      }
      this.captureNode.onaudioprocess = null;
      this.captureNode = null;
    }
    if (this.captureMute) {
      try {
        this.captureMute.disconnect();
      } catch {
        // Already disconnected.
      }
      this.captureMute = null;
    }
    if (this.inputSource) {
      try {
        this.inputSource.disconnect();
      } catch {
        // Already disconnected.
      }
      this.inputSource = null;
    }
    if (this.inputStream) {
      this.inputStream.getTracks().forEach((track) => track.stop());
      this.inputStream = null;
    }
  },

  beginCapture() {
    const ctx = Sampler.context();
    this.tearDownCapture();
    this.pcmChunks = [];
    this.recordFirstHitBeat = null;
    this.recordFirstHitTime = null;
    this.recordStartTime = ctx.currentTime;
    this.recordStartBeat = Math.max(0, Transport.position);

    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    processor.onaudioprocess = (event) => {
      if (!this.captureNode) {
        return;
      }
      const input = event.inputBuffer.getChannelData(0);
      this.pcmChunks.push(new Float32Array(input));
    };
    Sampler.bus().connect(processor);
    processor.connect(mute);
    mute.connect(ctx.destination);
    this.captureNode = processor;
    this.captureMute = mute;
  },

  async beginInputCapture() {
    const ctx = Sampler.context();
    this.tearDownCapture();
    this.pcmChunks = [];
    this.recordFirstHitBeat = null;
    this.recordFirstHitTime = null;
    this.recordStartTime = ctx.currentTime;
    this.recordStartBeat = Math.max(0, Transport.position);

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Audio input is not available");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    processor.onaudioprocess = (event) => {
      if (!this.captureNode) {
        return;
      }
      const input = event.inputBuffer.getChannelData(0);
      this.pcmChunks.push(new Float32Array(input));
    };
    source.connect(processor);
    processor.connect(mute);
    mute.connect(ctx.destination);
    this.inputStream = stream;
    this.inputSource = source;
    this.captureNode = processor;
    this.captureMute = mute;
  },

  onCountInComplete() {
    if (!this.recording || !this.pendingCapture) {
      this.pendingCapture = false;
      return;
    }
    this.pendingCapture = false;
    if (this.isAudioTrack(this.activeId)) {
      this.beginInputCapture().catch((error) => {
        this.recording = false;
        this.syncRecordUi();
        console.error(error);
      });
      return;
    }
    if (!this.keyRecordMode) {
      this.beginCapture();
    }
  },

  async startRecord() {
    const ctx = Sampler.context();
    await ctx.resume();
    this.recording = true;
    this.pendingCapture = false;
    this.recordStartBeat = Math.max(0, Transport.position);
    const audioTrack = this.isAudioTrack(this.activeId);

    const useCountIn = Transport.metronome;
    if (useCountIn) {
      this.pendingCapture = true;
      this.stopPlayback();
      Transport.beginCountIn(2);
      if (Transport.state !== "playing") {
        Transport.play({ preservePosition: true });
      }
    } else {
      if (Transport.state !== "playing") {
        Transport.play({ preservePosition: true });
      }
      if (audioTrack) {
        try {
          await this.beginInputCapture();
        } catch (error) {
          this.recording = false;
          this.syncRecordUi();
          window.alert(
            error?.message ||
              "Could not open mic/line input. Check Volt 276 permissions."
          );
          return;
        }
      } else if (!this.keyRecordMode) {
        this.beginCapture();
      }
    }

    const { header } = this.els(this.activeId);
    if (header?.classList.contains("is-folded")) {
      this.toggleFold(this.activeId);
    }
    this.syncRecordUi();
  },

  stopRecord() {
    if (!this.recording) {
      return;
    }
    const wasPending = this.pendingCapture || Transport.countInRemaining > 0;
    const audioTrack = this.isAudioTrack(this.activeId);
    this.recording = false;
    this.pendingCapture = false;
    Transport.clearCountIn();
    this.syncRecordUi();
    if (!audioTrack && this.keyRecordMode) {
      if (Transport.state === "playing") {
        this.startPlayback();
      }
      return;
    }
    if (wasPending && !this.captureNode) {
      this.pcmChunks = [];
      this.tearDownCapture();
      return;
    }
    this.finishCaptureRecord(this.recordStartBeat);
  },

  placeCapturedClip(buffer, startBeat) {
    const punch = Math.max(0, Number(startBeat) || 0);
    const hit =
      this.recordFirstHitBeat != null &&
      Number.isFinite(this.recordFirstHitBeat)
        ? Math.max(punch, this.recordFirstHitBeat)
        : punch;
    let offset = 0;
    if (
      this.recordFirstHitTime != null &&
      Number.isFinite(this.recordFirstHitTime) &&
      Number.isFinite(this.recordStartTime)
    ) {
      offset = Math.max(0, this.recordFirstHitTime - this.recordStartTime);
    }
    offset = Math.min(offset, Math.max(0, buffer.duration - 0.05));
    return {
      startBeat: hit,
      offset,
      duration: buffer.duration - offset,
    };
  },

  finishCaptureRecord(startBeat = this.recordStartBeat) {
    this.tearDownCapture();
    const punch = Math.max(0, Number(startBeat) || this.recordStartBeat || 0);
    const chunks = this.pcmChunks;
    this.pcmChunks = [];
    const buffer = mergePcmChunks(chunks, Sampler.context().sampleRate);
    if (!buffer || buffer.duration < 0.05) {
      this.recordFirstHitBeat = null;
      this.recordFirstHitTime = null;
      return;
    }
    const placed = this.placeCapturedClip(buffer, punch);
    this.addClip(this.activeId, buffer, placed.startBeat, placed);
    if (Transport.state === "playing") {
      this.startPlayback();
    }
    this.recordFirstHitBeat = null;
    this.recordFirstHitTime = null;
  },

  /**
   * Key mode: each key places a clip of the played slice at the playhead.
   * Filter/reverb are bounced into the clip so it matches the audition.
   */
  async recordHitClip({
    buffer,
    offset = 0,
    duration,
    rate = 1,
    filterLow,
    filterHigh,
    reverb = 0,
    gain = 1,
  } = {}) {
    if (
      !this.recording ||
      this.pendingCapture ||
      Transport.countInRemaining > 0
    ) {
      if (!this.keyRecordMode) {
        this.markRecordHit();
      }
      return;
    }
    if (this.isAudioTrack(this.activeId) || !this.keyRecordMode || !buffer) {
      this.markRecordHit();
      return;
    }
    const startBeat = Math.max(0, Transport.position);
    this.logKeyToMarker(startBeat, { mode: "key" });
    const clipOffset = Math.max(0, Math.min(offset, buffer.duration));
    const clipDuration = Number.isFinite(duration)
      ? Math.min(duration, buffer.duration - clipOffset)
      : buffer.duration - clipOffset;
    if (clipDuration < 0.05) {
      return;
    }
    const playRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
    const noteGain = Math.max(0, Math.min(1, Number.isFinite(gain) ? gain : 1));
    const needsProcess =
      !Sampler.isDefaultFilter(filterLow, filterHigh) ||
      Sampler.clampReverb(reverb) > 0 ||
      noteGain < 0.999;

    if (needsProcess) {
      const rendered = await Sampler.renderProcessedSlice({
        buffer,
        offset: clipOffset,
        duration: clipDuration,
        rate: playRate,
        filterLow,
        filterHigh,
        reverb,
        gain: noteGain,
      });
      if (!rendered || rendered.duration < 0.05) {
        return;
      }
      this.addClip(this.activeId, rendered, startBeat, {
        offset: 0,
        duration: rendered.duration,
        rate: 1,
        z: this.nextClipZ(this.activeId),
      });
      return;
    }

    this.addClip(this.activeId, buffer, startBeat, {
      offset: clipOffset,
      duration: clipDuration,
      rate: playRate,
      z: this.nextClipZ(this.activeId),
    });
  },
};
