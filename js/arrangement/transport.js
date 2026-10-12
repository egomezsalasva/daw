import { BPM, BEATS_PER_BAR } from "../shared/constants.js";
import { Sampler } from "../sampler/editor/core.js";
import { syncPlayhead } from "./timeline.js";
import { Tracks } from "./tracks/core.js";

const playButton = document.getElementById("play");
const pauseButton = document.getElementById("pause");
const stopButton = document.getElementById("stop");
const tempoInput = document.getElementById("tempo");
const loopButton = document.getElementById("loopToggle");
const loopRegion = document.getElementById("loopRegion");
const metronomeButton = document.getElementById("metronome");
const snapButton = document.getElementById("snapToggle");
const snapGridSelect = document.getElementById("snapGrid");
const positionEl = document.getElementById("position");
const positionBarsEl = document.getElementById("positionBars");
const positionTimeEl = document.getElementById("positionTime");

export const Transport = {
  state: "stopped",
  position: 0,
  bpm: BPM,
  metronome: false,
  loop: false,
  loopStart: 0,
  loopEnd: BEATS_PER_BAR * 4,
  loopDrag: null,
  seek: null,
  lastBeat: -1,
  lastFrame: null,
  rafId: null,
  /** Beats left in record count-in (0 = none). */
  countInRemaining: 0,
  countInLastBeat: -1,
  countInTotal: 0,

  play(options = {}) {
    if (this.state === "playing") {
      return;
    }
    if (
      !options.preservePosition &&
      this.loop &&
      (this.position < this.loopStart || this.position >= this.loopEnd)
    ) {
      this.position = this.loopStart;
    }
    this.state = "playing";
    this.lastFrame = null;
    this.lastBeat = Math.floor(this.position) - 1;
    this.rafId = requestAnimationFrame((next) => this.tick(next));
    this.syncUi();
    if (this.countInRemaining <= 0) {
      Tracks.startPlayback();
    }
  },

  pause() {
    if (this.state !== "playing") {
      return;
    }
    this.state = "paused";
    const cancelPending = Tracks.pendingCapture;
    this.clearCountIn();
    this.stopClock();
    this.syncUi();
    Tracks.stopPlayback();
    if (cancelPending && Tracks.recording) {
      Tracks.stopRecord();
    }
  },

  stop() {
    this.state = "stopped";
    this.position = 0;
    this.lastBeat = -1;
    this.clearCountIn();
    this.stopClock();
    this.syncUi();
    Tracks.stopPlayback();
    if (Tracks.recording) {
      Tracks.stopRecord();
    }
  },

  stopClock() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastFrame = null;
  },

  beginCountIn(bars = 2) {
    this.countInTotal = Math.max(1, bars) * BEATS_PER_BAR;
    this.countInRemaining = this.countInTotal;
    this.countInLastBeat = -1;
    this.lastFrame = null;
  },

  clearCountIn() {
    this.countInRemaining = 0;
    this.countInLastBeat = -1;
    this.countInTotal = 0;
  },

  tick(timestamp) {
    if (this.state !== "playing") {
      return;
    }

    if (this.seek) {
      this.lastFrame = timestamp;
      this.syncUi();
      this.rafId = requestAnimationFrame((next) => this.tick(next));
      return;
    }

    if (this.countInRemaining > 0) {
      if (this.lastFrame !== null) {
        const elapsedBeats =
          ((timestamp - this.lastFrame) / 1000) * (this.bpm / 60);
        this.countInRemaining -= elapsedBeats;
      }
      this.lastFrame = timestamp;
      this.clickCountIn();
      if (this.countInRemaining <= 0) {
        this.clearCountIn();
        Tracks.onCountInComplete?.();
        this.lastBeat = Math.floor(this.position) - 1;
        Tracks.startPlayback();
      }
      this.syncUi();
      this.rafId = requestAnimationFrame((next) => this.tick(next));
      return;
    }

    if (this.lastFrame !== null) {
      const elapsedSeconds = (timestamp - this.lastFrame) / 1000;
      this.position += elapsedSeconds * (this.bpm / 60);
    }

    if (this.loop && this.position >= this.loopEnd) {
      this.position = this.loopStart;
      this.lastBeat = Math.floor(this.position) - 1;
      this.lastFrame = timestamp;
      Tracks.startPlayback();
      this.clickMetronome();
      this.syncUi();
      this.rafId = requestAnimationFrame((next) => this.tick(next));
      return;
    }

    this.lastFrame = timestamp;
    this.clickMetronome();
    this.syncUi();
    this.rafId = requestAnimationFrame((next) => this.tick(next));
  },

  setBpm(value) {
    const bpm = Math.min(240, Math.max(40, Math.round(Number(value) || BPM)));
    this.bpm = bpm;
    if (tempoInput && tempoInput.value !== String(bpm)) {
      tempoInput.value = String(bpm);
    }
    Tracks.layoutClips();
    if (this.state === "playing") {
      Tracks.startPlayback();
    }
  },

  toggleLoop() {
    this.loop = !this.loop;
    if (loopButton) {
      loopButton.classList.toggle("is-active", this.loop);
      loopButton.setAttribute("aria-pressed", this.loop ? "true" : "false");
    }
    if (this.loop && this.state === "playing") {
      if (this.position < this.loopStart || this.position >= this.loopEnd) {
        this.position = this.loopStart;
        this.lastBeat = Math.floor(this.position) - 1;
        Tracks.startPlayback();
      }
    }
    this.layoutLoop();
  },

  layoutLoop() {
    if (!loopRegion) {
      return;
    }
    loopRegion.hidden = !this.loop;
    if (!this.loop) {
      return;
    }
    const beatWidth = Tracks.beatWidth();
    const start = Math.min(this.loopStart, this.loopEnd - 1);
    const end = Math.max(this.loopEnd, start + 1);
    this.loopStart = Math.max(0, start);
    this.loopEnd = end;
    loopRegion.style.left = `${this.loopStart * beatWidth}px`;
    loopRegion.style.width = `${(this.loopEnd - this.loopStart) * beatWidth}px`;
  },

  startLoopDrag(event) {
    if (!this.loop || event.button !== 0) {
      return;
    }
    const handle = event.target.closest(".loop-handle");
    const type = handle
      ? handle.classList.contains("is-left")
        ? "left"
        : "right"
      : "move";
    event.preventDefault();
    document.body.classList.add("is-dragging-loop");
    this.loopDrag = {
      type,
      startX: event.clientX,
      start: this.loopStart,
      end: this.loopEnd,
    };
  },

  moveLoopDrag(event) {
    if (!this.loopDrag) {
      return;
    }
    const delta = (event.clientX - this.loopDrag.startX) / Tracks.beatWidth();
    const minLen = 1;
    if (this.loopDrag.type === "left") {
      this.loopStart = Math.max(
        0,
        Math.min(
          this.loopDrag.end - minLen,
          Tracks.snapBeat(this.loopDrag.start + delta)
        )
      );
    } else if (this.loopDrag.type === "right") {
      this.loopEnd = Math.max(
        this.loopDrag.start + minLen,
        Tracks.snapBeat(this.loopDrag.end + delta)
      );
    } else {
      const span = this.loopDrag.end - this.loopDrag.start;
      this.loopStart = Math.max(
        0,
        Tracks.snapBeat(this.loopDrag.start + delta)
      );
      this.loopEnd = this.loopStart + span;
    }
    this.layoutLoop();
  },

  endLoopDrag() {
    if (!this.loopDrag) {
      return;
    }
    this.loopDrag = null;
    document.body.classList.remove("is-dragging-loop");
    if (this.state === "playing") {
      Tracks.startPlayback();
    }
    syncPlayhead();
  },

  startSeek(event) {
    if (Tracks.recording || event.button !== 0) {
      return false;
    }
    event.preventDefault();
    this.seek = { pointerId: event.pointerId };
    document.body.classList.add("is-seeking");
    Tracks.stopPlayback();
    this.moveSeek(event);
    return true;
  },

  moveSeek(event) {
    if (!this.seek || event.pointerId !== this.seek.pointerId) {
      return;
    }
    this.position = Math.max(
      0,
      Tracks.snapBeat(Tracks.beatAtClientX(event.clientX))
    );
    this.lastBeat = Math.floor(this.position) - 1;
    this.lastFrame = null;
    this.syncUi();
  },

  endSeek(event) {
    if (!this.seek) {
      return;
    }
    if (event && event.pointerId !== this.seek.pointerId) {
      return;
    }
    this.seek = null;
    document.body.classList.remove("is-seeking");
    if (this.state === "playing") {
      Tracks.startPlayback();
    }
    syncPlayhead();
  },

  toggleMetronome() {
    this.metronome = !this.metronome;
    if (metronomeButton) {
      metronomeButton.classList.toggle("is-active", this.metronome);
      metronomeButton.setAttribute(
        "aria-pressed",
        this.metronome ? "true" : "false"
      );
    }
  },

  clickMetronome() {
    if (!this.metronome) {
      return;
    }
    const beat = Math.floor(this.position);
    if (beat === this.lastBeat) {
      return;
    }
    this.lastBeat = beat;
    this.playClick(beat % BEATS_PER_BAR === 0);
  },

  clickCountIn() {
    if (this.countInTotal <= 0) {
      return;
    }
    const progressed = this.countInTotal - this.countInRemaining;
    const beat = Math.floor(Math.max(0, progressed));
    if (beat === this.countInLastBeat || beat >= this.countInTotal) {
      return;
    }
    this.countInLastBeat = beat;
    this.playClick(beat % BEATS_PER_BAR === 0);
  },

  playClick(accent) {
    const ctx = Sampler.context();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = accent ? 1200 : 800;
    gain.gain.setValueAtTime(accent ? 0.12 : 0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  },

  formatPosition() {
    const totalBeats = Math.floor(this.position);
    const bar = Math.floor(totalBeats / BEATS_PER_BAR) + 1;
    const beat = (totalBeats % BEATS_PER_BAR) + 1;
    return `${bar}.${beat}`;
  },

  formatTime() {
    const seconds = Math.max(0, (this.position * 60) / this.bpm);
    const mins = Math.floor(seconds / 60);
    const secs = seconds - mins * 60;
    const whole = Math.floor(secs);
    const tenths = Math.floor((secs - whole) * 10);
    return `${mins}:${String(whole).padStart(2, "0")}.${tenths}`;
  },

  syncUi() {
    playButton.disabled = this.state === "playing";
    pauseButton.disabled = this.state !== "playing";
    stopButton.disabled = this.state === "stopped" && this.position === 0;
    if (positionBarsEl && positionTimeEl) {
      positionBarsEl.textContent = this.formatPosition();
      positionTimeEl.textContent = this.formatTime();
    } else if (positionEl) {
      positionEl.textContent = `${this.formatPosition()}  ${this.formatTime()}`;
    }
    syncPlayhead();
  },
};

export function bindTransport() {
  playButton.addEventListener("click", () => Transport.play());
  pauseButton.addEventListener("click", () => Transport.pause());
  stopButton.addEventListener("click", () => Transport.stop());
  tempoInput.addEventListener("change", () => {
    Transport.setBpm(tempoInput.value);
  });
  tempoInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      Transport.setBpm(tempoInput.value);
      tempoInput.blur();
    }
  });
  loopButton.addEventListener("click", () => {
    Transport.toggleLoop();
  });
  loopRegion.addEventListener("pointerdown", (event) => {
    Transport.startLoopDrag(event);
  });
  window.addEventListener("pointermove", (event) => {
    Transport.moveLoopDrag(event);
    Transport.moveSeek(event);
  });
  window.addEventListener("pointerup", (event) => {
    Transport.endLoopDrag();
    Transport.endSeek(event);
  });
  window.addEventListener("pointercancel", (event) => {
    Transport.endLoopDrag();
    Transport.endSeek(event);
  });
  metronomeButton.addEventListener("click", () => {
    Transport.toggleMetronome();
  });
  snapButton?.addEventListener("click", () => {
    Tracks.toggleSnap();
  });
  snapGridSelect?.addEventListener("change", () => {
    Tracks.setSnapGrid(snapGridSelect.value);
  });
  Tracks.syncSnapUi?.();
}

export function togglePlayPause() {
  if (Transport.state === "playing") {
    Transport.pause();
  } else {
    Transport.play();
  }
}
