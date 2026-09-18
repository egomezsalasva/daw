import { pinchDistance } from "../util.js";
import { timelineEl, zoomTimeline } from "../timeline.js";
import { trackUi } from "./ui.js";

export const initApi = {
  init() {
    this.ids.forEach((id) => this.bind(id));
    this.applyHeights();
    document.getElementById("addTrack").addEventListener("click", () => {
      this.add();
    });
    document.getElementById("trackRecord").addEventListener("click", () => {
      this.toggleRecord();
    });
    document.getElementById("trackRecordMode").addEventListener("click", () => {
      this.toggleKeyRecordMode();
    });
    this.syncRecordUi();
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
};
