import { Sampler } from "../../sampler/editor/core.js";
import { Transport } from "../transport.js";

function mergePcmChunks(chunks, sampleRate) {
  let total = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    total += chunks[i].length;
  }
  if (total < 1) {
    return null;
  }
  const buffer = Sampler.context().createBuffer(1, total, sampleRate);
  const data = buffer.getChannelData(0);
  let offset = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    data.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return buffer;
}

/** Subtract [cutStart, cutEnd) from a list of beat ranges. */
function subtractRanges(ranges, cutStart, cutEnd) {
  const next = [];
  ranges.forEach((range) => {
    if (cutEnd <= range.start || cutStart >= range.end) {
      next.push(range);
      return;
    }
    if (cutStart > range.start) {
      next.push({ start: range.start, end: cutStart });
    }
    if (cutEnd < range.end) {
      next.push({ start: cutEnd, end: range.end });
    }
  });
  return next.filter((range) => range.end - range.start > 1e-6);
}

export const recordApi = {
  trackInputMode(trackId) {
    const id = String(trackId);
    return this.inputMode?.[id] === "audio" ? "audio" : "sampler";
  },

  isAudioTrack(trackId = this.activeId) {
    return this.trackInputMode(trackId) === "audio";
  },

  setTrackInputMode(trackId, mode) {
    const id = String(trackId);
    const next = mode === "audio" ? "audio" : "sampler";
    if (!this.inputMode) {
      this.inputMode = {};
    }
    this.inputMode[id] = next;
    const { header } = this.els(id);
    const select = header?.querySelector(".track-mode");
    if (select && select.value !== next) {
      select.value = next;
    }
    if (String(this.activeId) === id) {
      this.syncRecordUi();
      this.syncInputPanelMode();
    }
  },

  /** Show independent audio/FX panel; leave Sources/Sampler alone. */
  syncInputPanelMode() {
    const audio = this.isAudioTrack(this.activeId);
    document
      .querySelector(".sampler-rack")
      ?.classList.toggle("is-track-input", audio);
    document
      .getElementById("trackInputPanel")
      ?.toggleAttribute("hidden", !audio);
    const name = document.getElementById("trackInputName");
    if (name) {
      const index = this.ids.indexOf(String(this.activeId));
      name.textContent = index >= 0 ? `Track ${index + 1}` : "Input";
    }
    this.syncFxChainUi?.();
  },

  startPlayback() {
    this.stopPlayback();
    const ctx = Sampler.context();
    // Don't depend on Samplette (or anything else) having unlocked audio first.
    if (ctx.state !== "running") {
      void ctx.resume();
    }
    const bpm = Transport.bpm;
    const beatNow = Transport.position;
    const loopEnd = Transport.loop ? Transport.loopEnd : Infinity;
    const now = ctx.currentTime;
    this.ids.forEach((id) => {
      if (this.muted[id]) {
        return;
      }
      const gain = ctx.createGain();
      gain.gain.value = this.volumeGain(id);
      gain.connect(ctx.destination);
      this.trackGains[id] = gain;
      const fx = this.buildFxGraph?.(id, ctx) || null;
      if (fx) {
        fx.output.connect(gain);
        this.trackFxGraphs[id] = fx;
      }
      const dest = fx ? fx.input : gain;
      const trackClips = this.clips[id] || [];
      trackClips.forEach((clip) => {
        this.scheduleClipPlayback(clip, trackClips, {
          ctx,
          bpm,
          beatNow,
          loopEnd,
          now,
          dest,
        });
      });
    });
  },

  volumeGain(trackId) {
    if (this.muted[trackId]) {
      return 0;
    }
    const db = Number.isFinite(this.volumeDb[trackId])
      ? this.volumeDb[trackId]
      : 0;
    return Math.pow(10, db / 20);
  },

  clampVolumeDb(db) {
    return Math.max(-12, Math.min(12, Number(db) || 0));
  },

  formatVolumeDb(db) {
    const value = this.clampVolumeDb(db);
    if (value === 0) {
      return "0 dB";
    }
    return `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;
  },

  /**
   * Beat ranges where this clip is audible: higher-z (or same-z, later id)
   * clips mute whatever sits under them.
   */
  audibleBeatRanges(clip, trackClips) {
    const z = clip.z || 0;
    let ranges = [
      {
        start: clip.startBeat,
        end: clip.startBeat + this.clipBeats(clip),
      },
    ];
    trackClips.forEach((other) => {
      if (other.id === clip.id) {
        return;
      }
      const otherZ = other.z || 0;
      const covers =
        otherZ > z || (otherZ === z && String(other.id) > String(clip.id));
      if (!covers) {
        return;
      }
      const start = other.startBeat;
      const end = start + this.clipBeats(other);
      ranges = subtractRanges(ranges, start, end);
    });
    return ranges;
  },

  scheduleClipPlayback(
    clip,
    trackClips,
    { ctx, bpm, beatNow, loopEnd, now, dest, collect = true }
  ) {
    const points = this.clipWarpPoints(clip);
    const sr = clip.buffer.sampleRate;
    const audible = this.audibleBeatRanges(clip, trackClips);
    const output = dest || ctx.destination;
    if (audible.length === 0) {
      return;
    }
    for (let i = 0; i < points.length - 1; i += 1) {
      const from = points[i];
      const to = points[i + 1];
      audible.forEach((range) => {
        const start = Math.max(from.beat, range.start);
        const end = Math.min(to.beat, range.end, loopEnd);
        if (end <= start || beatNow >= end || start >= loopEnd) {
          return;
        }
        const sampleStart = this.sampleAtBeat(clip, start, points);
        const sampleEnd = this.sampleAtBeat(clip, end, points);
        const srcStart = sampleStart / sr;
        const srcDur = Math.max(0.001, (sampleEnd - sampleStart) / sr);
        const dstDur = Math.max(0.001, (end - start) * (60 / bpm));
        const playRate = srcDur / dstDur;
        const source = ctx.createBufferSource();
        source.buffer = clip.buffer;
        source.playbackRate.value = playRate;
        source.connect(output);
        if (beatNow <= start) {
          source.start(now + ((start - beatNow) * 60) / bpm, srcStart, srcDur);
        } else {
          const t = (beatNow - start) / Math.max(0.0001, end - start);
          const into = t * srcDur;
          source.start(now, srcStart + into, srcDur - into);
        }
        if (collect) {
          this.playSources.push(source);
        }
      });
    }
  },

  stopPlayback() {
    this.playSources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    });
    this.playSources = [];
    Object.values(this.trackFxGraphs || {}).forEach((graph) => {
      try {
        graph.dispose?.();
      } catch {
        // Already disposed.
      }
    });
    this.trackFxGraphs = {};
    Object.values(this.trackGains).forEach((gain) => {
      try {
        gain.disconnect();
      } catch {
        // Already disconnected.
      }
    });
    this.trackGains = {};
  },

  syncRecordUi() {
    const button = document.getElementById("trackRecord");
    const audioTrack = this.isAudioTrack(this.activeId);
    if (button) {
      button.classList.toggle("is-recording", this.recording);
      button.setAttribute("aria-pressed", this.recording ? "true" : "false");
      button.title = audioTrack
        ? "Record mic / line input onto the active track"
        : "Record sampler onto the active track";
      button.setAttribute(
        "aria-label",
        audioTrack
          ? "Record audio input onto the active track"
          : "Record sampler onto the active track"
      );
    }
    const modeButton = document.getElementById("trackRecordMode");
    if (modeButton) {
      modeButton.classList.toggle("is-active", this.keyRecordMode);
      modeButton.setAttribute(
        "aria-pressed",
        this.keyRecordMode ? "true" : "false"
      );
      // Key-drop mode only applies to sampler tracks.
      modeButton.disabled = this.recording || audioTrack;
      modeButton.hidden = audioTrack;
    }
    this.ids.forEach((id) => {
      const { header } = this.els(id);
      header?.classList.toggle(
        "is-recording",
        this.recording && id === this.activeId
      );
      header?.classList.toggle("is-audio-track", this.isAudioTrack(id));
      const select = header?.querySelector(".track-mode");
      if (select) {
        select.disabled = this.recording && id === this.activeId;
        select.value = this.trackInputMode(id);
      }
    });
  },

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
    const clipOffset = Math.max(0, Math.min(offset, buffer.duration));
    const clipDuration = Number.isFinite(duration)
      ? Math.min(duration, buffer.duration - clipOffset)
      : buffer.duration - clipOffset;
    if (clipDuration < 0.05) {
      return;
    }
    const playRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
    const needsProcess =
      !Sampler.isDefaultFilter(filterLow, filterHigh) ||
      Sampler.clampReverb(reverb) > 0;

    if (needsProcess) {
      const rendered = await Sampler.renderProcessedSlice({
        buffer,
        offset: clipOffset,
        duration: clipDuration,
        rate: playRate,
        filterLow,
        filterHigh,
        reverb,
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
