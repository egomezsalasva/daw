import { Sampler } from "../sampler/core.js";
import { Transport } from "../transport.js";

export const recordApi = {
  startPlayback() {
    this.stopPlayback();
    const ctx = Sampler.context();
    ctx.resume();
    const bpm = Transport.bpm;
    const beatNow = Transport.position;
    const loopEnd = Transport.loop ? Transport.loopEnd : Infinity;
    const now = ctx.currentTime;
    this.ids.forEach((id) => {
      if (this.muted[id]) {
        return;
      }
      this.clips[id].forEach((clip) => {
        const points = this.clipWarpPoints(clip);
        const sr = clip.buffer.sampleRate;
        for (let i = 0; i < points.length - 1; i += 1) {
          const from = points[i];
          const to = points[i + 1];
          const segEnd = Math.min(to.beat, loopEnd);
          if (beatNow >= segEnd || from.beat >= loopEnd) {
            continue;
          }
          const srcStart = from.sample / sr;
          const srcDur = Math.max(0.001, (to.sample - from.sample) / sr);
          const dstDur = Math.max(0.001, (to.beat - from.beat) * (60 / bpm));
          const playRate = srcDur / dstDur;
          const source = ctx.createBufferSource();
          source.buffer = clip.buffer;
          source.playbackRate.value = playRate;
          source.connect(ctx.destination);
          if (beatNow <= from.beat) {
            source.start(
              now + ((from.beat - beatNow) * 60) / bpm,
              srcStart,
              srcDur
            );
          } else {
            const t =
              (beatNow - from.beat) / Math.max(0.0001, to.beat - from.beat);
            const into = t * srcDur;
            source.start(now, srcStart + into, srcDur - into);
          }
          this.playSources.push(source);
        }
      });
    });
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
  },
  recordMimeType() {
    const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
    return types.find((type) => MediaRecorder.isTypeSupported(type)) || "";
  },
  syncRecordUi() {
    const button = document.getElementById("trackRecord");
    if (button) {
      button.classList.toggle("is-recording", this.recording);
      button.setAttribute("aria-pressed", this.recording ? "true" : "false");
    }
    this.ids.forEach((id) => {
      const { header } = this.els(id);
      header.classList.toggle(
        "is-recording",
        this.recording && id === this.activeId
      );
    });
  },
  async toggleRecord() {
    if (this.recording) {
      this.stopRecord();
      return;
    }
    await this.startRecord();
  },
  async startRecord() {
    const ctx = Sampler.context();
    await ctx.resume();
    this.dest = ctx.createMediaStreamDestination();
    Sampler.bus().connect(this.dest);
    this.chunks = [];
    const mimeType = this.recordMimeType();
    this.recorder = mimeType
      ? new MediaRecorder(this.dest.stream, { mimeType })
      : new MediaRecorder(this.dest.stream);
    this.recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) {
        this.chunks.push(event.data);
      }
    });
    if (
      Transport.loop &&
      (Transport.position < Transport.loopStart ||
        Transport.position >= Transport.loopEnd)
    ) {
      Transport.position = Transport.loopStart;
      Transport.lastBeat = Math.floor(Transport.position) - 1;
      Transport.syncUi();
    }
    const startBeat = Transport.position;
    this.recorder.addEventListener("stop", () => this.finishRecord(startBeat));
    this.recordStartBeat = startBeat;
    this.recording = true;
    this.recorder.start();
    const { header } = this.els(this.activeId);
    if (header.classList.contains("is-folded")) {
      this.toggleFold(this.activeId);
    }
    this.syncRecordUi();
    if (Transport.state !== "playing") {
      Transport.play();
    }
  },
  stopRecord() {
    if (!this.recording || !this.recorder) {
      return;
    }
    this.recording = false;
    if (this.recorder.state !== "inactive") {
      this.recorder.stop();
    }
    this.syncRecordUi();
  },
  placeRecordedClip(buffer, startBeat) {
    const punch = Math.max(0, Number(startBeat) || 0);
    if (!Transport.loop) {
      return { startBeat: punch, offset: 0, duration: buffer.duration };
    }
    const loopStart = Transport.loopStart;
    const loopEnd = Transport.loopEnd;
    const loopLen = Math.max(0.125, loopEnd - loopStart);
    const bpm = Transport.bpm;
    let at = punch;
    if (at < loopStart || at >= loopEnd) {
      at = loopStart + ((((at - loopStart) % loopLen) + loopLen) % loopLen);
    }
    const recordedBeats = buffer.duration * (bpm / 60);
    if (at - loopStart < 0.05 && recordedBeats > loopLen + 0.05) {
      const passSec = (loopLen * 60) / bpm;
      const offset = Math.max(0, buffer.duration - passSec);
      return {
        startBeat: loopStart,
        offset,
        duration: Math.min(passSec, buffer.duration - offset),
      };
    }
    const maxSec = ((loopEnd - at) * 60) / bpm;
    return {
      startBeat: at,
      offset: 0,
      duration: Math.min(buffer.duration, Math.max(0.05, maxSec)),
    };
  },
  async finishRecord(startBeat = this.recordStartBeat) {
    if (this.dest) {
      try {
        Sampler.bus().disconnect(this.dest);
      } catch {
        // Already disconnected.
      }
      this.dest = null;
    }
    const chunks = this.chunks;
    this.chunks = [];
    this.recorder = null;
    if (chunks.length === 0) {
      return;
    }
    const blob = new Blob(chunks);
    if (blob.size < 80) {
      return;
    }
    try {
      const buffer = await Sampler.context().decodeAudioData(
        await blob.arrayBuffer()
      );
      if (buffer.duration < 0.05) {
        return;
      }
      const placed = this.placeRecordedClip(buffer, startBeat);
      this.addClip(this.activeId, buffer, placed.startBeat, placed);
    } catch {
      // Skip a take that no longer decodes.
    }
  },
};
