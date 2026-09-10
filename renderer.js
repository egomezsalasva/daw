const BPM = 120;
const BEATS_PER_BAR = 4;
const BARS_VISIBLE = 8;
const BEATS_VISIBLE = BARS_VISIBLE * BEATS_PER_BAR;

const Transport = {
  state: "stopped",
  position: 0,
  bpm: BPM,
  lastFrame: null,
  rafId: null,

  play() {
    if (this.state === "playing") {
      return;
    }
    this.state = "playing";
    this.lastFrame = null;
    this.rafId = requestAnimationFrame((next) => this.tick(next));
    this.syncUi();
  },

  pause() {
    if (this.state !== "playing") {
      return;
    }
    this.state = "paused";
    this.stopClock();
    this.syncUi();
  },

  stop() {
    this.state = "stopped";
    this.position = 0;
    this.stopClock();
    this.syncUi();
  },

  stopClock() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastFrame = null;
  },

  tick(timestamp) {
    if (this.state !== "playing") {
      return;
    }

    if (this.lastFrame !== null) {
      const elapsedSeconds = (timestamp - this.lastFrame) / 1000;
      this.position += elapsedSeconds * (this.bpm / 60);
    }

    this.lastFrame = timestamp;
    this.syncUi();
    this.rafId = requestAnimationFrame((next) => this.tick(next));
  },

  formatPosition() {
    const totalBeats = Math.floor(this.position);
    const bar = Math.floor(totalBeats / BEATS_PER_BAR) + 1;
    const beat = (totalBeats % BEATS_PER_BAR) + 1;
    return `${bar}.${beat}`;
  },

  syncUi() {
    playButton.disabled = this.state === "playing";
    pauseButton.disabled = this.state !== "playing";
    stopButton.disabled = this.state === "stopped" && this.position === 0;
    positionEl.textContent = this.formatPosition();
    syncPlayhead();
  },
};

const playButton = document.getElementById("play");
const pauseButton = document.getElementById("pause");
const stopButton = document.getElementById("stop");
const positionEl = document.getElementById("position");
const timelineEl = document.getElementById("timeline");
const timelineInner = document.getElementById("timelineInner");
const playheadEl = document.getElementById("playhead");
const rulerEl = document.getElementById("ruler");

function renderRuler(barCount) {
  if (rulerEl.dataset.bars === String(barCount)) {
    return;
  }

  rulerEl.dataset.bars = String(barCount);
  rulerEl.replaceChildren();

  for (let bar = 1; bar <= barCount; bar += 1) {
    const label = document.createElement("div");
    label.className = "ruler-bar";
    label.textContent = String(bar);
    rulerEl.appendChild(label);
  }
}

function syncPlayhead() {
  const viewportWidth = timelineEl.clientWidth;
  if (viewportWidth === 0) {
    return;
  }

  const beatWidth = viewportWidth / BEATS_VISIBLE;
  const barsNeeded = Math.max(
    BARS_VISIBLE,
    Math.ceil(Transport.position / BEATS_PER_BAR) + 1
  );
  const contentWidth = barsNeeded * BEATS_PER_BAR * beatWidth;

  timelineInner.style.width = `${contentWidth}px`;
  timelineInner.style.setProperty("--beat-width", `${beatWidth}px`);
  timelineInner.style.setProperty(
    "--bar-width",
    `${beatWidth * BEATS_PER_BAR}px`
  );

  const playheadX = Transport.position * beatWidth;
  playheadEl.style.transform = `translateX(${playheadX}px)`;
  renderRuler(barsNeeded);

  if (Transport.state === "stopped" && Transport.position === 0) {
    timelineEl.scrollLeft = 0;
    return;
  }

  const viewLeft = timelineEl.scrollLeft;
  const viewRight = viewLeft + viewportWidth;
  if (playheadX > viewRight) {
    timelineEl.scrollLeft = playheadX - viewportWidth;
  } else if (playheadX < viewLeft) {
    timelineEl.scrollLeft = playheadX;
  }
}

const FOLDED_HEIGHT = 28;
const MIN_OPEN_HEIGHT = 48;
const TRACK_IDS = ["1", "2", "3", "4"];

const trackHeights = {
  1: 0,
  2: 0,
  3: 0,
  4: 0,
};

let resizeState = null;

function trackEls(trackId) {
  return {
    header: document.querySelector(`.track-header[data-track="${trackId}"]`),
    lane: document.querySelector(`.track-lane[data-track="${trackId}"]`),
  };
}

function applyTrackHeight(trackId) {
  const { header, lane } = trackEls(trackId);
  const height = header.classList.contains("is-folded")
    ? FOLDED_HEIGHT
    : trackHeights[trackId];
  header.style.flexBasis = `${height}px`;
  lane.style.flexBasis = `${height}px`;
}

function initTrackHeights() {
  const list = document.querySelector(".track-list");
  const available = list.clientHeight - FOLDED_HEIGHT;
  if (available <= 0) {
    return false;
  }

  const fallback = Math.max(MIN_OPEN_HEIGHT, available / TRACK_IDS.length);
  TRACK_IDS.forEach((id) => {
    if (!trackHeights[id]) {
      trackHeights[id] = fallback;
    }
    applyTrackHeight(id);
  });
  return true;
}

function setActiveTrack(trackId) {
  TRACK_IDS.forEach((id) => {
    const { header, lane } = trackEls(id);
    const active = id === String(trackId);
    header.classList.toggle("is-active", active);
    lane.classList.toggle("is-active", active);
  });
}

playButton.addEventListener("click", () => Transport.play());
pauseButton.addEventListener("click", () => Transport.pause());
stopButton.addEventListener("click", () => Transport.stop());

function togglePlayPause() {
  if (Transport.state === "playing") {
    Transport.pause();
  } else {
    Transport.play();
  }
}

window.addEventListener("keydown", (event) => {
  if (event.code !== "Space" && event.key !== " ") {
    return;
  }

  const tag = event.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || event.target.isContentEditable) {
    return;
  }

  event.preventDefault();
  if (event.repeat) {
    return;
  }
  togglePlayPause();
});

document.querySelectorAll(".fold-button").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const trackId = button.dataset.track;
    const folding = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", folding ? "false" : "true");
    const { header, lane } = trackEls(trackId);
    header.classList.toggle("is-folded", folding);
    lane.classList.toggle("is-folded", folding);
    applyTrackHeight(trackId);
  });
});

document.querySelectorAll(".track-header, .track-lane").forEach((el) => {
  el.addEventListener("click", (event) => {
    if (event.target.closest(".fold-button, .track-resize")) {
      return;
    }
    setActiveTrack(el.dataset.track);
  });
});

document.querySelectorAll(".track-resize").forEach((handle) => {
  handle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });

  handle.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();

    const trackId = handle.dataset.track;
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("is-active");
    document.body.classList.add("is-resizing-track");
    resizeState = {
      trackId,
      handle,
      startY: event.clientY,
      startHeight: trackHeights[trackId],
      moved: false,
    };
  });

  handle.addEventListener("pointermove", (event) => {
    if (!resizeState || resizeState.handle !== handle) {
      return;
    }

    const delta = event.clientY - resizeState.startY;
    if (Math.abs(delta) > 2) {
      resizeState.moved = true;
    }

    trackHeights[resizeState.trackId] = Math.max(
      MIN_OPEN_HEIGHT,
      resizeState.startHeight + delta
    );
    applyTrackHeight(resizeState.trackId);
  });

  handle.addEventListener("pointerup", endResize);
  handle.addEventListener("pointercancel", endResize);

  function endResize(event) {
    if (!resizeState || resizeState.handle !== handle) {
      return;
    }

    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    handle.classList.remove("is-active");
    document.body.classList.remove("is-resizing-track");
    resizeState = null;
  }
});

const trackListEl = document.querySelector(".track-list");
new ResizeObserver(() => {
  if (!trackHeights[1]) {
    initTrackHeights();
  }
  syncPlayhead();
}).observe(trackListEl);

new ResizeObserver(() => syncPlayhead()).observe(timelineEl);

Transport.syncUi();
initTrackHeights();

const AUDIO_NAME = /\.(wav|mp3|ogg|flac|aiff|aif|m4a|aac|webm)$/i;

const samplerDrop = document.getElementById("samplerDrop");
const samplerHint = document.getElementById("samplerHint");
const samplerName = document.getElementById("samplerName");
const samplerTime = document.getElementById("samplerTime");
const samplerRecDot = document.getElementById("samplerRecDot");

function formatSeconds(total) {
  const seconds = Math.max(0, Math.floor(total));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (minutes === 0) {
    return `${remainder}s`;
  }
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}
const waveformCanvas = document.getElementById("waveform");
const waveformCtx = waveformCanvas.getContext("2d");

const Sampler = {
  audioCtx: null,
  buffer: null,
  sampleName: "",
  analyser: null,
  elementSource: null,
  liveSource: null,
  liveData: null,
  liveRaf: null,
  preferSample: false,
  previewSamples: null,
  previewPeaks: null,
  source: null,
  playing: false,
  startedAt: 0,
  playRaf: null,

  context() {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
    }
    return this.audioCtx;
  },

  isAudioFile(file) {
    return file.type.startsWith("audio/") || AUDIO_NAME.test(file.name);
  },

  loadBuffer(buffer, name, duration) {
    this.buffer = buffer;
    this.sampleName = name;
    this.preferSample = true;
    this.previewSamples = null;
    const length = duration ?? buffer.duration;
    samplerTime.textContent = formatSeconds(length);
    Library.add({
      buffer,
      name,
      peaks: this.previewPeaks ? this.previewPeaks.slice() : null,
      duration: length,
    });
    this.showRecorded();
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
    this.draw();
  },

  beginCapture() {
    this.stopPlayback();
    this.preferSample = false;
    this.previewSamples = [];
    this.previewPeaks = [];
  },

  clear(message) {
    this.buffer = null;
    this.sampleName = "";
    this.preferSample = false;
    this.previewSamples = null;
    this.previewPeaks = null;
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

  async loadBytes(bytes, name, duration) {
    try {
      const buffer = await this.context().decodeAudioData(bytes.slice(0));
      this.loadBuffer(buffer, name, duration);
    } catch {
      const preview = this.bufferFromPreview();
      if (preview) {
        this.loadBuffer(preview, name, duration);
        return;
      }
      this.clear("Could not read that file");
    }
  },

  async loadFile(file) {
    if (!this.isAudioFile(file)) {
      this.clear("Drop an audio file");
      return;
    }

    const bytes = await file.arrayBuffer();
    await this.loadBytes(bytes, file.name);
  },

  sizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = waveformCanvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (waveformCanvas.width !== width || waveformCanvas.height !== height) {
      waveformCanvas.width = width;
      waveformCanvas.height = height;
    }
  },

  draw() {
    this.sizeCanvas();
    const { width, height } = waveformCanvas;
    waveformCtx.clearRect(0, 0, width, height);

    if (this.previewPeaks && this.previewPeaks.length > 0) {
      this.drawPeaks(this.previewPeaks, width, height);
      this.drawPlayhead(width, height);
      return;
    }

    if (!this.buffer) {
      return;
    }

    const peaks = this.buffer.getChannelData(0);
    const mid = height / 2;
    const step = peaks.length / width;
    const columns = [];
    for (let x = 0; x < width; x += 1) {
      const start = Math.floor(x * step);
      const end = Math.max(start + 1, Math.floor((x + 1) * step));
      let min = 1;
      let max = -1;
      for (let i = start; i < end; i += 1) {
        const value = peaks[i];
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
      }
      columns.push({ min, max });
    }
    this.drawPeaks(columns, width, height);
    this.drawPlayhead(width, height);
  },

  drawPeaks(peaks, width, height) {
    const mid = height / 2;
    waveformCtx.fillStyle = "#c45a4c";
    for (let x = 0; x < width; x += 1) {
      const index = Math.min(
        peaks.length - 1,
        Math.floor((x / width) * peaks.length)
      );
      const column = peaks[index];
      const top = mid + column.min * mid;
      const bottom = mid + column.max * mid;
      waveformCtx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
  },

  playbackProgress() {
    if (!this.playing || !this.buffer || this.buffer.duration <= 0) {
      return 0;
    }
    const elapsed = this.context().currentTime - this.startedAt;
    return Math.min(1, Math.max(0, elapsed / this.buffer.duration));
  },

  drawPlayhead(width, height) {
    if (!this.playing) {
      return;
    }
    const x = Math.floor(this.playbackProgress() * width);
    waveformCtx.fillStyle = "#f2f2f2";
    waveformCtx.fillRect(x, 0, Math.max(2, width / 400), height);
  },

  connectElement(audioEl) {
    const ctx = this.context();
    ctx.resume();

    if (!this.analyser) {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.4;
      this.liveData = new Uint8Array(this.analyser.fftSize);
    }

    if (!this.elementSource) {
      try {
        this.elementSource = ctx.createMediaElementSource(audioEl);
        this.elementSource.connect(this.analyser);
        this.analyser.connect(ctx.destination);
      } catch {
        if (audioEl.captureStream && !this.liveSource) {
          this.liveSource = ctx.createMediaStreamSource(
            audioEl.captureStream()
          );
          this.liveSource.connect(this.analyser);
        }
      }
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

  drawLive() {
    if (!this.analyser || !this.liveData) {
      return;
    }

    this.sizeCanvas();
    const { width, height } = waveformCanvas;
    this.analyser.getByteTimeDomainData(this.liveData);
    if (this.previewSamples) {
      let min = 1;
      let max = -1;
      for (let i = 0; i < this.liveData.length; i += 1) {
        const value = this.liveData[i] / 128 - 1;
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
        if (i % 64 === 0) {
          this.previewSamples.push(value);
        }
      }
      if (this.previewPeaks) {
        this.previewPeaks.push({ min, max });
      }
    }
    waveformCtx.clearRect(0, 0, width, height);
    waveformCtx.fillStyle = "#c45a4c";

    const mid = height / 2;
    for (let x = 0; x < width; x += 1) {
      const index = Math.floor((x / width) * this.liveData.length);
      const amplitude = Math.abs(this.liveData[index] / 128 - 1);
      const bar = Math.max(1, amplitude * mid);
      waveformCtx.fillRect(x, mid - bar, 1, bar * 2);
    }

    this.liveRaf = requestAnimationFrame(() => this.drawLive());
  },

  syncTransport() {
    const play = document.getElementById("samplePlay");
    const stop = document.getElementById("sampleStop");
    if (!play || !stop) {
      return;
    }
    const hasSample = Boolean(this.buffer);
    play.disabled = !hasSample;
    stop.disabled = !hasSample || !this.playing;
    play.classList.toggle("is-active", this.playing);
  },

  playSample() {
    if (!this.buffer) {
      return;
    }
    this.stopPlayback();
    const ctx = this.context();
    ctx.resume();
    const source = ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      if (this.source === source) {
        this.source = null;
        this.playing = false;
        this.stopPlayhead();
        this.syncTransport();
        this.draw();
      }
    };
    source.start();
    this.source = source;
    this.startedAt = ctx.currentTime;
    this.playing = true;
    this.syncTransport();
    this.tickPlayhead();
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

  stopPlayback() {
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
    this.playing = false;
    this.syncTransport();
    this.draw();
  },
};

["dragenter", "dragover"].forEach((type) => {
  samplerDrop.addEventListener(type, (event) => {
    event.preventDefault();
    if (samplerDrop.classList.contains("is-live")) {
      return;
    }
    event.dataTransfer.dropEffect = "copy";
    samplerDrop.classList.add("is-dragover");
  });
});

samplerDrop.addEventListener("dragleave", (event) => {
  if (!samplerDrop.contains(event.relatedTarget)) {
    samplerDrop.classList.remove("is-dragover");
  }
});

samplerDrop.addEventListener("drop", (event) => {
  event.preventDefault();
  samplerDrop.classList.remove("is-dragover");
  if (samplerDrop.classList.contains("is-live")) {
    return;
  }
  const file = event.dataTransfer.files[0];
  if (file) {
    Sampler.loadFile(file);
  }
});

window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => event.preventDefault());

new ResizeObserver(() => {
  if (!Sampler.liveRaf) {
    Sampler.draw();
  }
}).observe(samplerDrop);
Sampler.draw();

const NTS_STREAMS = {
  1: "https://streams.radiomast.io/nts1",
  2: "https://streams.radiomast.io/nts2",
};

const ntsAudio = document.getElementById("ntsAudio");
const ntsPlay = document.getElementById("ntsPlay");
const ntsRefresh = document.getElementById("ntsRefresh");
const ntsRecord = document.getElementById("ntsRecord");
const ntsShow = document.getElementById("ntsShow");

const Nts = {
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

const audioList = document.getElementById("audioList");
const audioEmpty = document.getElementById("audioEmpty");

const Library = {
  items: [],
  selectedId: null,
  nextId: 1,

  add({ buffer, name, peaks, duration }) {
    const item = {
      id: String(this.nextId),
      buffer,
      name,
      peaks,
      duration,
    };
    this.nextId += 1;
    this.items.unshift(item);
    this.selectedId = item.id;
    this.render();
    return item;
  },

  select(id) {
    const item = this.items.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    this.selectedId = id;
    Sampler.stopPlayback();
    Sampler.buffer = item.buffer;
    Sampler.sampleName = item.name;
    Sampler.previewPeaks = item.peaks;
    Sampler.preferSample = true;
    samplerTime.textContent = formatSeconds(item.duration);
    Sampler.showRecorded();
    this.render();
  },

  render() {
    if (!audioList || !audioEmpty) {
      return;
    }
    audioEmpty.hidden = this.items.length > 0;
    audioList.replaceChildren();
    this.items.forEach((item) => {
      const row = document.createElement("li");
      row.className = "audio-item";
      if (item.id === this.selectedId) {
        row.classList.add("is-selected");
      }
      const title = document.createElement("span");
      title.className = "audio-item-name";
      title.textContent = item.name;
      const time = document.createElement("span");
      time.className = "audio-item-time";
      time.textContent = formatSeconds(item.duration);
      row.append(title, time);
      row.addEventListener("click", () => this.select(item.id));
      audioList.append(row);
    });
  },
};

const Rack = {
  tab: "nts",

  setTab(tab) {
    this.tab = tab;
    document.querySelectorAll(".rack-tab").forEach((button) => {
      const selected = button.dataset.tab === tab;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", selected ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("is-open", panel.dataset.panel === tab);
    });
  },
};

document.querySelectorAll(".rack-tab").forEach((button) => {
  button.addEventListener("click", () => Rack.setTab(button.dataset.tab));
});

document.getElementById("samplePlay").addEventListener("click", () => {
  Nts.stopRadio();
  Sampler.playSample();
});
document.getElementById("sampleStop").addEventListener("click", () => {
  Sampler.stopPlayback();
});

Nts.syncUi();
Nts.refreshShows();
setInterval(() => Nts.refreshShows(), 60000);
Sampler.syncTransport();
