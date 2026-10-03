import {
  BARS_VISIBLE,
  BEATS_PER_BAR,
  MAX_BEATS_VISIBLE,
  MIN_BEATS_VISIBLE,
  view,
} from "./constants.js";
import { Transport } from "./transport.js";
import { Tracks } from "./tracks/core.js";

export const timelineEl = document.getElementById("timeline");
const timelineInner = document.getElementById("timelineInner");
const playheadEl = document.getElementById("playhead");
const rulerEl = document.getElementById("ruler");

export function renderRuler(barCount) {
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

export function syncPlayhead() {
  const viewportWidth = timelineEl.clientWidth;
  if (viewportWidth === 0) {
    return;
  }

  const beatWidth = viewportWidth / view.beatsVisible;
  const barsNeeded = Math.max(
    BARS_VISIBLE,
    Math.ceil(Tracks.farthestBeat() / BEATS_PER_BAR) + 2
  );
  const contentWidth = barsNeeded * BEATS_PER_BAR * beatWidth;

  // 1/8 bar = 0.5 beats (with 4/4). Finer snap sizes draw an extra layer.
  const eighthBeats = BEATS_PER_BAR / 8;
  const sixteenthBeats = BEATS_PER_BAR / 16;
  const thirtySecondBeats = BEATS_PER_BAR / 32;
  const sixtyFourthBeats = BEATS_PER_BAR / 64;
  const snapGrid =
    Tracks.snapEnabled && Number(Tracks.snapGrid) > 0
      ? Number(Tracks.snapGrid)
      : eighthBeats;
  const gridBeats = Math.min(snapGrid, eighthBeats);
  const gridWidth = beatWidth * gridBeats;
  const showFinerGrid =
    Tracks.snapEnabled && snapGrid < eighthBeats - 0.0001 && gridWidth >= 2;
  // Finer grids get stronger lines so the active subdivision stays readable.
  let gridLine = "rgb(255 255 255 / 12%)";
  if (snapGrid <= sixtyFourthBeats + 0.0001) {
    gridLine = "rgb(255 255 255 / 28%)";
  } else if (snapGrid <= thirtySecondBeats + 0.0001) {
    gridLine = "rgb(255 255 255 / 20%)";
  } else if (snapGrid <= sixteenthBeats + 0.0001) {
    gridLine = "rgb(255 255 255 / 14%)";
  }

  timelineInner.style.width = `${contentWidth}px`;
  timelineInner.style.setProperty("--beat-width", `${beatWidth}px`);
  timelineInner.style.setProperty(
    "--eighth-width",
    `${beatWidth * eighthBeats}px`
  );
  timelineInner.style.setProperty("--grid-width", `${gridWidth}px`);
  timelineInner.style.setProperty("--grid-line", gridLine);
  timelineInner.style.setProperty(
    "--bar-width",
    `${beatWidth * BEATS_PER_BAR}px`
  );
  timelineInner.classList.toggle("show-eighths", beatWidth >= 16);
  timelineInner.classList.toggle("show-grid-sub", showFinerGrid);

  const playheadX = Transport.position * beatWidth;
  playheadEl.style.transform = `translateX(${playheadX}px)`;
  renderRuler(barsNeeded);

  if (Transport.state === "playing") {
    const viewLeft = timelineEl.scrollLeft;
    const viewRight = viewLeft + viewportWidth;
    if (playheadX > viewRight) {
      timelineEl.scrollLeft = playheadX - viewportWidth;
    } else if (playheadX < viewLeft) {
      timelineEl.scrollLeft = playheadX;
    }
  }
  Tracks.layoutClips();
  Transport.layoutLoop();
}

export function zoomTimeline(clientX, factor) {
  const rect = timelineEl.getBoundingClientRect();
  const viewportWidth = timelineEl.clientWidth;
  if (viewportWidth <= 0) {
    return;
  }
  const oldWidth = viewportWidth / view.beatsVisible;
  const anchorBeat = (timelineEl.scrollLeft + (clientX - rect.left)) / oldWidth;
  view.beatsVisible = Math.min(
    MAX_BEATS_VISIBLE,
    Math.max(MIN_BEATS_VISIBLE, view.beatsVisible / factor)
  );
  syncPlayhead();
  const newWidth = viewportWidth / view.beatsVisible;
  timelineEl.scrollLeft = Math.max(
    0,
    anchorBeat * newWidth - (clientX - rect.left)
  );
}

export function bindTimeline() {
  const trackListEl = document.querySelector(".track-list");
  new ResizeObserver(() => {
    Tracks.applyHeights();
    syncPlayhead();
  }).observe(trackListEl);
  new ResizeObserver(() => syncPlayhead()).observe(timelineEl);

  const beginSeek = (event) => {
    if (event.target.closest(".loop-bar, .track-clip, .track-resize")) {
      return;
    }
    if (Transport.startSeek(event)) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  };
  playheadEl.addEventListener("pointerdown", beginSeek);
  rulerEl.addEventListener("pointerdown", beginSeek);
  timelineInner
    .querySelector(".lanes")
    ?.addEventListener("pointerdown", beginSeek);
}
