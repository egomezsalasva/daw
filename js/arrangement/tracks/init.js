import { pinchDistance } from "../../shared/util.js";
import { timelineEl, zoomTimeline } from "../timeline.js";
import { trackUi } from "./ui.js";

const LIST_MIN_WIDTH = 96;
const LIST_MAX_WIDTH = 320;

export const initApi = {
  init() {
    this.ids.forEach((id) => this.bind(id));
    this.applyHeights();
    this.bindListResize();
    document.getElementById("addTrack").addEventListener("click", () => {
      this.add();
    });
    document.getElementById("trackRecord").addEventListener("click", () => {
      this.toggleRecord();
    });
    document.getElementById("trackRecordMode").addEventListener("click", () => {
      this.toggleKeyRecordMode();
    });
    this.bindFxChainUi?.();
    this.syncRecordUi();
    this.syncInputPanelMode?.();
    window.addEventListener("pointermove", (event) => this.moveClipDrag(event));
    window.addEventListener("pointerup", (event) => this.endClipDrag(event));
    window.addEventListener("pointercancel", (event) =>
      this.endClipDrag(event)
    );
    timelineEl.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey) {
          return;
        }
        event.preventDefault();
        zoomTimeline(event.clientX, Math.exp(-event.deltaY * 0.01));
      },
      { passive: false }
    );
    timelineEl.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length === 2) {
          trackUi.pinch = {
            distance: pinchDistance(event.touches),
            midX: (event.touches[0].clientX + event.touches[1].clientX) / 2,
          };
        }
      },
      { passive: true }
    );
    timelineEl.addEventListener(
      "touchmove",
      (event) => {
        if (!trackUi.pinch || event.touches.length !== 2) {
          return;
        }
        event.preventDefault();
        const distance = pinchDistance(event.touches);
        const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
        if (trackUi.pinch.distance > 0) {
          zoomTimeline(midX, distance / trackUi.pinch.distance);
        }
        trackUi.pinch.distance = distance;
        trackUi.pinch.midX = midX;
      },
      { passive: false }
    );
    timelineEl.addEventListener("touchend", (event) => {
      if (event.touches.length < 2) {
        trackUi.pinch = null;
      }
    });
    timelineEl.addEventListener("touchcancel", () => {
      trackUi.pinch = null;
    });
  },

  applyListWidth() {
    const list = document.querySelector(".track-list");
    if (!list) {
      return;
    }
    const width = Math.max(
      LIST_MIN_WIDTH,
      Math.min(LIST_MAX_WIDTH, this.listWidth)
    );
    this.listWidth = width;
    list.style.width = `${width}px`;
  },

  bindListResize() {
    const handle = document.querySelector(".track-list-resize");
    const list = document.querySelector(".track-list");
    if (!handle || !list) {
      return;
    }
    this.applyListWidth();
    let drag = null;

    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("is-active");
      document.body.classList.add("is-resizing-track-list");
      drag = { x: event.clientX, width: this.listWidth };
    });

    handle.addEventListener("pointermove", (event) => {
      if (!drag) {
        return;
      }
      this.listWidth = drag.width + (event.clientX - drag.x);
      this.applyListWidth();
    });

    const endDrag = (event) => {
      if (!drag) {
        return;
      }
      if (handle.hasPointerCapture(event.pointerId)) {
        handle.releasePointerCapture(event.pointerId);
      }
      handle.classList.remove("is-active");
      document.body.classList.remove("is-resizing-track-list");
      drag = null;
    };

    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("pointercancel", endDrag);
  },
};
