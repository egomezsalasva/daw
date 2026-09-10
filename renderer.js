const BPM = 120;
const BEATS_PER_BAR = 4;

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
  },
};

const playButton = document.getElementById("play");
const pauseButton = document.getElementById("pause");
const stopButton = document.getElementById("stop");
const positionEl = document.getElementById("position");

playButton.addEventListener("click", () => Transport.play());
pauseButton.addEventListener("click", () => Transport.pause());
stopButton.addEventListener("click", () => Transport.stop());

Transport.syncUi();
