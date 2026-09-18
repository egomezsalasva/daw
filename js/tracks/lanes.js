import { FOLDED_HEIGHT, MIN_OPEN_HEIGHT } from "../constants.js";
import { Transport } from "../transport.js";
import { trackUi } from "./ui.js";

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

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
  syncMuteUi(trackId) {
    const { header, lane } = this.els(trackId);
    const muted = Boolean(this.muted[trackId]);
    header?.classList.toggle("is-muted", muted);
    lane?.classList.toggle("is-muted", muted);
    const button = header?.querySelector(".track-mute");
    if (button) {
      button.classList.toggle("is-on", muted);
      button.setAttribute("aria-pressed", muted ? "true" : "false");
    }
  },
  toggleMute(trackId) {
    const id = String(trackId);
    this.pushHistory();
    this.muted[id] = !this.muted[id];
    this.syncMuteUi(id);
    if (Transport.state === "playing") {
      this.startPlayback();
    }
  },
  remove(trackId) {
    const id = String(trackId);
    if (this.ids.length <= 1 || !this.ids.includes(id)) {
      return;
    }
    if (this.recording && this.activeId === id) {
      this.stopRecord();
    }
    if (this.selected?.trackId === id) {
      this.selectClip(null);
    }
    const { header, lane } = this.els(id);
    header?.remove();
    lane?.remove();
    this.ids = this.ids.filter((entry) => entry !== id);
    delete this.clips[id];
    delete this.heights[id];
    delete this.muted[id];
    if (this.activeId === id) {
      this.setActive(this.ids[0]);
    }
    if (Transport.state === "playing") {
      this.startPlayback();
    }
  },
  bind(trackId) {
    const { header, lane } = this.els(trackId);
    const button = header.querySelector(".fold-button");
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleFold(trackId);
    });
    header.querySelector(".track-mute")?.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleMute(trackId);
    });
    header
      .querySelector(".track-remove")
      ?.addEventListener("click", (event) => {
        event.stopPropagation();
        this.remove(trackId);
      });
    [header, lane].forEach((el) => {
      el.addEventListener("click", (event) => {
        if (
          event.target.closest(
            ".fold-button, .track-mute, .track-remove, .track-resize"
          )
        ) {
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
    this.syncMuteUi(trackId);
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
  headerMarkup(id, label) {
    const safe = escapeHtml(label);
    return `<button type="button" class="fold-button" data-track="${id}" aria-expanded="true" aria-label="Fold ${safe}"><span class="chevron" aria-hidden="true"></span></button><span class="track-title">${safe}</span><button type="button" class="track-mute" aria-label="Mute ${safe}" aria-pressed="false" title="Mute">M</button><button type="button" class="track-remove" aria-label="Remove ${safe}" title="Remove">×</button><span class="track-resize" data-track="${id}"></span>`;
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
    header.innerHTML = this.headerMarkup(id, label);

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
