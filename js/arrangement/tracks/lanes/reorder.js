import { trackUi } from "../ui.js";

export const lanesReorderApi = {
  /** Move a track to a new index in the list (0 = top). */
  reorderTrack(trackId, toIndex) {
    const id = String(trackId);
    const from = this.ids.indexOf(id);
    if (from < 0) {
      return false;
    }
    const next = Math.max(0, Math.min(this.ids.length - 1, Number(toIndex)));
    if (!Number.isFinite(next) || from === next) {
      return false;
    }
    this.ids.splice(from, 1);
    this.ids.splice(next, 0, id);
    this.syncTrackOrder();
    this.setActive(id);
    return true;
  },

  syncTrackOrder() {
    const addBtn = document.getElementById("addTrack");
    const lanesRoot = document.querySelector(".lanes");
    if (!addBtn || !lanesRoot) {
      return;
    }
    this.ids.forEach((id) => {
      const { header, lane } = this.els(id);
      if (header) {
        addBtn.before(header);
      }
      if (lane) {
        lanesRoot.append(lane);
      }
    });
  },

  orderIdsAtY(clientY, dragId) {
    const id = String(dragId);
    const others = this.ids.filter((entry) => entry !== id);
    let insert = others.length;
    for (let i = 0; i < others.length; i += 1) {
      const { header } = this.els(others[i]);
      if (!header) {
        continue;
      }
      const rect = header.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        insert = i;
        break;
      }
    }
    const next = others.slice();
    next.splice(insert, 0, id);
    return next;
  },

  bindReorder(trackId) {
    const { header } = this.els(trackId);
    const title = header?.querySelector(".track-title");
    if (!header || !title) {
      return;
    }
    title.title = "Drag to reorder";
    title.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || this.ids.length < 2) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      title.setPointerCapture(event.pointerId);
      trackUi.reorder = {
        trackId: String(trackId),
        pointerId: event.pointerId,
        startY: event.clientY,
        fromIndex: this.ids.indexOf(String(trackId)),
        moved: false,
      };
      header.classList.add("is-reordering");
      document.body.classList.add("is-reordering-track");
    });
    const onMove = (event) => {
      const drag = trackUi.reorder;
      if (!drag || drag.trackId !== String(trackId)) {
        return;
      }
      if (Math.abs(event.clientY - drag.startY) > 4) {
        drag.moved = true;
      }
      if (!drag.moved) {
        return;
      }
      const next = this.orderIdsAtY(event.clientY, drag.trackId);
      if (next.join("\0") === this.ids.join("\0")) {
        return;
      }
      this.ids = next;
      this.syncTrackOrder();
      // Header node moved; keep highlight on the dragged track.
      document
        .querySelectorAll(".track-header.is-reordering")
        .forEach((el) => el.classList.remove("is-reordering"));
      this.els(drag.trackId).header?.classList.add("is-reordering");
    };
    const onEnd = (event) => {
      const drag = trackUi.reorder;
      if (!drag || drag.trackId !== String(trackId)) {
        return;
      }
      if (title.hasPointerCapture(event.pointerId)) {
        title.releasePointerCapture(event.pointerId);
      }
      document
        .querySelectorAll(".track-header.is-reordering")
        .forEach((el) => el.classList.remove("is-reordering"));
      document.body.classList.remove("is-reordering-track");
      if (!drag.moved) {
        this.selectClip(null);
        this.setActive(trackId);
      } else {
        this.setActive(drag.trackId);
      }
      trackUi.reorder = null;
    };
    title.addEventListener("pointermove", onMove);
    title.addEventListener("pointerup", onEnd);
    title.addEventListener("pointercancel", onEnd);
  },
};
