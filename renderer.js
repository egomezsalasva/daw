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
