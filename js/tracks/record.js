import { Sampler } from "../sampler/core.js";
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
  /** First sampler/MIDI hit while armed — clip starts here. */
  markRecordHit() {
    if (!this.recording || this.recordFirstHitBeat != null) {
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
  },
  async startRecord() {
    const ctx = Sampler.context();
    await ctx.resume();
    this.tearDownCapture();
    this.pcmChunks = [];
    this.recordFirstHitBeat = null;
    this.recordFirstHitTime = null;
    this.recordStartTime = ctx.currentTime;
    const punch = Math.max(0, Transport.position);
    this.recordStartBeat = punch;

    // PCM tap — full take until Record stop (no MediaRecorder / WebM crop).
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

    if (Transport.state !== "playing") {
      Transport.play({ preservePosition: true });
    }
    this.recording = true;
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
    this.recording = false;
    this.syncRecordUi();
    this.finishRecord(this.recordStartBeat);
  },
  placeRecordedClip(buffer, startBeat) {
    const punch = Math.max(0, Number(startBeat) || 0);
    const hit =
      this.recordFirstHitBeat != null &&
      Number.isFinite(this.recordFirstHitBeat)
        ? Math.max(punch, this.recordFirstHitBeat)
        : punch;
    // Audio-clock offset matches the PCM buffer (no transport/codec lag).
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
  finishRecord(startBeat = this.recordStartBeat) {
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
    const placed = this.placeRecordedClip(buffer, punch);
    this.addClip(this.activeId, buffer, placed.startBeat, placed);
    if (Transport.state === "playing") {
      this.startPlayback();
    }
    this.recordFirstHitBeat = null;
    this.recordFirstHitTime = null;
  },
};
