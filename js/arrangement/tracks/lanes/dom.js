import { Transport } from "../../transport.js";

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const lanesDomApi = {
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
      .querySelector(".track-fx-btn")
      ?.addEventListener("click", (event) => {
        event.stopPropagation();
        this.openTrackFx?.(trackId);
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
            ".fold-button, .track-mute, .track-fx-btn, .track-remove, .track-resize, .track-volume, .track-title, .track-mode, .track-title-block"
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
  headerMarkup(id, label, mode = "sampler") {
    const safe = escapeHtml(label);
    const modeValue = mode === "audio" ? "audio" : "sampler";
    return `<button type="button" class="fold-button" data-track="${id}" aria-expanded="true" aria-label="Fold ${safe}"><span class="chevron" aria-hidden="true"></span></button><div class="track-title-block"><span class="track-title" title="Drag to reorder">${safe}</span><select class="track-mode" aria-label="${safe} input mode" title="Sampler or Audio input"><option value="sampler"${modeValue === "sampler" ? " selected" : ""}>Sampler</option><option value="audio"${modeValue === "audio" ? " selected" : ""}>Audio</option></select></div><button type="button" class="knob track-volume" role="slider" aria-label="Volume ${safe}" aria-valuemin="-12" aria-valuemax="12" aria-valuenow="0" aria-valuetext="0 dB" title="Volume 0 dB"><span class="knob-face" aria-hidden="true"><span class="knob-tick"></span></span><span class="track-volume-tip" aria-hidden="true">0 dB</span></button><button type="button" class="track-fx-btn" aria-label="FX ${safe}" aria-pressed="false" title="Track FX">FX</button><button type="button" class="track-mute" aria-label="Mute ${safe}" aria-pressed="false" title="Mute">M</button><button type="button" class="track-remove" aria-label="Remove ${safe}" title="Remove">×</button><span class="track-resize" data-track="${id}"></span>`;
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
};
