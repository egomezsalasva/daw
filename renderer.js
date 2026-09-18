import { Library, bindLibrary } from "./js/library.js";
import { Nts, bindNts } from "./js/nts.js";
import { bindPack } from "./js/pack.js";
import { Rack, bindRack } from "./js/rack.js";
import { bindSampler, buildPitchKeys } from "./js/sampler/bind.js";
import { Sampler } from "./js/sampler/core.js";
import "./js/sampler/index.js";
import { bindStems } from "./js/stems.js";
import { bindTimeline } from "./js/timeline.js";
import { Tracks } from "./js/tracks/core.js";
import "./js/tracks/index.js";
import { Transport, bindTransport, togglePlayPause } from "./js/transport.js";
import { isTypingTarget } from "./js/util.js";

if (typeof Tracks.init !== "function" || typeof Sampler.draw !== "function") {
  throw new Error("DAW modules did not finish loading");
}

bindTransport();
bindTimeline();
Tracks.init();
Transport.syncUi();
bindSampler();
buildPitchKeys();
Sampler.syncPitchKeys();
Sampler.syncLetterKeys();
bindPack();
bindNts();
bindLibrary();
bindStems();
bindRack();

window.addEventListener("keydown", (event) => {
  if (
    isTypingTarget(event.target) ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey
  ) {
    return;
  }

  if (event.code === "Space" || event.key === " ") {
    event.preventDefault();
    if (!event.repeat) {
      if (Rack.tab === "sampler" && Sampler.buffer) {
        if (Sampler.selectedChunk !== null) {
          const pitched = Sampler.selectedPitch !== null;
          Sampler.playSlice(
            Sampler.selectedChunk,
            pitched ? Sampler.selectedPitch : 0,
            pitched
          );
        } else {
          Sampler.playSample();
        }
      } else {
        togglePlayPause();
      }
    }
    return;
  }

  if (
    (event.key === "Backspace" || event.key === "Delete") &&
    Tracks.selected
  ) {
    event.preventDefault();
    Tracks.removeSelected();
    return;
  }

  const letter = event.key.length === 1 ? event.key.toLowerCase() : "";
  if (letter < "a" || letter > "z") {
    return;
  }
  event.preventDefault();
  Sampler.handleLetter(letter, event.repeat);
});
Nts.syncUi();
Nts.refreshShows();
setInterval(() => Nts.refreshShows(), 60000);
Sampler.syncTransport();
Library.restore();
