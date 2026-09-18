import { FOLDED_HEIGHT, MIN_OPEN_HEIGHT } from "../constants.js";
import { trackUi } from "./ui.js";

export const lanesApi = {
  els(trackId) {
    return {
      header: document.querySelector(`.track-header[data-track="${trackId}"]`),
      lane: document.querySelector(`.track-lane[data-track="${trackId}"]`),
    };
  },
  applyHeight(trackId) {
    const { header, lane } = this.els(trackId);
    if (!header || !lane) {
      return;
    }
    const height = header.classList.contains("is-folded")
      ? FOLDED_HEIGHT
      : this.heights[trackId] || MIN_OPEN_HEIGHT;
    header.style.flexBasis = `${height}px`;
    lane.style.flexBasis = `${height}px`;
  },
  applyHeights() {
    this.ids.forEach((id) => this.applyHeight(id));
  },
  setActive(trackId) {
    this.activeId = String(trackId);
    this.ids.forEach((id) => {
      const { header, lane } = this.els(id);
      const active = id === this.activeId;
      header.classList.toggle("is-active", active);
      lane.classList.toggle("is-active", active);
    });
    this.syncRecordUi();
  },
  toggleFold(trackId) {
    const { header, lane } = this.els(trackId);
    const button = header.querySelector(".fold-button");
    const folding = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", folding ? "false" : "true");
    header.classList.toggle("is-folded", folding);
    lane.classList.toggle("is-folded", folding);
    this.applyHeight(trackId);
    requestAnimationFrame(() => {
      (this.clips[trackId] || []).forEach((clip) => {
        this.redrawClip(trackId, clip.id);
      });
    });
  },
  bind(trackId) {
    const { header, lane } = this.els(trackId);
    const button = header.querySelector(".fold-button");
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleFold(trackId);
    });
    [header, lane].forEach((el) => {
      el.addEventListener("click", (event) => {
        if (event.target.closest(".fold-button, .track-resize")) {
          return;
        }
        const clipEl = event.target.closest(".track-clip");
        if (clipEl) {
          this.selectClip(trackId, clipEl.dataset.clip);
          return;
        }
        this.selectClip(null);
        this.setActive(trackId);
      });
    });
    header.querySelectorAll(".track-resize").forEach((handle) => {
      this.bindResize(handle, trackId);
    });
    lane.querySelectorAll(".track-resize").forEach((handle) => {
      this.bindResize(handle, trackId);
    });
  },
  bindResize(handle, trackId) {
    handle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    handle.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("is-active");
      document.body.classList.add("is-resizing-track");
      trackUi.resizeState = {
        trackId,
        handle,
        startY: event.clientY,
        startHeight: this.heights[trackId] || MIN_OPEN_HEIGHT,
      };
    });
    handle.addEventListener("pointermove", (event) => {
      if (!trackUi.resizeState || trackUi.resizeState.handle !== handle) {
        return;
      }
      this.heights[trackUi.resizeState.trackId] = Math.max(
        MIN_OPEN_HEIGHT,
        trackUi.resizeState.startHeight +
          (event.clientY - trackUi.resizeState.startY)
      );
      this.applyHeight(trackUi.resizeState.trackId);
    });
    const endResize = (event) => {
      if (!trackUi.resizeState || trackUi.resizeState.handle !== handle) {
        return;
      }
      if (handle.hasPointerCapture(event.pointerId)) {
        handle.releasePointerCapture(event.pointerId);
      }
      handle.classList.remove("is-active");
      document.body.classList.remove("is-resizing-track");
      trackUi.resizeState = null;
    };
    handle.addEventListener("pointerup", endResize);
    handle.addEventListener("pointercancel", endResize);
  },
  add(title) {
    if (this.ids.length >= 16) {
      return null;
    }
    const id = String(this.nextId);
    this.nextId += 1;
    this.ids.push(id);
    this.heights[id] = 80;
    this.clips[id] = [];

    const label = title || `Track ${id}`;
    const header = document.createElement("div");
    header.className = "track-header";
    header.dataset.track = id;
    header.innerHTML = `<button type="button" class="fold-button" data-track="${id}" aria-expanded="true" aria-label="Fold ${label}"><span class="chevron" aria-hidden="true"></span></button><span class="track-title">${label}</span><span class="track-resize" data-track="${id}"></span>`;

    const lane = document.createElement("div");
    lane.className = "track-lane";
    lane.dataset.track = id;
    lane.innerHTML = `<span class="track-resize" data-track="${id}"></span>`;

    document.getElementById("addTrack").before(header);
    document.querySelector(".lanes").append(lane);
    this.bind(id);
    this.applyHeight(id);
    this.setActive(id);
    return id;
  },
};
