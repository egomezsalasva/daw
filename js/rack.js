import { Nts } from "./nts.js";
import { Sampler } from "./sampler/core.js";
import { Tracks } from "./tracks/core.js";

export const Rack = {
  tab: "nts",
  /** Space auditions the sampler when true; otherwise transport play/pause. */
  spaceAuditions: false,

  setTab(tab) {
    this.tab = tab;
    if (tab === "sampler") {
      this.spaceAuditions = true;
    }
    document.querySelectorAll(".rack-tab").forEach((button) => {
      const selected = button.dataset.tab === tab;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", selected ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("is-open", panel.dataset.panel === tab);
    });
    const audioFocus = tab === "audio";
    document.getElementById("sampler")?.toggleAttribute("hidden", audioFocus);
    document
      .getElementById("audioBrowser")
      ?.toggleAttribute("hidden", !audioFocus);
  },
};

export function bindRack() {
  document.querySelectorAll(".rack-tab").forEach((button) => {
    button.addEventListener("click", () => Rack.setTab(button.dataset.tab));
  });
  document.getElementById("samplePlay").addEventListener("click", () => {
    Nts.stopRadio();
    Sampler.playSample();
  });
  document.getElementById("sampleStop").addEventListener("click", () => {
    Sampler.stopPlayback();
  });
  document.getElementById("pitchToggle").addEventListener("click", () => {
    Sampler.togglePitchKeys();
  });
  document
    .getElementById("sliceSensitivity")
    .addEventListener("input", (event) => {
      if (Tracks.setSelectedTransientStep(event.target.value)) {
        return;
      }
      Sampler.setTransientStep(event.target.value);
    });
  document.querySelector(".sampler-fx")?.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
    },
    { passive: false }
  );
  bindReverbKnob();
  bindVolumeKnob();
  Sampler.syncVolumeKnob();
  Sampler.syncReverbKnob();
}

function bindVolumeKnob() {
  const knob = document.getElementById("sampleVolume");
  if (!knob) {
    return;
  }
  let drag = null;
  knob.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    knob.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, value: Sampler.volumeDb };
  });
  knob.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    Sampler.setVolumeDb(drag.value + (event.clientX - drag.x) / 6);
  });
  const endDrag = () => {
    drag = null;
  };
  knob.addEventListener("pointerup", endDrag);
  knob.addEventListener("pointercancel", endDrag);
  knob.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 1 : 0.5;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      Sampler.setVolumeDb(Sampler.volumeDb + step);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      Sampler.setVolumeDb(Sampler.volumeDb - step);
    } else if (event.key === "Home") {
      event.preventDefault();
      Sampler.setVolumeDb(0);
    } else if (event.key === "End") {
      event.preventDefault();
      Sampler.setVolumeDb(12);
    }
  });
  knob.addEventListener("dblclick", () => {
    Sampler.setVolumeDb(0);
  });
}

function bindReverbKnob() {
  const knob = document.getElementById("sliceReverb");
  if (!knob) {
    return;
  }
  let drag = null;
  knob.addEventListener("pointerdown", (event) => {
    if (knob.disabled || event.button !== 0) {
      return;
    }
    event.preventDefault();
    knob.setPointerCapture(event.pointerId);
    drag = { y: event.clientY, value: Sampler.reverbForSelected() };
  });
  knob.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    Sampler.setSelectedReverb(drag.value - (event.clientY - drag.y) / 120);
  });
  const endDrag = () => {
    drag = null;
  };
  knob.addEventListener("pointerup", endDrag);
  knob.addEventListener("pointercancel", endDrag);
  knob.addEventListener("keydown", (event) => {
    if (knob.disabled) {
      return;
    }
    const step = event.shiftKey ? 0.1 : 0.05;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      Sampler.setSelectedReverb(Sampler.reverbForSelected() + step);
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      Sampler.setSelectedReverb(Sampler.reverbForSelected() - step);
    } else if (event.key === "Home") {
      event.preventDefault();
      Sampler.setSelectedReverb(0);
    } else if (event.key === "End") {
      event.preventDefault();
      Sampler.setSelectedReverb(1);
    }
  });
}
