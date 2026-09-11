import { Rack } from "./rack.js";
import { Sampler } from "./sampler/core.js";
import {
  samplerDrop,
  samplerHint,
  samplerName,
  samplerRecDot,
  samplerTime,
} from "./sampler/dom.js";
import { formatSeconds } from "./util.js";

const NTS_STREAMS = {
  1: "https://streams.radiomast.io/nts1",
  2: "https://streams.radiomast.io/nts2",
};

const ntsAudio = document.getElementById("ntsAudio");
const ntsPlay = document.getElementById("ntsPlay");
const ntsRefresh = document.getElementById("ntsRefresh");
const ntsRecord = document.getElementById("ntsRecord");
const ntsShow = document.getElementById("ntsShow");

export const Nts = {
  channel: "1",
  playing: false,
  recording: false,
  recorder: null,
  chunks: [],
  recordStartedAt: 0,
  recordTimer: null,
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
    if (this.recording) {
      samplerName.textContent = `NTS ${this.channel} ${this.shows[this.channel]}`;
    } else if (Sampler.preferSample) {
      samplerName.textContent = Sampler.sampleName;
    } else if (this.playing) {
      samplerName.textContent = this.shows[this.channel];
    }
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
        this.syncUi();
        if (Rack.tab === "nts") {
          Sampler.startLive(ntsAudio, this.shows[this.channel]);
        }
      })
      .catch((error) => {
        if (error.name === "AbortError") {
          return;
        }
        Sampler.stopLive();
        this.playing = false;
        this.syncUi();
      });
  },

  stopRadio() {
    ntsAudio.pause();
    this.playing = false;
    Sampler.stopLive(Boolean(Sampler.buffer || Sampler.previewPeaks?.length));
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
      samplerHint.textContent = "Recording is not supported here";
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
    Sampler.startLive(
      ntsAudio,
      `NTS ${this.channel} ${this.shows[this.channel]}`
    );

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
      samplerRecDot.hidden = false;
      samplerDrop.classList.add("is-recording");
      samplerTime.textContent = formatSeconds(elapsed);
      samplerName.textContent = `NTS ${this.channel} ${this.shows[this.channel]}`;
    };
    tick();
    this.recordTimer = setInterval(tick, 200);
  },

  stopRecordClock() {
    if (this.recordTimer !== null) {
      clearInterval(this.recordTimer);
      this.recordTimer = null;
    }
    samplerRecDot.hidden = true;
    samplerDrop.classList.remove("is-recording");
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
    await Sampler.loadBytes(bytes, `NTS ${this.channel} ${show}`, elapsed);
    samplerTime.textContent = formatSeconds(elapsed);
    Sampler.draw();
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
  ntsPlay.addEventListener("click", () => {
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
}
