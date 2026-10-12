import { Sampler } from "../editor/core.js";
import { formatSeconds } from "../../shared/util.js";
import {
  sampletteAudio,
  sampletteName,
  sampletteTime,
  sampletteRecDot,
} from "./dom.js";

export const recordApi = {
  recordMimeType() {
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
      return "audio/webm;codecs=opus";
    }
    if (MediaRecorder.isTypeSupported("audio/webm")) {
      return "audio/webm";
    }
    return "";
  },

  async toggleRecord() {
    if (this.recording) {
      const elapsed = (performance.now() - this.recordStartedAt) / 1000;
      const resumeAt = Math.max(0, (this.recordStartAt || 0) + elapsed);
      await this.stopRecord();
      try {
        await this.seekAudioTo(resumeAt);
      } catch {
        // Keep going.
      }
      this.playing = false;
      this.syncUi();
      return;
    }
    await this.startRecord();
  },

  async startRecord() {
    if (!sampletteAudio.captureStream) {
      this.setStatus("Recording is not supported here");
      return;
    }
    if (!this.sample) {
      this.setStatus("Random a track first");
      return;
    }
    if (!this.canUseLoadedAudio()) {
      // Mid-fetch: attach whatever we have so record can start without Play.
      if (this.fetching && this.latestPartial?.size > 0 && !this.attachLock) {
        const at = Math.max(0, Number(sampletteAudio?.currentTime) || 0);
        const ok = await this.attachBlob(this.latestPartial, {
          videoId: this.sample?.youtubeId,
          startAt: at,
          final: false,
        });
        if (!ok || !this.canUseLoadedAudio()) {
          this.setStatus("Wait for fetch to attach audio");
          return;
        }
      } else {
        this.setStatus(
          this.fetching
            ? "Wait for fetch to finish"
            : "Fetch the track before recording"
        );
        return;
      }
    }
    if (!(await this.ensureAudioCanPlay())) {
      this.setStatus("Audio not ready yet");
      return;
    }
    const startAt = Math.max(0, Number(sampletteAudio.currentTime) || 0);
    this.playing = false;
    this.pendingPlay = false;
    sampletteAudio.pause();
    // Capture original-tempo audio; match rate is audition-only.
    this.auditionRatePaused = true;
    this.applyMatchPlaybackRate({ forceOriginal: true });
    this.setStatus(
      startAt > 0 ? `Recording from ${formatSeconds(startAt)}…` : "Recording…"
    );
    this.syncUi();
    try {
      await this.seekAudioTo(startAt);
      await Sampler.context().resume();
      Sampler.connectElement(sampletteAudio);
      Sampler.beginCapture();
      this.startWave();
      // Chromium often needs playback before captureStream yields audio.
      await sampletteAudio.play();
      await this.waitUntilPlaying();
      const stream = sampletteAudio.captureStream();
      const mimeType = this.recordMimeType();
      this.chunks = [];
      this.recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      this.recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) {
          this.chunks.push(event.data);
        }
      });
      this.recorder.addEventListener(
        "stop",
        () => {
          this.finishRecord();
        },
        { once: true }
      );
      this.recorder.start(250);
    } catch (error) {
      this.recording = false;
      this.auditionRatePaused = false;
      this.playing = false;
      this.stopWave();
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.stop();
      }
      this.recorder = null;
      this.setStatus(error.message || "Could not start recording");
      this.applyMatchPlaybackRate();
      this.syncUi();
      return;
    }

    this.recording = true;
    this.playing = true;
    this.recordStartedAt = performance.now();
    this.recordStartAt = startAt;
    this.pendingTakeMeta = this.takeMetaFromSample(this.sample);
    this.startRecordClock();
    this.startTransportTick();
    this.setStatus(`Recording · ${this.sampleLabel()}`);
    this.syncUi();
  },

  startRecordClock() {
    this.stopRecordClock();
    const tick = () => {
      const elapsed = (performance.now() - this.recordStartedAt) / 1000;
      if (sampletteRecDot) {
        sampletteRecDot.hidden = false;
      }
      if (sampletteTime) {
        sampletteTime.textContent = formatSeconds(elapsed);
      }
      if (sampletteName) {
        sampletteName.textContent = this.sampleLabel();
      }
    };
    tick();
    this.recordTimer = setInterval(tick, 200);
  },

  stopRecordClock() {
    if (this.recordTimer !== null) {
      clearInterval(this.recordTimer);
      this.recordTimer = null;
    }
    if (sampletteRecDot) {
      sampletteRecDot.hidden = true;
    }
    if (sampletteTime && !this.recording) {
      sampletteTime.textContent = "";
    }
  },

  stopRecord() {
    this.stopRecordClock();
    sampletteAudio.pause();
    this.stopWave();
    if (!this.recorder || this.recorder.state === "inactive") {
      this.recording = false;
      this.auditionRatePaused = false;
      this.applyMatchPlaybackRate();
      this.syncUi();
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.recorder.addEventListener("stop", () => resolve(), { once: true });
      this.recorder.stop();
      this.recording = false;
      this.auditionRatePaused = false;
      this.applyMatchPlaybackRate();
      this.syncUi();
    });
  },

  async finishRecord() {
    // Snapshot before any await — sample/recorder can change while decoding.
    const label = this.sampleLabel();
    const meta = this.pendingTakeMeta || this.takeMetaFromSample(this.sample);
    this.pendingTakeMeta = null;
    const recordedAt = Date.now();
    const startedAt = this.recordStartedAt;
    const type = this.recorder?.mimeType || "audio/webm";
    const chunks = this.chunks.slice();
    this.chunks = [];
    this.recorder = null;

    if (!chunks.length) {
      return;
    }

    const blob = new Blob(chunks, { type });
    if (blob.size === 0) {
      return;
    }

    const bytes = await blob.arrayBuffer();
    const elapsed = (performance.now() - startedAt) / 1000;
    const item = await Sampler.loadBytes(
      bytes,
      label,
      elapsed,
      meta,
      recordedAt
    );
    if (item?.id) {
      const { SampleRecordings } =
        await import("../sample-recordings/index.js");
      SampleRecordings.attachSampleRecordingMeta(item.id, meta, recordedAt);
    }
    if (sampletteTime) {
      sampletteTime.textContent = "";
    }
  },
};
