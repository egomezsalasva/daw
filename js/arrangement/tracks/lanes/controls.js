import { Transport } from "../../transport.js";

export const lanesControlsApi = {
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
};
