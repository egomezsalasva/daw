import { Nts } from "./nts.js";
import { Sampler } from "./sampler/core.js";
import { Tracks } from "./tracks/core.js";

export const Rack = {
  tab: "nts",

  setTab(tab) {
    this.tab = tab;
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
  bindReverbKnob();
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
  knob.addEventListener(
    "wheel",
    (event) => {
      if (knob.disabled) {
        return;
      }
      event.preventDefault();
      Sampler.setSelectedReverb(
        Sampler.reverbForSelected() - event.deltaY * 0.002
      );
    },
    { passive: false }
  );
}
