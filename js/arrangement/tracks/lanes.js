import { FOLDED_HEIGHT, MIN_OPEN_HEIGHT } from "../../shared/constants.js";
import { Sampler } from "../../sampler/editor/core.js";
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
      header?.classList.toggle("is-active", active);
      lane?.classList.toggle("is-active", active);
    });
    this.syncRecordUi();
    this.syncInputPanelMode?.();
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
  syncVolumeUi(trackId) {
    const { header } = this.els(trackId);
    const knob = header?.querySelector(".track-volume");
    if (!knob) {
      return;
    }
    const db = this.clampVolumeDb(
      Number.isFinite(this.volumeDb[trackId]) ? this.volumeDb[trackId] : 0
    );
    const label = this.formatVolumeDb(db);
    // -12…+12 so 0 dB sits at the visual center of the knob.
    knob.style.setProperty("--knob", String((db + 12) / 24));
    knob.setAttribute("aria-valuenow", String(Math.round(db * 10) / 10));
    knob.setAttribute("aria-valuetext", label);
    knob.title = `Volume ${label}`;
    const tip = knob.querySelector(".track-volume-tip");
    if (tip) {
      tip.textContent = label;
    }
  },
  showVolumeTip(trackId) {
    const { header } = this.els(trackId);
    const knob = header?.querySelector(".track-volume");
    if (!knob) {
      return;
    }
    if (knob._tipHide) {
      clearTimeout(knob._tipHide);
      knob._tipHide = null;
    }
    this.syncVolumeUi(trackId);
    knob.classList.add("is-tip");
  },
  hideVolumeTip(trackId, delay = 600) {
    const { header } = this.els(trackId);
    const knob = header?.querySelector(".track-volume");
    if (!knob) {
      return;
    }
    if (knob._tipHide) {
      clearTimeout(knob._tipHide);
    }
    knob._tipHide = setTimeout(() => {
      knob.classList.remove("is-tip");
      knob._tipHide = null;
    }, delay);
  },
  setVolume(trackId, value) {
    const id = String(trackId);
    const next = this.clampVolumeDb(value);
    this.volumeDb[id] = next;
    this.syncVolumeUi(id);
    if (this.trackGains[id]) {
      this.trackGains[id].gain.value = this.muted[id] ? 0 : this.volumeGain(id);
    }
  },
  bindVolumeKnob(trackId) {
    const { header } = this.els(trackId);
    const knob = header?.querySelector(".track-volume");
    if (!knob) {
      return;
    }
    let drag = null;
    knob.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      knob.setPointerCapture(event.pointerId);
      drag = {
        y: event.clientY,
        value: this.clampVolumeDb(
          Number.isFinite(this.volumeDb[trackId]) ? this.volumeDb[trackId] : 0
        ),
      };
      this.showVolumeTip(trackId);
    });
    knob.addEventListener("pointermove", (event) => {
      if (!drag) {
        return;
      }
      this.setVolume(trackId, drag.value - (event.clientY - drag.y) / 6);
      this.showVolumeTip(trackId);
    });
    const endDrag = () => {
      if (!drag) {
        return;
      }
      drag = null;
      this.hideVolumeTip(trackId);
    };
    knob.addEventListener("pointerup", endDrag);
    knob.addEventListener("pointercancel", endDrag);
    knob.addEventListener("click", (event) => {
      event.stopPropagation();
      this.showVolumeTip(trackId);
      this.hideVolumeTip(trackId);
    });
    knob.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 1 : 0.5;
      const current = this.clampVolumeDb(
        Number.isFinite(this.volumeDb[trackId]) ? this.volumeDb[trackId] : 0
      );
      if (event.key === "ArrowUp" || event.key === "ArrowRight") {
        event.preventDefault();
        this.setVolume(trackId, current + step);
        this.showVolumeTip(trackId);
        this.hideVolumeTip(trackId);
      } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
        event.preventDefault();
        this.setVolume(trackId, current - step);
        this.showVolumeTip(trackId);
        this.hideVolumeTip(trackId);
      } else if (event.key === "Home") {
        event.preventDefault();
        this.setVolume(trackId, -12);
        this.showVolumeTip(trackId);
        this.hideVolumeTip(trackId);
      } else if (event.key === "End") {
        event.preventDefault();
        this.setVolume(trackId, 12);
        this.showVolumeTip(trackId);
        this.hideVolumeTip(trackId);
      }
    });
    knob.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      this.setVolume(trackId, 0);
      this.showVolumeTip(trackId);
      this.hideVolumeTip(trackId);
    });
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
    delete this.volumeDb[id];
    delete this.trackGains[id];
    delete this.inputMode?.[id];
    delete this.fxChains?.[id];
    if (this.activeId === id) {
      this.setActive(this.ids[0]);
    }
    if (Transport.state === "playing") {
      this.startPlayback();
    }
  },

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
    header.querySelector(".track-mode")?.addEventListener("click", (event) => {
      event.stopPropagation();
    });
    header.querySelector(".track-mode")?.addEventListener("change", (event) => {
      event.stopPropagation();
      this.setTrackInputMode(trackId, event.target.value);
    });
    this.bindVolumeKnob(trackId);
    this.bindReorder(trackId);
    [header, lane].forEach((el) => {
      el.addEventListener("click", (event) => {
        if (
          event.target.closest(
            ".fold-button, .track-mute, .track-remove, .track-resize, .track-volume, .track-title, .track-mode, .track-title-block"
          )
        ) {
          return;
        }
        const clipEl = event.target.closest(".track-clip");
        if (clipEl) {
          // Selection is handled on clip pointerdown (shift / alt multi-select).
          return;
        }
        if (event.altKey) {
          this.selectAllClipsOnTrack?.(trackId);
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
    this.syncVolumeUi(trackId);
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
  headerMarkup(id, label, mode = "sampler") {
    const safe = escapeHtml(label);
    const modeValue = mode === "audio" ? "audio" : "sampler";
    return `<button type="button" class="fold-button" data-track="${id}" aria-expanded="true" aria-label="Fold ${safe}"><span class="chevron" aria-hidden="true"></span></button><div class="track-title-block"><span class="track-title" title="Drag to reorder">${safe}</span><select class="track-mode" aria-label="${safe} input mode" title="Sampler or Audio input"><option value="sampler"${modeValue === "sampler" ? " selected" : ""}>Sampler</option><option value="audio"${modeValue === "audio" ? " selected" : ""}>Audio</option></select></div><button type="button" class="knob track-volume" role="slider" aria-label="Volume ${safe}" aria-valuemin="-12" aria-valuemax="12" aria-valuenow="0" aria-valuetext="0 dB" title="Volume 0 dB"><span class="knob-face" aria-hidden="true"><span class="knob-tick"></span></span><span class="track-volume-tip" aria-hidden="true">0 dB</span></button><button type="button" class="track-mute" aria-label="Mute ${safe}" aria-pressed="false" title="Mute">M</button><button type="button" class="track-remove" aria-label="Remove ${safe}" title="Remove">×</button><span class="track-resize" data-track="${id}"></span>`;
  },
  add(title) {
    if (this.ids.length >= 16) {
      return null;
    }
    const id = String(this.nextId);
    this.nextId += 1;
    this.mountTrack(id, title || `Track ${id}`);
    this.heights[id] = 80;
    this.volumeDb[id] = 0;
    this.inputMode[id] = "sampler";
    this.fxChains[id] = [];
    this.clips[id] = [];
    this.applyHeight(id);
    this.setActive(id);
    return id;
  },

  mountTrack(id, title) {
    const trackId = String(id);
    if (!this.ids.includes(trackId)) {
      this.ids.push(trackId);
    }
    if (!Array.isArray(this.clips[trackId])) {
      this.clips[trackId] = [];
    }
    if (!Number.isFinite(this.heights[trackId])) {
      this.heights[trackId] = 80;
    }
    if (!Number.isFinite(this.volumeDb[trackId])) {
      this.volumeDb[trackId] = 0;
    }
    if (!this.inputMode) {
      this.inputMode = {};
    }
    if (this.inputMode[trackId] !== "audio") {
      this.inputMode[trackId] = this.inputMode[trackId] || "sampler";
    }
    if (!this.fxChains) {
      this.fxChains = {};
    }
    if (!Array.isArray(this.fxChains[trackId])) {
      this.fxChains[trackId] = [];
    }

    const label = title || `Track ${trackId}`;
    const header = document.createElement("div");
    header.className = "track-header";
    header.dataset.track = trackId;
    header.innerHTML = this.headerMarkup(
      trackId,
      label,
      this.inputMode[trackId]
    );

    const lane = document.createElement("div");
    lane.className = "track-lane";
    lane.dataset.track = trackId;
    lane.innerHTML = `<span class="track-resize" data-track="${trackId}"></span>`;

    document.getElementById("addTrack").before(header);
    document.querySelector(".lanes").append(lane);
    this.bind(trackId);
    return trackId;
  },

  clearTracksDom() {
    this.ids.forEach((id) => {
      const { header, lane } = this.els(id);
      header?.remove();
      lane?.remove();
    });
  },

  async loadSong(data) {
    const tracks = data?.tracks;
    if (!tracks || !Array.isArray(tracks.ids) || tracks.ids.length === 0) {
      return;
    }

    if (this.recording) {
      this.stopRecord();
    }
    this.stopPlayback();
    this.selectClip(null);
    this.undoStack = [];
    this.redoStack = [];
    this.pending = null;

    this.clearTracksDom();
    this.ids = [];
    this.clips = {};
    this.heights = {};
    this.muted = {};
    this.volumeDb = {};
    this.inputMode = {};
    this.fxChains = {};
    this.trackGains = {};

    this.nextId = Math.max(1, Number(tracks.nextId) || 1);
    this.nextClip = Math.max(1, Number(tracks.nextClip) || 1);
    this.listWidth = Math.max(
      96,
      Math.min(320, Number(tracks.listWidth) || 180)
    );
    this.applyListWidth?.();

    const clipWavs = data.clipWavs || {};
    const buffers = {};
    const ctx = Sampler.context();
    await ctx.resume();
    for (const [clipId, wav] of Object.entries(clipWavs)) {
      try {
        const bytes = wav.buffer.slice(
          wav.byteOffset,
          wav.byteOffset + wav.byteLength
        );
        buffers[String(clipId)] = await ctx.decodeAudioData(bytes.slice(0));
      } catch {
        // Skip a clip that no longer decodes.
      }
    }

    const ids = tracks.ids.map(String).slice(0, 16);
    ids.forEach((id, index) => {
      this.inputMode[id] =
        tracks.inputMode?.[id] === "audio" ? "audio" : "sampler";
      this.setFxChain?.(id, tracks.fxChains?.[id] || []);
      this.mountTrack(id, `Track ${index + 1}`);
      this.heights[id] = Math.max(40, Number(tracks.heights?.[id]) || 80);
      this.volumeDb[id] = this.clampVolumeDb(
        Number.isFinite(tracks.volumeDb?.[id]) ? tracks.volumeDb[id] : 0
      );
      this.muted[id] = Boolean(tracks.muted?.[id]);
      this.clips[id] = [];
      this.applyHeight(id);
      this.syncMuteUi(id);
      this.syncVolumeUi(id);
    });

    ids.forEach((trackId) => {
      (tracks.clips?.[trackId] || []).forEach((entry) => {
        const buffer = buffers[String(entry.id)];
        if (!buffer) {
          return;
        }
        const clip = {
          id: String(entry.id),
          buffer,
          startBeat: Math.max(0, Number(entry.startBeat) || 0),
          offset: Math.max(0, Number(entry.offset) || 0),
          duration: Math.max(0.05, Number(entry.duration) || buffer.duration),
          rate: Number(entry.rate) > 0 ? Number(entry.rate) : 1,
          z: Number.isFinite(entry.z) ? Number(entry.z) : 0,
          warps: Array.isArray(entry.warps)
            ? entry.warps.map((warp) => ({ ...warp }))
            : [],
          transientStep:
            entry.transientStep == null ? 1 : Number(entry.transientStep) || 1,
          transientCandidates: null,
        };
        this.prepareClipTransients(clip);
        this.clips[trackId].push(clip);
        this.mountClipEl(trackId, clip);
      });
    });

    const active =
      tracks.activeId && this.ids.includes(String(tracks.activeId))
        ? String(tracks.activeId)
        : this.ids[0];
    this.setActive(active);
    this.layoutClips();
    this.ids.forEach((id) => {
      (this.clips[id] || []).forEach((clip) => {
        this.redrawClip(id, clip.id);
      });
    });
  },
};
