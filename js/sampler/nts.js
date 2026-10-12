import { Sampler } from "./editor/core.js";
import { formatSeconds } from "../shared/util.js";

const NTS_STREAMS = {
  1: "https://streams.radiomast.io/nts1",
  2: "https://streams.radiomast.io/nts2",
};

const ntsAudio = document.getElementById("ntsAudio");
const ntsPlay = document.getElementById("ntsPlay");
const ntsRefresh = document.getElementById("ntsRefresh");
const ntsRecord = document.getElementById("ntsRecord");
const ntsShow = document.getElementById("ntsShow");
const ntsStage = document.getElementById("ntsStage");
const ntsIdle = document.getElementById("ntsIdle");
const ntsName = document.getElementById("ntsName");
const ntsTime = document.getElementById("ntsTime");
const ntsRecDot = document.getElementById("ntsRecDot");
const ntsWaveform = document.getElementById("ntsWaveform");
const ntsWaveCtx = ntsWaveform?.getContext("2d");

export const Nts = {
  channel: "1",
  playing: false,
  recording: false,
  recorder: null,
  chunks: [],
  recordStartedAt: 0,
  recordTimer: null,
  waveRaf: null,
  shows: { 1: "Live", 2: "Live" },

  decodeTitle(text) {
    const parsed = new DOMParser().parseFromString(text, "text/html");
    return parsed.documentElement.textContent || "Live";
  },

  showTitle(entry) {
    const name = entry?.now?.embeds?.details?.name;
    const title = entry?.now?.broadcast_title;
    return this.decodeTitle(name || title || "Live");
  },

  channelLabel() {
    return `Channel ${this.channel} - ${this.shows[this.channel]}`;
  },

  syncMonitor() {
    const label = this.channelLabel();
    if (ntsIdle) {
      ntsIdle.textContent = label;
    }
    if (ntsName) {
      ntsName.textContent = label;
    }
    const live = this.playing || this.recording;
    ntsStage?.classList.toggle("is-live", live);
    ntsStage?.classList.toggle("is-recording", this.recording);
    if (!live && ntsWaveCtx && ntsWaveform) {
      ntsWaveCtx.clearRect(0, 0, ntsWaveform.width, ntsWaveform.height);
    }
  },

  syncUi() {
    document.querySelectorAll(".nts-channel").forEach((button) => {
      const selected = button.dataset.channel === this.channel;
      button.classList.toggle("is-selected", selected);
      button.disabled = this.playing && selected;
    });
    ntsPlay.classList.toggle("is-active", this.playing);
    ntsPlay.setAttribute("aria-label", this.playing ? "Pause NTS" : "Play NTS");
    ntsPlay.setAttribute("aria-pressed", this.playing ? "true" : "false");
    ntsRecord.classList.toggle("is-recording", this.recording);
    ntsRecord.setAttribute("aria-pressed", this.recording ? "true" : "false");
    ntsShow.textContent = this.shows[this.channel];
    this.syncMonitor();
  },

  sizeWaveCanvas() {
    if (!ntsWaveform || !ntsWaveCtx) {
      return { width: 0, height: 0 };
    }
    const dpr = window.devicePixelRatio || 1;
    const rect = ntsWaveform.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (ntsWaveform.width !== width || ntsWaveform.height !== height) {
      ntsWaveform.width = width;
      ntsWaveform.height = height;
    }
    return { width, height };
  },

  startWave() {
    Sampler.connectElement(ntsAudio);
    this.syncMonitor();
    if (!this.waveRaf) {
      this.drawWave();
    }
  },

  stopWave() {
    if (this.waveRaf !== null) {
      cancelAnimationFrame(this.waveRaf);
      this.waveRaf = null;
    }
    this.syncMonitor();
  },

  drawWave() {
    const analyser = Sampler.analyser;
    const liveData = Sampler.liveData;
    if (!analyser || !liveData || !ntsWaveCtx) {
      this.waveRaf = null;
      return;
    }

    const { width, height } = this.sizeWaveCanvas();
    analyser.getFloatTimeDomainData(liveData);
    const data = liveData;

    if (Sampler.previewSamples) {
      let min = 1;
      let max = -1;
      for (let i = 0; i < data.length; i += 1) {
        const value = data[i];
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
        if (i % 64 === 0) {
          Sampler.previewSamples.push(value);
        }
      }
      if (Sampler.previewPeaks) {
        Sampler.previewPeaks.push({ min, max });
      }
    }

    ntsWaveCtx.clearRect(0, 0, width, height);
    ntsWaveCtx.fillStyle = "#c45a4c";
    const mid = height / 2;
    const step = data.length / width;
    for (let x = 0; x < width; x += 1) {
      const start = Math.floor(x * step);
      const end = Math.max(start + 1, Math.floor((x + 1) * step));
      let min = 1;
      let max = -1;
      for (let i = start; i < end; i += 1) {
        const value = data[i];
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
      }
      const top = mid + min * mid;
      const bottom = mid + max * mid;
      ntsWaveCtx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }

    this.waveRaf = requestAnimationFrame(() => this.drawWave());
  },

  recordMimeType() {
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
      return "audio/webm;codecs=opus";
    }
    if (MediaRecorder.isTypeSupported("audio/webm")) {
      return "audio/webm";
    }
    return "";
  },

  play() {
    const url = NTS_STREAMS[this.channel];
    if (this.playing && !ntsAudio.paused && ntsAudio.src.includes(url)) {
      return;
    }

    if (!ntsAudio.src.includes(url)) {
      ntsAudio.src = url;
    }

    ntsAudio
      .play()
      .then(() => {
        this.playing = true;
        this.startWave();
        this.syncUi();
      })
      .catch((error) => {
        if (error.name === "AbortError") {
          return;
        }
        this.stopWave();
        this.playing = false;
        this.syncUi();
      });
  },

  stopRadio() {
    ntsAudio.pause();
    this.playing = false;
    this.stopWave();
    this.syncUi();
  },

  async pause() {
    if (this.recording) {
      await this.stopRecord();
    }
    this.stopRadio();
  },

  async refresh() {
    await this.refreshShows();
    const wasPlaying = this.playing;
    ntsAudio.src = NTS_STREAMS[this.channel];
    if (wasPlaying) {
      this.playing = false;
      this.play();
    } else {
      this.syncUi();
    }
  },

  async setChannel(channel) {
    if (this.channel === channel) {
      return;
    }
    const wasPlaying = this.playing;
    await this.stopRecord();
    this.channel = channel;
    if (wasPlaying) {
      this.play();
    } else {
      this.syncUi();
    }
  },

  waitUntilPlaying() {
    if (!ntsAudio.paused && ntsAudio.readyState >= 2) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const onPlaying = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("NTS stream failed"));
      };
      const cleanup = () => {
        ntsAudio.removeEventListener("playing", onPlaying);
        ntsAudio.removeEventListener("error", onError);
      };
      ntsAudio.addEventListener("playing", onPlaying);
      ntsAudio.addEventListener("error", onError);
    });
  },

  async toggleRecord() {
    if (this.recording) {
      await this.stopRecord();
      this.stopRadio();
      return;
    }
    await this.startRecord();
  },

  async startRecord() {
    if (!ntsAudio.captureStream) {
      if (ntsIdle) {
        ntsIdle.textContent = "Recording is not supported here";
      }
      return;
    }

    if (!this.playing) {
      this.play();
    }
    try {
      await this.waitUntilPlaying();
    } catch {
      this.recording = false;
      this.syncUi();
      return;
    }

    Sampler.beginCapture();
    this.startWave();

    const stream = ntsAudio.captureStream();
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
    this.recording = true;
    this.recordStartedAt = performance.now();
    this.startRecordClock();
    this.syncUi();
  },

  startRecordClock() {
    this.stopRecordClock();
    const tick = () => {
      const elapsed = (performance.now() - this.recordStartedAt) / 1000;
      if (ntsRecDot) {
        ntsRecDot.hidden = false;
      }
      if (ntsTime) {
        ntsTime.textContent = formatSeconds(elapsed);
      }
      if (ntsName) {
        ntsName.textContent = this.channelLabel();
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
    if (ntsRecDot) {
      ntsRecDot.hidden = true;
    }
    if (ntsTime && !this.recording) {
      ntsTime.textContent = "";
    }
  },

  stopRecord() {
    this.stopRecordClock();
    if (!this.recorder || this.recorder.state === "inactive") {
      this.recording = false;
      this.syncUi();
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.recorder.addEventListener("stop", () => resolve(), { once: true });
      this.recorder.stop();
      this.recording = false;
      this.syncUi();
    });
  },

  async finishRecord() {
    const type = this.recorder?.mimeType || "audio/webm";
    const blob = new Blob(this.chunks, { type });
    this.chunks = [];
    this.recorder = null;

    if (blob.size === 0) {
      return;
    }

    const bytes = await blob.arrayBuffer();
    const show = this.shows[this.channel];
    const elapsed = (performance.now() - this.recordStartedAt) / 1000;
    await Sampler.loadBytes(
      bytes,
      `NTS ${this.channel} ${show}`,
      elapsed,
      {
        title: show,
        channel: `NTS ${this.channel}`,
        source: "nts",
      },
      Date.now()
    );
    if (ntsTime) {
      ntsTime.textContent = "";
    }
  },

  async refreshShows() {
    try {
      const response = await fetch("https://www.nts.live/api/v2/live");
      const data = await response.json();
      for (const entry of data.results || []) {
        this.shows[entry.channel_name] = this.showTitle(entry);
      }
      this.syncUi();
    } catch {
      // Keep last title if the live API is unreachable.
    }
  },
};

export function bindNts() {
  ntsPlay.addEventListener("click", async () => {
    const { Samplette } = await import("./samplette/index.js");
    Samplette.stopPlayback();
    if (Nts.playing) {
      Nts.pause();
    } else {
      Nts.play();
    }
  });
  ntsRefresh.addEventListener("click", () => Nts.refresh());
  ntsRecord.addEventListener("click", () => Nts.toggleRecord());
  document.querySelectorAll(".nts-channel").forEach((button) => {
    button.addEventListener("click", () =>
      Nts.setChannel(button.dataset.channel)
    );
  });
  Nts.syncMonitor();
}
