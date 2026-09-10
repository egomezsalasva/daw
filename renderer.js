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

function isTypingTarget(target) {
  if (target.isContentEditable || target.tagName === "TEXTAREA") {
    return true;
  }
  if (target.tagName !== "INPUT") {
    return false;
  }
  const type = (target.type || "text").toLowerCase();
  return type !== "range" && type !== "button" && type !== "checkbox";
}

window.addEventListener("keydown", (event) => {
  if (
    isTypingTarget(event.target) ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey
  ) {
    return;
  }

  if (event.code === "Space" || event.key === " ") {
    event.preventDefault();
    if (!event.repeat) {
      togglePlayPause();
    }
    return;
  }

  const letter = event.key.length === 1 ? event.key.toLowerCase() : "";
  if (letter < "a" || letter > "z") {
    return;
  }
  event.preventDefault();
  Sampler.handleLetter(letter, event.repeat);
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

function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const rate = buffer.sampleRate;
  const frames = buffer.length;
  const blockAlign = channels * 2;
  const dataSize = frames * blockAlign;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  const writeString = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  const channelData = [];
  for (let channel = 0; channel < channels; channel += 1) {
    channelData.push(buffer.getChannelData(channel));
  }
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][i]));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += 2;
    }
  }
  return view.buffer;
}
function mixMono(buffer) {
  const channels = buffer.numberOfChannels;
  if (channels === 1) {
    return buffer.getChannelData(0);
  }
  const length = buffer.length;
  const mixed = new Float32Array(length);
  for (let channel = 0; channel < channels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      mixed[i] += data[i];
    }
  }
  const scale = 1 / channels;
  for (let i = 0; i < length; i += 1) {
    mixed[i] *= scale;
  }
  return mixed;
}

function peakVolume(data, start, rate) {
  const end = Math.min(data.length, start + Math.floor(rate * 0.03));
  let peak = 0;
  for (let i = start; i < end; i += 1) {
    const amplitude = Math.abs(data[i]);
    if (amplitude > peak) {
      peak = amplitude;
    }
  }
  return peak;
}

function findTransientCandidates(buffer) {
  const data = mixMono(buffer);
  const rate = buffer.sampleRate;
  const hop = Math.max(1, Math.floor(rate * 0.005));
  const windowSize = hop * 2;
  const flux = [];
  let previous = 0;
  for (let start = 0; start < data.length; start += hop) {
    const end = Math.min(data.length, start + windowSize);
    let energy = 0;
    let high = 0;
    let last = data[start];
    for (let i = start; i < end; i += 1) {
      const sample = data[i];
      energy += sample * sample;
      const delta = sample - last;
      high += delta * delta;
      last = sample;
    }
    const count = end - start;
    const value =
      Math.sqrt(high / count) * 0.75 + Math.sqrt(energy / count) * 0.25;
    flux.push(Math.max(0, value - previous * 0.6));
    previous = value;
  }

  let peak = 0;
  for (let i = 0; i < flux.length; i += 1) {
    if (flux[i] > peak) {
      peak = flux[i];
    }
  }
  if (peak <= 0) {
    return [];
  }

  const cutoff = peak * 0.15;
  const minGap = Math.ceil((0.08 * rate) / hop);
  const candidates = [];
  let lastHit = -minGap;
  for (let i = 1; i < flux.length; i += 1) {
    const prev = flux[i - 1];
    const next = i + 1 < flux.length ? flux[i + 1] : 0;
    if (
      flux[i] >= cutoff &&
      flux[i] >= prev &&
      flux[i] >= next &&
      i - lastHit >= minGap
    ) {
      const sample = Math.min(data.length - 1, i * hop);
      candidates.push({
        sample,
        volume: peakVolume(data, sample, rate),
      });
      lastHit = i;
    }
  }
  return candidates;
}

function volumeTiers(candidates) {
  const volumes = candidates.map((entry) => entry.volume).sort((a, b) => b - a);
  const tiers = [];
  for (let i = 0; i < volumes.length; i += 1) {
    const volume = volumes[i];
    const last = tiers[tiers.length - 1];
    if (last === undefined || (last - volume) / last > 0.1) {
      tiers.push(volume);
    }
  }
  return tiers;
}

function filterTransients(candidates, step) {
  if (step <= 1 || candidates.length === 0) {
    return [0];
  }
  const tiers = volumeTiers(candidates);
  const cutoff = tiers[Math.min(step, tiers.length) - 1];
  const slices = [0];
  for (let i = 0; i < candidates.length; i += 1) {
    if (candidates[i].volume >= cutoff) {
      slices.push(candidates[i].sample);
    }
  }
  return slices;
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
  cachedPeaks: null,
  transients: [],
  transientCandidates: [],
  transientBuffer: null,
  transientStep: 1,
  selectedChunk: null,
  chunkKeys: {},
  manualTransients: [],
  suppressedTransients: [],
  dragTransient: null,
  viewStart: 0,
  viewEnd: null,
  playRange: null,
  playBinding: null,
  playRate: 1,
  pitchOpen: false,
  selectedPitch: null,
  pitchKeys: {},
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
    Library.stash();
    this.buffer = buffer;
    this.sampleName = name;
    this.preferSample = true;
    this.previewSamples = null;
    this.previewPeaks = null;
    this.cachedPeaks = null;
    const length = duration ?? buffer.duration;
    samplerTime.textContent = formatSeconds(length);
    const item = Library.add({
      buffer,
      name,
      peaks: this.previewPeaks ? this.previewPeaks.slice() : null,
      duration: length,
    });
    this.sampleName = item.name;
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
    this.splitOnTransients();
    this.draw();
    Library.applyCurrent();
  },

  exportMap() {
    return {
      transientStep: this.transientStep,
      manualTransients: this.manualTransients.slice(),
      suppressedTransients: this.suppressedTransients.slice(),
      chunkKeys: { ...this.chunkKeys },
      pitchKeys: Object.fromEntries(
        Object.entries(this.pitchKeys).map(([letter, binding]) => [
          letter,
          {
            start: Number(binding.start),
            semitone: Number(binding.semitone),
          },
        ])
      ),
    };
  },

  applyMap(map) {
    if (!map) {
      return;
    }
    this.transientStep = Math.min(
      3,
      Math.max(1, Number(map.transientStep) || 1)
    );
    this.manualTransients = Array.isArray(map.manualTransients)
      ? map.manualTransients.map(Number)
      : [];
    this.suppressedTransients = Array.isArray(map.suppressedTransients)
      ? map.suppressedTransients.map(Number)
      : [];
    this.chunkKeys = { ...(map.chunkKeys || {}) };
    this.pitchKeys = {};
    Object.entries(map.pitchKeys || {}).forEach(([letter, binding]) => {
      if (letter && binding) {
        this.pitchKeys[letter] = {
          start: Number(binding.start),
          semitone: Number(binding.semitone),
        };
      }
    });
    this.splitOnTransients();
    this.syncPitchKeys();
    this.draw();
  },

  storeMap() {
    Library.stash();
  },

  splitOnTransients() {
    if (!this.buffer) {
      this.transientCandidates = [];
      this.transientBuffer = null;
      this.transients = [];
      this.syncSlices();
      return;
    }
    if (this.transientBuffer !== this.buffer) {
      this.transientCandidates = findTransientCandidates(this.buffer);
      this.transientBuffer = this.buffer;
      this.selectedChunk = null;
      this.chunkKeys = {};
      this.selectedPitch = null;
      this.pitchKeys = {};
      this.manualTransients = [];
      this.suppressedTransients = [];
      this.resetView();
    }
    const skipped = new Set(this.suppressedTransients);
    const auto = filterTransients(this.transientCandidates, this.transientStep);
    const starts = new Set();
    auto.forEach((sample) => {
      if (!skipped.has(sample)) {
        starts.add(sample);
      }
    });
    this.manualTransients.forEach((sample) => starts.add(sample));
    this.transients = [...starts].sort((left, right) => left - right);
    const ranges = this.sliceRanges();
    if (
      this.selectedChunk !== null &&
      !ranges.some((range) => range.start === this.selectedChunk)
    ) {
      this.selectedChunk = null;
    }
    const liveStarts = new Set(ranges.map((range) => range.start));
    Object.keys(this.chunkKeys).forEach((key) => {
      if (!liveStarts.has(Number(key))) {
        delete this.chunkKeys[key];
      }
    });
    Object.keys(this.pitchKeys).forEach((letter) => {
      if (!liveStarts.has(this.pitchKeys[letter].start)) {
        delete this.pitchKeys[letter];
      }
    });
    this.syncSlices();
    this.syncPitchKeys();
  },

  setTransientStep(step) {
    this.transientStep = Math.min(3, Math.max(1, Number(step) || 1));
    this.splitOnTransients();
    if (Library.selectedId) {
      Pack.refreshEnds(Library.selectedId);
      this.pullFromPack();
    }
    this.draw();
    this.storeMap();
  },

  resetView() {
    this.viewStart = 0;
    this.viewEnd = null;
    this.cachedPeaks = null;
  },

  viewRange() {
    if (!this.buffer) {
      return { start: 0, end: 1 };
    }
    return {
      start: this.viewStart,
      end: this.viewEnd == null ? this.buffer.length : this.viewEnd,
    };
  },

  sampleAtRatio(ratio) {
    const { start, end } = this.viewRange();
    return start + ratio * (end - start);
  },

  xOfSample(sample, width) {
    const { start, end } = this.viewRange();
    return ((sample - start) / Math.max(1, end - start)) * width;
  },

  minViewSpan() {
    if (!this.buffer) {
      return 1;
    }
    return Math.max(256, Math.floor(this.buffer.sampleRate * 0.05));
  },

  zoomAt(anchorRatio, factor) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const { start, end } = this.viewRange();
    const span = end - start;
    const anchor = start + anchorRatio * span;
    const nextSpan = Math.min(
      this.buffer.length,
      Math.max(this.minViewSpan(), span / factor)
    );
    let nextStart = anchor - anchorRatio * nextSpan;
    let nextEnd = nextStart + nextSpan;
    if (nextStart < 0) {
      nextEnd -= nextStart;
      nextStart = 0;
    }
    if (nextEnd > this.buffer.length) {
      nextStart -= nextEnd - this.buffer.length;
      nextEnd = this.buffer.length;
      nextStart = Math.max(0, nextStart);
    }
    this.viewStart = Math.floor(nextStart);
    this.viewEnd =
      nextEnd >= this.buffer.length - 1 ? null : Math.ceil(nextEnd);
    this.cachedPeaks = null;
    this.draw();
    this.syncChunkButtons();
  },

  panBy(pixels) {
    if (!this.buffer || this.viewEnd == null) {
      return;
    }
    const width = waveformCanvas.getBoundingClientRect().width;
    if (width <= 0) {
      return;
    }
    const { start, end } = this.viewRange();
    const shift = (pixels / width) * (end - start);
    let nextStart = start + shift;
    let nextEnd = end + shift;
    if (nextStart < 0) {
      nextEnd -= nextStart;
      nextStart = 0;
    }
    if (nextEnd > this.buffer.length) {
      nextStart -= nextEnd - this.buffer.length;
      nextEnd = this.buffer.length;
    }
    this.viewStart = Math.floor(Math.max(0, nextStart));
    this.viewEnd =
      nextEnd >= this.buffer.length - 1 ? null : Math.ceil(nextEnd);
    this.cachedPeaks = null;
    this.draw();
    this.syncChunkButtons();
  },

  addTransientAt(ratio) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const sample = Math.round(this.sampleAtRatio(ratio));
    const minGap = Math.max(1, Math.floor(this.buffer.sampleRate * 0.01));
    if (sample <= minGap || sample >= this.buffer.length - minGap) {
      return;
    }
    if (this.transients.some((start) => Math.abs(start - sample) < minGap)) {
      return;
    }
    this.manualTransients.push(sample);
    this.manualTransients.sort((left, right) => left - right);
    this.splitOnTransients();
    this.selectedChunk = sample;
    this.syncSlices();
    this.draw();
    this.storeMap();
  },

  hitTransientAt(clientX) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return null;
    }
    const rect = waveformCanvas.getBoundingClientRect();
    if (rect.width <= 0) {
      return null;
    }
    const sample = this.sampleAtRatio(waveRatio(clientX));
    const { start, end } = this.viewRange();
    const threshold = (8 / rect.width) * (end - start);
    let best = null;
    let bestDist = threshold;
    for (let i = 0; i < this.transients.length; i += 1) {
      const marker = this.markerSample(this.transients[i]);
      if (marker <= 0) {
        continue;
      }
      const dist = Math.abs(marker - sample);
      if (dist <= bestDist) {
        best = this.transients[i];
        bestDist = dist;
      }
    }
    return best;
  },

  markerSample(sample) {
    if (this.dragTransient && sample === this.dragTransient.from) {
      return this.dragTransient.current;
    }
    return sample;
  },

  dragBounds(from) {
    const minGap = Math.max(1, Math.floor(this.buffer.sampleRate * 0.01));
    const others = this.transients
      .filter((sample) => sample !== from)
      .sort((left, right) => left - right);
    let min = minGap;
    let max = this.buffer.length - minGap;
    for (let i = 0; i < others.length; i += 1) {
      if (others[i] < from) {
        min = others[i] + minGap;
      } else if (others[i] > from) {
        max = others[i] - minGap;
        break;
      }
    }
    return { min, max };
  },

  beginTransientDrag(from) {
    this.dragTransient = { from, current: from };
    waveformCanvas.classList.add("is-dragging-marker");
    this.draw();
  },

  moveTransientDrag(ratio) {
    if (!this.dragTransient || !this.buffer) {
      return;
    }
    const bounds = this.dragBounds(this.dragTransient.from);
    this.dragTransient.current = Math.max(
      bounds.min,
      Math.min(bounds.max, Math.round(this.sampleAtRatio(ratio)))
    );
    this.draw();
    this.syncChunkButtons();
  },

  endTransientDrag() {
    if (!this.dragTransient) {
      return false;
    }
    const { from, current } = this.dragTransient;
    this.dragTransient = null;
    waveformCanvas.classList.remove("is-dragging-marker");
    if (from === current) {
      this.draw();
      return true;
    }
    this.manualTransients = this.manualTransients.filter(
      (sample) => sample !== from
    );
    this.manualTransients.push(current);
    this.manualTransients.sort((left, right) => left - right);
    if (!this.suppressedTransients.includes(from)) {
      this.suppressedTransients.push(from);
    }
    this.suppressedTransients = this.suppressedTransients.filter(
      (sample) => sample !== current
    );
    if (this.selectedChunk === from) {
      this.selectedChunk = current;
    }
    this.splitOnTransients();
    if (Library.selectedId) {
      Pack.relocate(Library.selectedId, from, current);
    }
    this.draw();
    this.storeMap();
    return true;
  },

  syncSlices() {
    const status = document.getElementById("sliceStatus");
    const slider = document.getElementById("sliceSensitivity");
    if (slider) {
      slider.disabled = !this.buffer;
      slider.value = String(this.transientStep);
    }
    if (status) {
      if (!this.buffer) {
        status.textContent = "";
      } else {
        const count = Math.max(1, this.transients.length);
        const label = count === 1 ? "1 slice" : `${count} slices`;
        const key =
          this.selectedChunk === null
            ? null
            : this.chunkKeys[this.selectedChunk];
        if (this.selectedChunk === null) {
          status.textContent = label;
        } else if (key) {
          status.textContent = `${label} · ${key.toUpperCase()}`;
        } else {
          status.textContent = `${label} · press a letter`;
        }
      }
    }
    this.syncChunkButtons();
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
    this.chunkKeys = {};
    this.selectedPitch = null;
    this.pitchKeys = {};
    this.manualTransients = [];
    this.suppressedTransients = [];
    this.dragTransient = null;
    this.resetView();
    this.syncSlices();
    this.syncPitchKeys();
  },

  clear(message) {
    this.buffer = null;
    this.sampleName = "";
    this.preferSample = false;
    this.previewSamples = null;
    this.previewPeaks = null;
    this.cachedPeaks = null;
    this.transients = [];
    this.transientCandidates = [];
    this.transientBuffer = null;
    this.selectedChunk = null;
    this.chunkKeys = {};
    this.selectedPitch = null;
    this.pitchKeys = {};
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

    if (this.buffer) {
      this.drawPeaks(this.peaksForWidth(width), width, height);
      this.drawChunks(width, height);
      this.drawTransients(width, height);
      this.drawPlayhead(width, height);
      return;
    }

    if (this.previewPeaks && this.previewPeaks.length > 0) {
      this.drawPeaks(this.previewPeaks, width, height);
      this.drawPlayhead(width, height);
    }
  },

  peaksForWidth(width) {
    const view = this.viewRange();
    if (
      this.cachedPeaks &&
      this.cachedPeaks.width === width &&
      this.cachedPeaks.buffer === this.buffer &&
      this.cachedPeaks.start === view.start &&
      this.cachedPeaks.end === view.end
    ) {
      return this.cachedPeaks.columns;
    }
    const columns = this.computePeaks(this.buffer, width, view.start, view.end);
    this.cachedPeaks = {
      width,
      buffer: this.buffer,
      start: view.start,
      end: view.end,
      columns,
    };
    return columns;
  },

  computePeaks(buffer, width, viewStart, viewEnd) {
    const channels = [];
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      channels.push(buffer.getChannelData(channel));
    }
    const span = Math.max(1, viewEnd - viewStart);
    const columns = new Array(width);
    for (let x = 0; x < width; x += 1) {
      const start = viewStart + Math.floor((x / width) * span);
      const end = Math.max(
        start + 1,
        viewStart + Math.floor(((x + 1) / width) * span)
      );
      let min = 1;
      let max = -1;
      for (let i = start; i < end && i < buffer.length; i += 1) {
        for (let channel = 0; channel < channels.length; channel += 1) {
          const value = channels[channel][i];
          if (value < min) {
            min = value;
          }
          if (value > max) {
            max = value;
          }
        }
      }
      columns[x] = { min, max };
    }
    return columns;
  },

  drawPeaks(peaks, width, height) {
    const mid = height / 2;
    waveformCtx.fillStyle = "#c45a4c";
    const exact = peaks.length === width;
    for (let x = 0; x < width; x += 1) {
      const index = exact
        ? x
        : Math.min(peaks.length - 1, Math.floor((x / width) * peaks.length));
      const column = peaks[index];
      const top = mid + column.min * mid;
      const bottom = mid + column.max * mid;
      waveformCtx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
  },

  sliceRanges() {
    if (!this.buffer) {
      return [];
    }
    const starts = (this.transients.length > 0 ? this.transients : [0])
      .map((sample) => this.markerSample(sample))
      .sort((left, right) => left - right);
    const ranges = [];
    for (let i = 0; i < starts.length; i += 1) {
      ranges.push({
        start: starts[i],
        end: i + 1 < starts.length ? starts[i + 1] : this.buffer.length,
      });
    }
    return ranges;
  },

  rangesFromMap(buffer, map) {
    if (!buffer) {
      return [];
    }
    const skipped = new Set((map?.suppressedTransients || []).map(Number));
    const starts = new Set([0]);
    filterTransients(
      findTransientCandidates(buffer),
      Math.min(3, Math.max(1, Number(map?.transientStep) || 1))
    ).forEach((sample) => {
      if (!skipped.has(sample) && sample > 0) {
        starts.add(sample);
      }
    });
    (map?.manualTransients || []).forEach((sample) => {
      const value = Number(sample);
      if (value > 0) {
        starts.add(value);
      }
    });
    const list = [...starts].sort((left, right) => left - right);
    return list.map((start, index) => ({
      start,
      end: index + 1 < list.length ? list[index + 1] : buffer.length,
    }));
  },

  rangeForStart(start) {
    return this.sliceRanges().find((range) => range.start === start) || null;
  },

  selectChunkAt(ratio) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const sample = Math.max(
      0,
      Math.min(this.buffer.length - 1, this.sampleAtRatio(ratio))
    );
    const range = this.sliceRanges().find(
      (entry) => sample >= entry.start && sample < entry.end
    );
    if (!range) {
      return;
    }
    this.selectedChunk =
      this.selectedChunk === range.start ? null : range.start;
    this.selectedPitch = null;
    this.syncSlices();
    this.syncPitchKeys();
    this.draw();
  },

  startForKey(letter) {
    const start = Object.keys(this.chunkKeys).find(
      (key) => this.chunkKeys[key] === letter
    );
    return start === undefined ? null : Number(start);
  },

  pitchBindingForKey(letter) {
    return this.pitchKeys[letter] || null;
  },

  pitchLetterFor(start, semitone) {
    return (
      Object.keys(this.pitchKeys).find((letter) => {
        const binding = this.pitchKeys[letter];
        return binding.start === start && binding.semitone === semitone;
      }) || null
    );
  },

  pitchBindingsFor(start) {
    return Object.keys(this.pitchKeys)
      .map((letter) => ({
        letter,
        start: this.pitchKeys[letter].start,
        semitone: this.pitchKeys[letter].semitone,
      }))
      .filter((binding) => binding.start === start)
      .sort((left, right) => left.semitone - right.semitone);
  },

  pullFromPack() {
    const takeId = Library.selectedId;
    this.chunkKeys = {};
    this.pitchKeys = {};
    if (!takeId) {
      this.syncSlices();
      this.syncPitchKeys();
      this.draw();
      return;
    }
    Object.entries(Pack.keys).forEach(([letter, binding]) => {
      if (binding.takeId !== takeId) {
        return;
      }
      if (binding.pitched) {
        this.pitchKeys[letter] = {
          start: binding.start,
          semitone: binding.semitone,
        };
      } else {
        this.chunkKeys[binding.start] = letter;
      }
    });
    this.syncSlices();
    this.syncPitchKeys();
    this.draw();
  },

  recallLetter(binding) {
    const takeId = String(binding.takeId || "");
    if (takeId && takeId !== String(Library.selectedId || "")) {
      Library.select(takeId);
    }
    if (!this.buffer) {
      return;
    }
    this.selectedChunk = binding.start;
    this.selectedPitch = null;
    this.syncSlices();
    this.syncPitchKeys();
    this.playSlice(
      binding.start,
      binding.semitone || 0,
      Boolean(binding.pitched)
    );
  },

  handleLetter(letter, repeat) {
    const binding = Pack.get(letter);
    if (binding) {
      this.recallLetter(binding);
      return;
    }
    const assignedPitch = this.pitchBindingForKey(letter);
    if (assignedPitch) {
      this.playSlice(assignedPitch.start, assignedPitch.semitone, true);
      return;
    }
    const assignedChunk = this.startForKey(letter);
    if (assignedChunk !== null) {
      this.playSlice(assignedChunk);
      return;
    }
    if (repeat || !this.buffer) {
      return;
    }
    const range =
      this.selectedChunk === null
        ? null
        : this.rangeForStart(this.selectedChunk);
    if (!range) {
      return;
    }
    const takeId =
      Library.selectedId ||
      Library.items.find((entry) => entry.buffer === this.buffer)?.id;
    const pitched = this.selectedPitch !== null;
    const semitone = pitched ? this.selectedPitch : 0;
    if (
      (takeId && Pack.letterFor(takeId, range.start, semitone, pitched)) ||
      (!pitched && this.chunkKeys[range.start]) ||
      (pitched && this.pitchLetterFor(range.start, semitone))
    ) {
      return;
    }
    if (takeId) {
      Pack.assign(letter, {
        takeId,
        start: range.start,
        end: range.end,
        semitone,
        pitched,
      });
    } else if (pitched) {
      this.pitchKeys[letter] = { start: range.start, semitone };
    } else {
      this.chunkKeys[range.start] = letter;
      this.syncSlices();
      this.draw();
    }
    if (pitched) {
      this.selectedPitch = null;
      this.syncPitchKeys();
    }
    this.playSlice(range.start, semitone, pitched);
    this.storeMap();
  },

  clearChunkKey(start) {
    if (Library.selectedId) {
      Pack.remove(Library.selectedId, start, 0, false);
    }
    this.storeMap();
  },

  syncChunkButtons() {
    const layer = document.getElementById("chunkButtons");
    if (!layer) {
      return;
    }
    layer.replaceChildren();
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const width = waveformCanvas.getBoundingClientRect().width;
    if (width <= 0) {
      return;
    }
    const view = this.viewRange();
    const span = Math.max(1, view.end - view.start);
    this.sliceRanges().forEach((range) => {
      const key =
        this.dragTransient && range.start === this.dragTransient.current
          ? this.chunkKeys[this.dragTransient.from] ||
            this.chunkKeys[range.start]
          : this.chunkKeys[range.start];
      if (!key || range.end <= view.start || range.start >= view.end) {
        return;
      }
      const left = ((range.start - view.start) / span) * width;
      const chunkWidth = ((range.end - range.start) / span) * width;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chunk-clear";
      button.setAttribute("aria-label", `Clear ${key.toUpperCase()}`);
      button.textContent = "×";
      button.style.left = `${Math.max(left + 2, left + chunkWidth - 16)}px`;
      button.style.top = "2px";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.clearChunkKey(range.start);
      });
      layer.append(button);
    });
  },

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

  drawChunks(width, height) {
    if (!this.buffer) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const ranges = this.sliceRanges();
    waveformCtx.font = `600 ${Math.round(11 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    waveformCtx.textBaseline = "top";
    const view = this.viewRange();
    for (let i = 0; i < ranges.length; i += 1) {
      const range = ranges[i];
      if (range.end <= view.start || range.start >= view.end) {
        continue;
      }
      const x = this.xOfSample(range.start, width);
      const chunkWidth = Math.max(1, this.xOfSample(range.end, width) - x);
      const selected =
        this.dragTransient && this.selectedChunk === this.dragTransient.from
          ? this.dragTransient.current
          : this.selectedChunk;
      const origin =
        this.dragTransient && range.start === this.dragTransient.current
          ? this.dragTransient.from
          : range.start;
      const playingHere =
        this.playing &&
        this.playBinding &&
        this.playBinding.takeId === Library.selectedId &&
        (this.playBinding.start === origin ||
          this.playBinding.start === range.start);
      if (selected === range.start) {
        waveformCtx.fillStyle = "rgba(232, 210, 120, 0.2)";
        waveformCtx.fillRect(x, 0, chunkWidth, height);
      }
      if (playingHere) {
        waveformCtx.fillStyle = "rgba(74, 122, 74, 0.4)";
        waveformCtx.fillRect(x, 0, chunkWidth, height);
      }
      const key = this.chunkKeys[origin] || this.chunkKeys[range.start];
      const pitches = this.pitchBindingsFor(origin);
      let textY = 4 * dpr;
      const textX = x + 4 * dpr;
      const line = 13 * dpr;
      waveformCtx.font = `500 ${Math.round(11 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const playing = playingHere && this.playBinding.start === origin;
      if (key) {
        this.drawKeyLabel(
          key.toUpperCase(),
          textX,
          textY,
          playing && !this.playBinding.pitched
        );
        textY += line;
      }
      pitches.forEach((binding) => {
        const interval =
          binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
        this.drawKeyLabel(
          `${binding.letter.toUpperCase()} (${interval})`,
          textX,
          textY,
          playing &&
            this.playBinding.pitched &&
            this.playBinding.semitone === binding.semitone
        );
        textY += line;
      });
    }
  },

  drawKeyLabel(text, x, y, active) {
    const dpr = window.devicePixelRatio || 1;
    if (active) {
      const pad = 2 * dpr;
      const width = waveformCtx.measureText(text).width;
      waveformCtx.fillStyle = "rgba(74, 122, 74, 0.55)";
      waveformCtx.fillRect(x - pad, y - pad, width + pad * 2, 12 * dpr);
    }
    waveformCtx.fillStyle = active ? "#d8f0d0" : "#c8b86a";
    waveformCtx.fillText(text, x, y);
  },

  drawTransients(width, height) {
    if (!this.buffer || this.transients.length === 0) {
      return;
    }
    const mark = Math.max(2, Math.round(width / 700));
    for (let i = 0; i < this.transients.length; i += 1) {
      const sample = this.markerSample(this.transients[i]);
      if (sample <= 0) {
        continue;
      }
      const x = Math.floor(this.xOfSample(sample, width));
      if (x < 0 || x > width) {
        continue;
      }
      const dragging =
        this.dragTransient && this.transients[i] === this.dragTransient.from;
      waveformCtx.fillStyle = dragging ? "#f2e6a8" : "rgba(232, 210, 120, 0.9)";
      waveformCtx.fillRect(x, 0, dragging ? mark + 1 : mark, height);
    }
  },

  drawPlayhead(width, height) {
    if (!this.playing || !this.buffer) {
      return;
    }
    if (this.playBinding && this.playBinding.takeId !== Library.selectedId) {
      return;
    }
    const sample = this.playbackProgress() * this.buffer.length;
    const x = Math.floor(this.xOfSample(sample, width));
    if (x < 0 || x > width) {
      return;
    }
    waveformCtx.fillStyle = "#f2f2f2";
    waveformCtx.fillRect(x, 0, Math.max(2, width / 400), height);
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
    this.analyser.getFloatTimeDomainData(this.liveData);
    const data = this.liveData;
    if (this.previewSamples) {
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
      waveformCtx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }

    this.liveRaf = requestAnimationFrame(() => this.drawLive());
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

  playSlice(start, semitone = 0, pitched = false) {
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
      Library.selectedId,
      pitched
    );
  },

  playBinding(item, binding) {
    if (!item?.buffer) {
      return false;
    }
    const buffer = item.buffer;
    const rate = buffer.sampleRate;
    let start = Math.floor(Number(binding.start) || 0);
    let end = Math.floor(Number(binding.end) || 0);
    if (end <= start) {
      const range = this.rangeForItem(item, start);
      start = range.start;
      end = range.end;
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
      String(item.id),
      Boolean(binding.pitched)
    );
    return true;
  },

  rangeForItem(item, start) {
    if (!item?.buffer) {
      return null;
    }
    const ranges =
      item.id === Library.selectedId
        ? this.sliceRanges()
        : this.rangesFromMap(item.buffer, item.map);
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

  selectPitch(semitone) {
    this.selectedPitch = this.selectedPitch === semitone ? null : semitone;
    this.playPitched(semitone);
    this.syncPitchKeys();
  },

  clearPitchKey(semitone) {
    if (this.selectedChunk === null) {
      return;
    }
    const letter = this.pitchLetterFor(this.selectedChunk, semitone);
    if (letter && Library.selectedId) {
      Pack.remove(Library.selectedId, this.selectedChunk, semitone, true);
    }
    this.storeMap();
  },

  togglePitchKeys() {
    this.pitchOpen = !this.pitchOpen;
    this.syncTransport();
    this.syncPitchKeys();
  },

  syncPitchKeys() {
    document.querySelectorAll(".pitch-key").forEach((button) => {
      const semitone = Number(button.dataset.semitone);
      const key =
        this.selectedChunk === null
          ? null
          : this.pitchLetterFor(this.selectedChunk, semitone);
      const playing =
        this.pitchOpen &&
        this.playing &&
        this.playBinding &&
        this.playBinding.start !== null &&
        this.playBinding.semitone === semitone &&
        this.playBinding.takeId === Library.selectedId;
      button.classList.toggle(
        "is-selected",
        this.selectedPitch === semitone && !playing
      );
      button.classList.toggle("is-playing", Boolean(playing));
      button.replaceChildren();
      const label = document.createElement("span");
      label.textContent = key ? key.toUpperCase() : String(semitone);
      button.append(label);
      if (key) {
        const clear = document.createElement("span");
        clear.className = "pitch-key-clear";
        clear.textContent = "×";
        clear.addEventListener("click", (event) => {
          event.stopPropagation();
          this.clearPitchKey(semitone);
        });
        button.append(clear);
      }
    });
  },

  startSource(
    offset,
    duration,
    range,
    semitone = 0,
    buffer = null,
    takeId = null,
    pitched = false
  ) {
    const playBuffer = buffer || this.buffer;
    if (!playBuffer) {
      return;
    }
    this.stopPlayback();
    this.playRange = range || null;
    this.playBinding = {
      start: range ? range.start : null,
      semitone,
      takeId: takeId || Library.selectedId,
      pitched: Boolean(pitched),
    };
    this.playRate = 2 ** (semitone / 12);
    const ctx = this.context();
    ctx.resume();
    const source = ctx.createBufferSource();
    source.buffer = playBuffer;
    source.playbackRate.value = this.playRate;
    source.connect(ctx.destination);
    source.onended = () => {
      if (this.source === source) {
        this.source = null;
        this.playing = false;
        this.playRange = null;
        this.playBinding = null;
        this.playRate = 1;
        this.stopPlayhead();
        this.syncTransport();
        this.syncPitchKeys();
        this.draw();
      }
    };
    const maxOffset = Math.max(
      0,
      playBuffer.duration - 1 / playBuffer.sampleRate
    );
    const safeOffset = Math.min(Math.max(0, Number(offset) || 0), maxOffset);
    let playDuration =
      duration > 0 ? duration : playBuffer.duration - safeOffset;
    playDuration = Math.min(playDuration, playBuffer.duration - safeOffset);
    if (playDuration <= 0) {
      return;
    }
    try {
      source.start(0, safeOffset, playDuration);
    } catch {
      return;
    }
    this.source = source;
    this.startedAt = ctx.currentTime;
    this.playing = true;
    this.syncTransport();
    this.syncPitchKeys();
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
    this.playRange = null;
    this.playBinding = null;
    this.playRate = 1;
    this.syncTransport();
    this.syncPitchKeys();
    this.draw();
  },
};

const Pack = {
  name: "",
  keys: {},

  get(letter) {
    return this.keys[letter] || null;
  },

  letterFor(takeId, start, semitone, pitched) {
    return (
      Object.keys(this.keys).find((letter) => {
        const binding = this.keys[letter];
        return (
          binding.takeId === String(takeId) &&
          binding.start === start &&
          binding.semitone === semitone &&
          Boolean(binding.pitched) === Boolean(pitched)
        );
      }) || null
    );
  },

  assign(letter, binding) {
    this.keys[letter] = {
      takeId: String(binding.takeId),
      start: Number(binding.start),
      end: Number(binding.end),
      semitone: Number(binding.semitone) || 0,
      pitched: Boolean(binding.pitched),
    };
    Sampler.pullFromPack();
  },

  importTake(takeId, map, buffer) {
    const ranges = buffer
      ? Sampler.rangesFromMap(buffer, map)
      : Sampler.sliceRanges();
    const endOf = (start) =>
      ranges.find((range) => range.start === start)?.end ?? start;
    Object.entries(map?.chunkKeys || {}).forEach(([start, letter]) => {
      const key = String(letter || "").toLowerCase();
      if (!key || key.length !== 1 || this.keys[key]) {
        return;
      }
      const sample = Number(start);
      this.keys[key] = {
        takeId: String(takeId),
        start: sample,
        end: endOf(sample),
        semitone: 0,
        pitched: false,
      };
    });
    Object.entries(map?.pitchKeys || {}).forEach(([letter, binding]) => {
      const key = String(letter || "").toLowerCase();
      if (!key || key.length !== 1 || this.keys[key] || !binding) {
        return;
      }
      const sample = Number(binding.start);
      this.keys[key] = {
        takeId: String(takeId),
        start: sample,
        end: endOf(sample),
        semitone: Number(binding.semitone) || 0,
        pitched: true,
      };
    });
  },

  remove(takeId, start, semitone, pitched) {
    const letter = this.letterFor(takeId, start, semitone, pitched);
    if (letter) {
      delete this.keys[letter];
      Sampler.pullFromPack();
    }
  },

  relocate(takeId, from, to) {
    Object.values(this.keys).forEach((binding) => {
      if (binding.takeId === String(takeId) && binding.start === from) {
        binding.start = to;
      }
    });
    this.refreshEnds(takeId);
    Sampler.pullFromPack();
  },

  refreshEnds(takeId) {
    if (Library.selectedId !== String(takeId)) {
      return;
    }
    const ranges = Sampler.sliceRanges();
    Object.values(this.keys).forEach((binding) => {
      if (binding.takeId !== String(takeId)) {
        return;
      }
      const range = ranges.find((entry) => entry.start === binding.start);
      if (range) {
        binding.end = range.end;
      }
    });
  },

  dropTake(takeId) {
    const id = String(takeId);
    Object.keys(this.keys).forEach((letter) => {
      if (this.keys[letter].takeId === id) {
        delete this.keys[letter];
      }
    });
  },

  play(letter) {
    const binding = this.get(letter);
    if (!binding) {
      return false;
    }
    const item = Library.items.find((entry) => entry.id === binding.takeId);
    if (!item?.buffer) {
      return false;
    }
    return Sampler.playBinding(item, binding);
  },

  apply(data) {
    this.name = data?.name || "";
    this.keys = {};
    Object.entries(data?.keys || {}).forEach(([letter, binding]) => {
      if (letter.length !== 1 || !binding) {
        return;
      }
      this.keys[letter.toLowerCase()] = {
        takeId: String(binding.takeId),
        start: Number(binding.start),
        end: Number(binding.end),
        semitone: Number(binding.semitone) || 0,
        pitched: Boolean(binding.pitched) || Number(binding.semitone) !== 0,
      };
    });
    this.applyMaps(data?.maps);
    const current = Library.items.find(
      (item) => item.id === Library.selectedId
    );
    if (current?.map) {
      Sampler.applyMap(current.map);
    }
    Sampler.pullFromPack();
  },

  snapshotMaps() {
    Library.stash();
    const maps = {};
    Library.items.forEach((item) => {
      const map = item.map || {};
      maps[item.id] = {
        transientStep: Number(map.transientStep) || 1,
        manualTransients: Array.isArray(map.manualTransients)
          ? map.manualTransients.map(Number)
          : [],
        suppressedTransients: Array.isArray(map.suppressedTransients)
          ? map.suppressedTransients.map(Number)
          : [],
      };
    });
    return maps;
  },

  applyMaps(maps) {
    if (!maps || typeof maps !== "object") {
      return;
    }
    Library.items.forEach((item) => {
      const snap = maps[item.id] || maps[String(item.id)];
      if (!snap) {
        return;
      }
      item.map = {
        ...(item.map || {}),
        transientStep: Math.min(
          3,
          Math.max(1, Number(snap.transientStep) || 1)
        ),
        manualTransients: Array.isArray(snap.manualTransients)
          ? snap.manualTransients.map(Number)
          : [],
        suppressedTransients: Array.isArray(snap.suppressedTransients)
          ? snap.suppressedTransients.map(Number)
          : [],
      };
      window.daw?.library?.saveMeta({
        id: item.id,
        map: item.map,
      });
    });
  },

  openSave() {
    const modal = document.getElementById("packSaveModal");
    const input = document.getElementById("packNameInput");
    input.value = this.name || "";
    modal.showModal();
    input.focus();
    input.select();
  },

  async saveNamed() {
    const modal = document.getElementById("packSaveModal");
    const input = document.getElementById("packNameInput");
    const name = input.value.trim();
    if (!name || !window.daw?.pack) {
      return;
    }
    const saved = await window.daw.pack.save({
      name,
      keys: this.keys,
      maps: this.snapshotMaps(),
    });
    if (saved) {
      this.name = name;
      modal.close();
    }
  },

  closeSave() {
    document.getElementById("packSaveModal").close();
  },

  pendingRemoveName: null,

  async openLoader() {
    if (!window.daw?.pack) {
      return;
    }
    const names = await window.daw.pack.list();
    const list = document.getElementById("packList");
    const modal = document.getElementById("packLoadModal");
    list.replaceChildren();
    if (names.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No saved packs";
      empty.style.cursor = "default";
      list.append(empty);
    }
    names.forEach((name) => {
      const row = document.createElement("li");
      const title = document.createElement("span");
      title.className = "pack-list-name";
      title.textContent = name;
      const bin = document.createElement("button");
      bin.type = "button";
      bin.className = "audio-item-remove";
      bin.setAttribute("aria-label", `Remove ${name}`);
      bin.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l.5 1.5H14v1.5H2V3.5h3.5L6 2zm1 4.5V12h1.5V6.5H7zm2.5 0V12H11V6.5h-1.5zM4.5 6.5H6V12H4.5V6.5zM3 13.5h10V5H3v8.5z"/></svg>';
      bin.addEventListener("click", (event) => {
        event.stopPropagation();
        this.askRemove(name);
      });
      row.append(title, bin);
      row.addEventListener("click", async () => {
        const data = await window.daw.pack.load(name);
        if (data) {
          this.apply(data);
        }
        modal.close();
      });
      list.append(row);
    });
    if (!modal.open) {
      modal.showModal();
    }
  },

  askRemove(name) {
    this.pendingRemoveName = name;
    document.getElementById("packDeleteMessage").textContent =
      `Remove ${name}?`;
    document.getElementById("packDeleteModal").showModal();
  },

  cancelRemove() {
    this.pendingRemoveName = null;
    const modal = document.getElementById("packDeleteModal");
    if (modal.open) {
      modal.close();
    }
  },

  async confirmRemove() {
    const name = this.pendingRemoveName;
    this.pendingRemoveName = null;
    const modal = document.getElementById("packDeleteModal");
    if (modal.open) {
      modal.close();
    }
    if (!name || !window.daw?.pack) {
      return;
    }
    await window.daw.pack.remove(name);
    if (this.name === name) {
      this.name = "";
    }
    await this.openLoader();
  },

  askReset() {
    document.getElementById("packResetModal").showModal();
  },

  closeReset() {
    const modal = document.getElementById("packResetModal");
    if (modal.open) {
      modal.close();
    }
  },

  reset() {
    this.closeReset();
    this.keys = {};
    this.name = "";
    Sampler.selectedPitch = null;
    Library.items.forEach((item) => {
      if (!item.map) {
        return;
      }
      item.map.chunkKeys = {};
      item.map.pitchKeys = {};
      window.daw?.library?.saveMeta({
        id: item.id,
        map: item.map,
      });
    });
    Sampler.pullFromPack();
    Sampler.storeMap();
  },
};

const PITCH_NOTES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

function buildPitchKeys() {
  const root = document.getElementById("pitchKeys");
  if (!root) {
    return;
  }
  for (let semitone = -12; semitone <= 12; semitone += 1) {
    const note = PITCH_NOTES[((semitone % 12) + 12) % 12];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pitch-key";
    if (note.includes("#")) {
      button.classList.add("is-sharp");
    }
    button.dataset.semitone = String(semitone);
    button.textContent = String(semitone);
    button.title =
      semitone === 0 ? "0 · original" : `${note} · ${semitone} semitones`;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => Sampler.selectPitch(semitone));
    root.append(button);
  }
}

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

let waveClickTimer = null;
let pinchState = null;
let ignoreWaveClick = false;

function waveRatio(clientX) {
  const rect = waveformCanvas.getBoundingClientRect();
  if (rect.width <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
}

waveformCanvas.addEventListener("mousedown", (event) => {
  if (event.button !== 0) {
    return;
  }
  const marker = Sampler.hitTransientAt(event.clientX);
  if (marker === null) {
    waveformCanvas.classList.remove("is-over-marker");
    return;
  }
  event.preventDefault();
  window.clearTimeout(waveClickTimer);
  ignoreWaveClick = true;
  Sampler.beginTransientDrag(marker);
});

waveformCanvas.addEventListener("mousemove", (event) => {
  if (Sampler.dragTransient) {
    return;
  }
  waveformCanvas.classList.toggle(
    "is-over-marker",
    Sampler.hitTransientAt(event.clientX) !== null
  );
});

waveformCanvas.addEventListener("mouseleave", () => {
  if (!Sampler.dragTransient) {
    waveformCanvas.classList.remove("is-over-marker");
  }
});

window.addEventListener("mousemove", (event) => {
  if (!Sampler.dragTransient) {
    return;
  }
  Sampler.moveTransientDrag(waveRatio(event.clientX));
});

window.addEventListener("mouseup", () => {
  if (Sampler.endTransientDrag()) {
    ignoreWaveClick = true;
  }
});

waveformCanvas.addEventListener("click", (event) => {
  if (ignoreWaveClick) {
    ignoreWaveClick = false;
    window.clearTimeout(waveClickTimer);
    return;
  }
  if (event.detail > 1) {
    window.clearTimeout(waveClickTimer);
    return;
  }
  const ratio = waveRatio(event.clientX);
  window.clearTimeout(waveClickTimer);
  waveClickTimer = window.setTimeout(() => {
    Sampler.selectChunkAt(ratio);
  }, 220);
});

waveformCanvas.addEventListener("dblclick", (event) => {
  event.preventDefault();
  window.clearTimeout(waveClickTimer);
  Sampler.addTransientAt(waveRatio(event.clientX));
});

samplerDrop.addEventListener(
  "wheel",
  (event) => {
    if (!Sampler.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    if (event.ctrlKey) {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.01);
      Sampler.zoomAt(waveRatio(event.clientX), factor);
      return;
    }
    if (Sampler.viewEnd != null) {
      event.preventDefault();
      Sampler.panBy(event.deltaX || event.deltaY);
    }
  },
  { passive: false }
);

function pinchDistance(touches) {
  return Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY
  );
}

samplerDrop.addEventListener(
  "touchstart",
  (event) => {
    if (event.touches.length === 2) {
      window.clearTimeout(waveClickTimer);
      pinchState = {
        distance: pinchDistance(event.touches),
      };
    }
  },
  { passive: true }
);

samplerDrop.addEventListener(
  "touchmove",
  (event) => {
    if (!pinchState || event.touches.length !== 2) {
      return;
    }
    event.preventDefault();
    const distance = pinchDistance(event.touches);
    if (pinchState.distance > 0) {
      const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      Sampler.zoomAt(waveRatio(midX), distance / pinchState.distance);
    }
    pinchState.distance = distance;
  },
  { passive: false }
);

samplerDrop.addEventListener("touchend", (event) => {
  if (event.touches.length < 2) {
    pinchState = null;
  }
});

samplerDrop.addEventListener("touchcancel", () => {
  pinchState = null;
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
  Sampler.syncChunkButtons();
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
const confirmModal = document.getElementById("confirmModal");
const confirmMessage = document.getElementById("confirmMessage");

const Library = {
  items: [],
  selectedId: null,
  nextId: 1,
  pendingRemoveId: null,

  add({ buffer, name, peaks, duration }) {
    const item = {
      id: String(this.nextId),
      buffer,
      name: `Take ${this.nextId} - ${name}`,
      peaks,
      duration,
      map: {
        transientStep: 1,
        manualTransients: [],
        suppressedTransients: [],
        chunkKeys: {},
        pitchKeys: {},
      },
    };
    this.nextId += 1;
    this.items.unshift(item);
    this.selectedId = item.id;
    this.render();
    this.persist(item);
    return item;
  },

  stash() {
    const item = this.items.find((entry) => entry.id === this.selectedId);
    if (!item || !Sampler.buffer || Sampler.buffer !== item.buffer) {
      return;
    }
    item.map = Sampler.exportMap();
    window.daw?.library?.saveMeta({
      id: item.id,
      map: item.map,
    });
  },

  applyCurrent() {
    const item = this.items.find((entry) => entry.id === this.selectedId);
    if (item?.map) {
      Sampler.applyMap(item.map);
    }
    Sampler.pullFromPack();
  },

  persist(item) {
    if (!window.daw?.library || !item.buffer) {
      return;
    }
    window.daw.library.save({
      id: item.id,
      name: item.name,
      duration: item.duration,
      wav: new Uint8Array(encodeWav(item.buffer)),
    });
  },

  forget(id) {
    window.daw?.library?.remove(id);
  },

  async restore() {
    if (!window.daw?.library) {
      return;
    }
    const data = await window.daw.library.loadAll();
    this.nextId = Math.max(1, Number(data.nextId) || 1);
    for (const entry of data.items) {
      try {
        const bytes = entry.wav.buffer.slice(
          entry.wav.byteOffset,
          entry.wav.byteOffset + entry.wav.byteLength
        );
        const buffer = await Sampler.context().decodeAudioData(bytes);
        this.items.push({
          id: String(entry.id),
          buffer,
          name: entry.name,
          peaks: null,
          duration: entry.duration || buffer.duration,
          map: entry.map || {},
        });
      } catch {
        // Skip a take that no longer decodes.
      }
    }
    this.render();
    this.items.forEach((item) => {
      if (item.map) {
        Pack.importTake(item.id, item.map, item.buffer);
      }
    });
    if (this.items[0]) {
      this.select(this.items[0].id);
    }
  },

  select(id) {
    const item = this.items.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    if (this.selectedId === id && Sampler.buffer === item.buffer) {
      return;
    }
    this.stash();
    this.selectedId = id;
    Sampler.stopPlayback();
    Sampler.buffer = item.buffer;
    Sampler.sampleName = item.name;
    Sampler.previewPeaks = item.buffer ? null : item.peaks;
    Sampler.cachedPeaks = null;
    Sampler.preferSample = true;
    samplerTime.textContent = formatSeconds(item.duration);
    Sampler.showRecorded();
    this.render();
  },

  askRemove(id) {
    const item = this.items.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    this.pendingRemoveId = id;
    confirmMessage.textContent = `Remove ${item.name}?`;
    confirmModal.showModal();
  },

  cancelRemove() {
    this.pendingRemoveId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
  },

  confirmRemove() {
    const id = this.pendingRemoveId;
    this.pendingRemoveId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
    if (id) {
      this.remove(id);
    }
  },

  remove(id) {
    const index = this.items.findIndex((entry) => entry.id === id);
    if (index === -1) {
      return;
    }
    const [removed] = this.items.splice(index, 1);
    Pack.dropTake(id);
    if (Sampler.playBinding?.takeId === String(id)) {
      Sampler.stopPlayback();
    }
    this.forget(id);
    if (this.selectedId !== id && Sampler.buffer !== removed.buffer) {
      this.render();
      return;
    }
    const next = this.items[index] || this.items[index - 1];
    if (next) {
      this.select(next.id);
      return;
    }
    this.selectedId = null;
    Sampler.clear("Drop an audio file");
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
      const bin = document.createElement("button");
      bin.type = "button";
      bin.className = "audio-item-remove";
      bin.setAttribute("aria-label", `Remove ${item.name}`);
      bin.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l.5 1.5H14v1.5H2V3.5h3.5L6 2zm1 4.5V12h1.5V6.5H7zm2.5 0V12H11V6.5h-1.5zM4.5 6.5H6V12H4.5V6.5zM3 13.5h10V5H3v8.5z"/></svg>';
      bin.addEventListener("click", (event) => {
        event.stopPropagation();
        this.askRemove(item.id);
      });
      row.append(title, time, bin);
      row.addEventListener("click", () => this.select(item.id));
      audioList.append(row);
    });
  },
};

document.getElementById("confirmCancel").addEventListener("click", () => {
  Library.cancelRemove();
});
document.getElementById("confirmOk").addEventListener("click", () => {
  Library.confirmRemove();
});
confirmModal.addEventListener("cancel", () => {
  Library.pendingRemoveId = null;
});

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
document.getElementById("pitchToggle").addEventListener("click", () => {
  Sampler.togglePitchKeys();
});
document.getElementById("packSave").addEventListener("click", () => {
  Pack.openSave();
});
document.getElementById("packLoad").addEventListener("click", () => {
  Pack.openLoader();
});
document.getElementById("packReset").addEventListener("click", () => {
  Pack.askReset();
});
document.getElementById("packResetCancel").addEventListener("click", () => {
  Pack.closeReset();
});
document.getElementById("packResetOk").addEventListener("click", () => {
  Pack.reset();
});
document.getElementById("packSaveOk").addEventListener("click", () => {
  Pack.saveNamed();
});
document.getElementById("packSaveCancel").addEventListener("click", () => {
  Pack.closeSave();
});
document
  .getElementById("packNameInput")
  .addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      Pack.saveNamed();
    }
  });
document.getElementById("packLoadClose").addEventListener("click", () => {
  document.getElementById("packLoadModal").close();
});
document.getElementById("packDeleteCancel").addEventListener("click", () => {
  Pack.cancelRemove();
});
document.getElementById("packDeleteOk").addEventListener("click", () => {
  Pack.confirmRemove();
});
document.getElementById("packDeleteModal").addEventListener("cancel", () => {
  Pack.pendingRemoveName = null;
});
buildPitchKeys();
Sampler.syncPitchKeys();
document
  .getElementById("sliceSensitivity")
  .addEventListener("input", (event) => {
    Sampler.setTransientStep(event.target.value);
  });

Nts.syncUi();
Nts.refreshShows();
setInterval(() => Nts.refreshShows(), 60000);
Sampler.syncTransport();
Library.restore();
