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
}
