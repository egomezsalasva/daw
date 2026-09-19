import { Nts } from "./nts.js";
import { Sampler } from "./sampler/core.js";
import { Tracks } from "./tracks/core.js";

const RACK_MIN_HEIGHT = 120;
const RACK_DEFAULT_HEIGHT = 160;
/** Leave room for transport + a usable timeline strip. */
const WORKSPACE_MIN = 160;

export const Rack = {
  tab: "nts",
  /** Space auditions the sampler when true; otherwise transport play/pause. */
  spaceAuditions: false,
  height: RACK_DEFAULT_HEIGHT,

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
    const ntsFocus = tab === "nts";
    const samplerFocus = tab === "sampler";
    document.getElementById("ntsMonitor")?.toggleAttribute("hidden", !ntsFocus);
    document
      .getElementById("sampler")
      ?.toggleAttribute("hidden", !samplerFocus);
    document
      .getElementById("audioBrowser")
      ?.toggleAttribute("hidden", !audioFocus);
  },

  maxHeight() {
    const shell = document.querySelector(".sampler-shell");
    const rack = document.querySelector(".sampler-rack");
    if (!shell || !rack) {
      return window.innerHeight - WORKSPACE_MIN;
    }
    const shellExtra = shell.getBoundingClientRect().height - rack.offsetHeight;
    return Math.max(
      RACK_MIN_HEIGHT,
      window.innerHeight - WORKSPACE_MIN - shellExtra
    );
  },

  applyHeight() {
    const rack = document.querySelector(".sampler-rack");
    if (!rack) {
      return;
    }
    const height = Math.max(
      RACK_MIN_HEIGHT,
      Math.min(this.maxHeight(), this.height)
    );
    this.height = height;
    rack.style.height = `${height}px`;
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
    Rack.applyHeight();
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
  bindSamplerResize();
  bindReverbKnob();
  bindVolumeKnob();
  Sampler.syncVolumeKnob();
  Sampler.syncReverbKnob();
}

function bindSamplerResize() {
  const handle = document.querySelector(".sampler-resize");
  if (!handle) {
    return;
  }
  Rack.applyHeight();
  let drag = null;

  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("is-active");
    document.body.classList.add("is-resizing-sampler");
    drag = { y: event.clientY, height: Rack.height };
  });

  handle.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    Rack.height = drag.height - (event.clientY - drag.y);
    Rack.applyHeight();
  });

  const endDrag = (event) => {
    if (!drag) {
      return;
    }
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    handle.classList.remove("is-active");
    document.body.classList.remove("is-resizing-sampler");
    drag = null;
  };

  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);

  window.addEventListener("resize", () => {
    Rack.applyHeight();
  });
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
    drag = { y: event.clientY, value: Sampler.volumeDb };
  });
  knob.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    Sampler.setVolumeDb(drag.value - (event.clientY - drag.y) / 6);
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
