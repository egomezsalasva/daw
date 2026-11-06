import { SampleRecordings } from "./sample-recordings/index.js";
import { Nts } from "./nts.js";
import { Samplette } from "./samplette/index.js";
import { Sampler } from "./editor/core.js";
import { Tracks } from "../arrangement/tracks/core.js";

const RACK_MIN_HEIGHT = 120;
const RACK_DEFAULT_HEIGHT = 280;
/** Leave room for transport + a usable timeline strip. */
const WORKSPACE_MIN = 160;

export const Rack = {
  tab: "sources",
  source: "nts",
  /** Space auditions the sampler when true; otherwise transport play/pause. */
  spaceAuditions: false,
  height: RACK_DEFAULT_HEIGHT,

  setSource(source) {
    if (source !== "nts" && source !== "samplette") {
      return;
    }
    this.source = source;
    document.querySelectorAll(".source-pick-btn").forEach((button) => {
      const selected = button.dataset.source === source;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", selected ? "true" : "false");
    });
    document.querySelectorAll(".source-panel").forEach((panel) => {
      const open = panel.dataset.sourcePanel === source;
      panel.classList.toggle("is-open", open);
      panel.toggleAttribute("hidden", !open);
    });
    document.querySelectorAll(".source-view").forEach((view) => {
      const open = view.dataset.sourceView === source;
      view.classList.toggle("is-open", open);
      view.toggleAttribute("hidden", !open);
    });
    document
      .querySelector(".nts")
      ?.classList.toggle("is-samplette", source === "samplette");
    if (source === "samplette") {
      Samplette.loadLovs();
    }
  },

  setTab(tab) {
    this.tab = tab;
    // Space auditions only while the Sampler tab is focused.
    this.spaceAuditions = tab === "sampler";
    document.querySelectorAll(".rack-tab").forEach((button) => {
      const selected = button.dataset.tab === tab;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", selected ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("is-open", panel.dataset.panel === tab);
    });
    const sourcesFocus = tab === "sources";
    const audioFocus = tab === "audio";
    const samplerFocus = tab === "sampler";
    document
      .getElementById("sourcesMonitor")
      ?.toggleAttribute("hidden", !sourcesFocus);
    document
      .getElementById("sampler")
      ?.toggleAttribute("hidden", !samplerFocus);
    document
      .getElementById("audioBrowser")
      ?.toggleAttribute("hidden", !audioFocus);
    if (sourcesFocus) {
      this.setSource(this.source);
    }
    if (audioFocus) {
      SampleRecordings.syncMetaPanel();
    }
    // FX panel only opens via the track FX button — never with rack tabs.
    Tracks.closeTrackFx?.();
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
  document.querySelectorAll(".source-pick-btn").forEach((button) => {
    button.addEventListener("click", () =>
      Rack.setSource(button.dataset.source)
    );
  });
  document.getElementById("samplePlay").addEventListener("click", () => {
    Nts.stopRadio();
    Samplette.stopPlayback();
    Sampler.playSample();
  });
  document.getElementById("sampleStop").addEventListener("click", () => {
    Sampler.stopPlayback();
  });
  document.getElementById("pitchToggle").addEventListener("click", () => {
    Sampler.togglePitchKeys();
    Rack.applyHeight();
  });
  document.getElementById("batchToggle")?.addEventListener("click", () => {
    Sampler.toggleBatchPanel();
  });
  document.getElementById("batchClose")?.addEventListener("click", () => {
    Sampler.closeBatchPanel();
  });
  document.getElementById("batchClear")?.addEventListener("click", () => {
    Sampler.clearBatchStarts();
  });
  document.getElementById("batchNew")?.addEventListener("click", () => {
    Sampler.newBatch();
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
  bindVelocityKnob();
  bindFreqSlider();
  Sampler.syncVolumeKnob();
  Sampler.syncReverbKnob();
  Sampler.syncVelocityKnob();
  Sampler.syncFilterUi();
  Rack.setSource(Rack.source);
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

function showKnobTip(knob) {
  if (!knob) {
    return;
  }
  if (knob._tipHide) {
    clearTimeout(knob._tipHide);
    knob._tipHide = null;
  }
  knob.classList.add("is-tip");
}

function hideKnobTip(knob, delay = 600) {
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
    Sampler.syncVolumeKnob();
    showKnobTip(knob);
  });
  knob.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    Sampler.setVolumeDb(drag.value - (event.clientY - drag.y) / 6);
    showKnobTip(knob);
  });
  const endDrag = () => {
    if (!drag) {
      return;
    }
    drag = null;
    hideKnobTip(knob);
  };
  knob.addEventListener("pointerup", endDrag);
  knob.addEventListener("pointercancel", endDrag);
  knob.addEventListener("click", () => {
    Sampler.syncVolumeKnob();
    showKnobTip(knob);
    hideKnobTip(knob);
  });
  knob.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 1 : 0.5;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      Sampler.setVolumeDb(Sampler.volumeDb + step);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      Sampler.setVolumeDb(Sampler.volumeDb - step);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "Home") {
      event.preventDefault();
      Sampler.setVolumeDb(0);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "End") {
      event.preventDefault();
      Sampler.setVolumeDb(12);
      showKnobTip(knob);
      hideKnobTip(knob);
    }
  });
  knob.addEventListener("dblclick", () => {
    Sampler.setVolumeDb(0);
    showKnobTip(knob);
    hideKnobTip(knob);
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
    Sampler.syncReverbKnob();
    showKnobTip(knob);
  });
  knob.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    Sampler.setSelectedReverb(drag.value - (event.clientY - drag.y) / 120);
    showKnobTip(knob);
  });
  const endDrag = () => {
    if (!drag) {
      return;
    }
    drag = null;
    hideKnobTip(knob);
  };
  knob.addEventListener("pointerup", endDrag);
  knob.addEventListener("pointercancel", endDrag);
  knob.addEventListener("click", () => {
    if (knob.disabled) {
      return;
    }
    Sampler.syncReverbKnob();
    showKnobTip(knob);
    hideKnobTip(knob);
  });
  knob.addEventListener("keydown", (event) => {
    if (knob.disabled) {
      return;
    }
    const step = event.shiftKey ? 0.1 : 0.05;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      Sampler.setSelectedReverb(Sampler.reverbForSelected() + step);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      Sampler.setSelectedReverb(Sampler.reverbForSelected() - step);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "Home") {
      event.preventDefault();
      Sampler.setSelectedReverb(0);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "End") {
      event.preventDefault();
      Sampler.setSelectedReverb(1);
      showKnobTip(knob);
      hideKnobTip(knob);
    }
  });
}

function bindVelocityKnob() {
  const knob = document.getElementById("midiVelocity");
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
    drag = { y: event.clientY, value: Sampler.midiVelocitySens };
    Sampler.syncVelocityKnob();
    showKnobTip(knob);
  });
  knob.addEventListener("pointermove", (event) => {
    if (!drag) {
      return;
    }
    Sampler.setMidiVelocitySens(drag.value - (event.clientY - drag.y) / 120);
    showKnobTip(knob);
  });
  const endDrag = () => {
    if (!drag) {
      return;
    }
    drag = null;
    hideKnobTip(knob);
  };
  knob.addEventListener("pointerup", endDrag);
  knob.addEventListener("pointercancel", endDrag);
  knob.addEventListener("click", () => {
    Sampler.syncVelocityKnob();
    showKnobTip(knob);
    hideKnobTip(knob);
  });
  knob.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 0.1 : 0.05;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      Sampler.setMidiVelocitySens(Sampler.midiVelocitySens + step);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      Sampler.setMidiVelocitySens(Sampler.midiVelocitySens - step);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "Home") {
      event.preventDefault();
      Sampler.setMidiVelocitySens(0);
      showKnobTip(knob);
      hideKnobTip(knob);
    } else if (event.key === "End") {
      event.preventDefault();
      Sampler.setMidiVelocitySens(1);
      showKnobTip(knob);
      hideKnobTip(knob);
    }
  });
  knob.addEventListener("dblclick", () => {
    Sampler.setMidiVelocitySens(0.75);
    showKnobTip(knob);
    hideKnobTip(knob);
  });
}

function bindFreqSlider() {
  const root = document.getElementById("freqSlider");
  const lowInput = document.getElementById("freqLow");
  const highInput = document.getElementById("freqHigh");
  if (!root || !lowInput || !highInput) {
    return;
  }

  const onLowInput = () => {
    Sampler.setFilterLow(Sampler.posToHz(Number(lowInput.value) / 1000));
    Sampler.showFilterTip("low");
  };
  const onHighInput = () => {
    Sampler.setFilterHigh(Sampler.posToHz(Number(highInput.value) / 1000));
    Sampler.showFilterTip("high");
  };

  lowInput.addEventListener("input", onLowInput);
  highInput.addEventListener("input", onHighInput);
  lowInput.addEventListener("pointerdown", () => {
    lowInput.classList.add("is-active");
    highInput.classList.remove("is-active");
    Sampler.showFilterTip("low");
  });
  highInput.addEventListener("pointerdown", () => {
    highInput.classList.add("is-active");
    lowInput.classList.remove("is-active");
    Sampler.showFilterTip("high");
  });
  const endTip = (which) => () => {
    lowInput.classList.remove("is-active");
    highInput.classList.remove("is-active");
    Sampler.hideFilterTip(which);
  };
  lowInput.addEventListener("pointerup", endTip("low"));
  highInput.addEventListener("pointerup", endTip("high"));
  lowInput.addEventListener("change", endTip("low"));
  highInput.addEventListener("change", endTip("high"));

  lowInput.addEventListener("dblclick", (event) => {
    event.preventDefault();
    Sampler.setFilterLow(20);
    Sampler.showFilterTip("low");
    Sampler.hideFilterTip("low");
  });
  highInput.addEventListener("dblclick", (event) => {
    event.preventDefault();
    Sampler.setFilterHigh(20000);
    Sampler.showFilterTip("high");
    Sampler.hideFilterTip("high");
  });

  root.addEventListener("dblclick", (event) => {
    if (event.target.closest(".freq-range")) {
      return;
    }
    event.preventDefault();
    Sampler.resetFilters();
  });
}
