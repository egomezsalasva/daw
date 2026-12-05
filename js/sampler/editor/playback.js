import { SampleRecordings } from "../sample-recordings/index.js";
import { Nts } from "../nts.js";
import { Tracks } from "../../arrangement/tracks/core.js";
import { samplerDrop, samplerName } from "./dom.js";

export const playbackApi = {
  playbackProgress() {
    if (!this.playing || !this.buffer || this.buffer.duration <= 0) {
      return 0;
    }
    const elapsed =
      (this.context().currentTime - this.startedAt) * this.playRate;
    if (this.playRange) {
      const rate = this.buffer.sampleRate;
      const start = this.playRange.start / rate;
      const duration = (this.playRange.end - this.playRange.start) / rate;
      return Math.min(
        1,
        Math.max(
          0,
          (start + Math.min(duration, elapsed)) / this.buffer.duration
        )
      );
    }
    return Math.min(1, Math.max(0, elapsed / this.buffer.duration));
  },
  connectElement(audioEl) {
    const ctx = this.context();
    ctx.resume();

    if (!this.analyser) {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 8192;
      this.analyser.smoothingTimeConstant = 0.08;
      this.liveData = new Float32Array(this.analyser.fftSize);
    }

    if (!this.elementSources) {
      this.elementSources = new WeakMap();
    }

    let source = this.elementSources.get(audioEl);
    if (!source) {
      try {
        source = ctx.createMediaElementSource(audioEl);
        this.elementSources.set(audioEl, source);
      } catch {
        if (audioEl.captureStream && !this.liveSource) {
          this.liveSource = ctx.createMediaStreamSource(
            audioEl.captureStream()
          );
          this.liveSource.connect(this.analyser);
        }
        return;
      }
    }

    if (this.elementSource && this.elementSource !== source) {
      try {
        this.elementSource.disconnect();
      } catch {
        // Already disconnected.
      }
    }

    this.elementSource = source;
    try {
      this.elementSource.connect(this.analyser);
      this.analyser.connect(ctx.destination);
    } catch {
      // Graph already connected.
    }
  },
  startLive(audioEl, title) {
    this.connectElement(audioEl);
    samplerDrop.classList.add("is-live");
    samplerName.textContent = title || "Live";
    if (!this.liveRaf) {
      this.drawLive();
    }
  },
  stopLive(redraw = true) {
    if (this.liveRaf !== null) {
      cancelAnimationFrame(this.liveRaf);
      this.liveRaf = null;
    }
    samplerDrop.classList.remove("is-live");
    samplerName.textContent = this.sampleName;
    if (redraw) {
      this.draw();
    }
  },
  syncTransport() {
    const play = document.getElementById("samplePlay");
    const stop = document.getElementById("sampleStop");
    const pitch = document.getElementById("pitchToggle");
    if (!play || !stop) {
      return;
    }
    const hasSample = Boolean(this.buffer);
    play.disabled = !hasSample;
    stop.disabled = !this.playing;
    play.classList.toggle("is-active", this.playing);
    if (pitch) {
      pitch.disabled = !hasSample;
      pitch.classList.toggle("is-active", this.pitchOpen);
      pitch.setAttribute("aria-pressed", this.pitchOpen ? "true" : "false");
    }
    if (!hasSample && (this.batchOpen || this.batchStarts.length)) {
      this.batchOpen = false;
      this.batchStarts = [];
      this.batchLetter = null;
      this.batchMidi = null;
    }
    this.syncBatchUi?.();
    this.syncBpmUi?.();
    const keys = document.getElementById("pitchKeys");
    if (keys) {
      keys.classList.toggle("is-open", this.pitchOpen && hasSample);
    }
  },
  playSample() {
    if (!this.buffer) {
      return;
    }
    this.startSource(0, this.buffer.duration, null, 0);
  },
  resolveNoteGain(gain) {
    if (Number.isFinite(gain)) {
      return Math.max(0, Math.min(1, gain));
    }
    if (Number.isFinite(this.noteGainAmount)) {
      return Math.max(0, Math.min(1, this.noteGainAmount));
    }
    return 1;
  },
  playSlice(start, semitone = 0, pitched = false, gain) {
    if (!this.buffer) {
      return;
    }
    const range = this.rangeForStart(start) || {
      start: Math.max(0, Number(start) || 0),
      end: this.buffer.length,
    };
    Nts.stopRadio();
    const rate = this.buffer.sampleRate;
    this.startSource(
      range.start / rate,
      (range.end - range.start) / rate,
      range,
      semitone,
      this.buffer,
      SampleRecordings.selectedId,
      pitched,
      this.reverbFor(range.start),
      this.filterFor(range.start),
      gain
    );
  },
  playBinding(item, binding, gain) {
    const pick = this.pickBatchEntry?.(binding) || {
      takeId: String(binding?.takeId || item?.id || ""),
      start: Number(binding?.start) || 0,
    };
    const target =
      SampleRecordings.items.find(
        (entry) => String(entry.id) === String(pick.takeId)
      ) || item;
    if (!target?.buffer) {
      return false;
    }
    const buffer = target.buffer;
    const rate = buffer.sampleRate;
    let start = Math.floor(pick.start);
    const resolved = this.rangeForItem(target, start);
    start = resolved?.start ?? start;
    let end = resolved?.end ?? Math.floor(Number(binding?.end) || 0);
    if (end <= start) {
      end = buffer.length;
    }
    start = Math.max(0, Math.min(start, buffer.length - 1));
    end = Math.max(start + 1, Math.min(end, buffer.length));
    Nts.stopRadio();
    this.startSource(
      start / rate,
      (end - start) / rate,
      { start, end },
      Number(binding.semitone) || 0,
      buffer,
      String(target.id),
      Boolean(binding.pitched),
      this.reverbFor(start, String(target.id), binding),
      this.filterFor(start, String(target.id), binding),
      gain
    );
    return true;
  },
  /** Cached slice ranges per sample (avoid re-scanning audio on every play/UI build). */
  rangeCacheFor(item) {
    if (!item?.buffer) {
      return [];
    }
    const key = String(item.id);
    if (!this._itemRangeCaches) {
      this._itemRangeCaches = new Map();
    }
    const prev = this._itemRangeCaches.get(key);
    if (prev && prev.map === item.map && prev.buffer === item.buffer) {
      return prev.ranges;
    }
    const ranges = this.rangesFromMap(item.buffer, item.map);
    this._itemRangeCaches.set(key, {
      map: item.map,
      buffer: item.buffer,
      ranges,
    });
    return ranges;
  },
  rangeForItem(item, start) {
    if (!item?.buffer) {
      return null;
    }
    const ranges =
      String(item.id) === String(SampleRecordings.selectedId)
        ? this.sliceRanges()
        : this.rangeCacheFor(item);
    return (
      ranges.find((range) => range.start === start) || {
        start,
        end: item.buffer.length,
      }
    );
  },
  playPitched(semitone) {
    if (!this.buffer) {
      return;
    }
    const start =
      this.selectedChunk !== null
        ? this.selectedChunk
        : this.sliceRanges()[0]?.start;
    if (start === undefined) {
      return;
    }
    this.playSlice(start, semitone, true);
  },
  startSource(
    offset,
    duration,
    range = null,
    semitone = 0,
    buffer = this.buffer,
    takeId = SampleRecordings.selectedId,
    pitched = false,
    reverb = 0,
    filter = null,
    gain
  ) {
    if (!buffer) {
      return;
    }
    this.stopPlayback({ audioOnly: true });
    const ctx = this.context();
    ctx.resume();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rate = Math.pow(2, semitone / 12);
    source.playbackRate.value = rate;
    const amount = this.clampReverb(reverb);
    const freqs = this.normalizeFilter(filter?.low, filter?.high);
    source.onended = () => {
      if (this.source === source) {
        this.stopPlayback();
      }
    };
    this.source = source;
    this.playing = true;
    this.playRate = rate;
    this.playRange = range;
    this.playBinding = {
      start: range ? range.start : 0,
      sampleRecordingId: takeId || SampleRecordings.selectedId,
      takeId: takeId || SampleRecordings.selectedId,
      pitched: Boolean(pitched),
      semitone,
      reverb: amount,
      filterLow: freqs.low,
      filterHigh: freqs.high,
    };
    const noteGain = this.resolveNoteGain(gain);
    this.voiceNoteGain = noteGain;
    this.applyVoiceReverb(amount);
    this.startedAt = ctx.currentTime;
    source.start(0, offset, duration);
    const recorded = Tracks.recordHitClip?.({
      buffer,
      offset,
      duration,
      rate,
      filterLow: freqs.low,
      filterHigh: freqs.high,
      reverb: amount,
      gain: noteGain,
    });
    if (recorded && typeof recorded.catch === "function") {
      recorded.catch(() => {});
    }
    // Audio first — defer DOM/waveform work so key→sound stays tight.
    this.syncTransport();
    requestAnimationFrame(() => {
      if (this.source !== source) {
        return;
      }
      this.syncPlayingHighlights?.();
      this.syncPitchKeys();
      this.tickPlayhead();
      this.draw();
    });
  },
  tickPlayhead() {
    if (!this.playing) {
      return;
    }
    this.draw();
    this.playRaf = requestAnimationFrame(() => this.tickPlayhead());
  },
  stopPlayhead() {
    if (this.playRaf !== null) {
      cancelAnimationFrame(this.playRaf);
      this.playRaf = null;
    }
  },
  stopPlayback({ audioOnly = false } = {}) {
    this.stopPlayhead();
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {
        // Already stopped.
      }
      this.source.disconnect();
      this.source = null;
    }
    this.disconnectVoice();
    this.playing = false;
    this.playRange = null;
    this.playBinding = null;
    this.playRate = 1;
    if (audioOnly) {
      return;
    }
    this.syncTransport();
    this.syncPlayingHighlights?.();
    this.syncPitchKeys();
    this.draw();
  },
};
