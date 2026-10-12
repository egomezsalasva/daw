import { FOLDED_HEIGHT, MIN_OPEN_HEIGHT } from "../../../shared/constants.js";
import { trackUi } from "../ui.js";

export const lanesHeightApi = {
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
};
