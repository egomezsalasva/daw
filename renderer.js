import { Library, bindLibrary } from "./js/library.js";
import { bindMidi } from "./js/midi.js";
import { Nts, bindNts } from "./js/nts.js";
import { bindSamplette } from "./js/samplette.js";
import { bindPack } from "./js/pack.js";
import { Rack, bindRack } from "./js/rack.js";
import { bindSampler, buildPitchKeys } from "./js/sampler/bind.js";
import { Sampler } from "./js/sampler/core.js";
import "./js/sampler/index.js";
import { bindExportLoop } from "./js/export-loop.js";
import { bindSong } from "./js/song.js";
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
Sampler.syncMidiKeys();
bindPack();
bindSong();
bindExportLoop();
bindMidi();
bindNts();
bindSamplette();
bindLibrary();
bindStems();
bindRack();

function inSamplerUi(target) {
  return Boolean(
    target?.closest?.(
      "#sampler, .sampler-fx, #letterKeys, #midiKeys, #pitchKeys, .tab-panel[data-panel='sampler']"
    )
  );
}

function inMainPanel(target) {
  return Boolean(target?.closest?.("main"));
}

/** Last click region: main panel → transport; sampler → audition. */
window.addEventListener(
  "pointerdown",
  (event) => {
    const target = event.target;
    if (inMainPanel(target)) {
      Rack.spaceAuditions = false;
    } else if (inSamplerUi(target)) {
      Rack.spaceAuditions = true;
    }
  },
  true
);

function shouldAuditionSample(target) {
  if (!Sampler.buffer || Rack.tab === "audio") {
    return false;
  }
  if (inMainPanel(target)) {
    return false;
  }
  return Rack.spaceAuditions || inSamplerUi(target);
}

function auditionSample() {
  if (!Sampler.buffer) {
    return;
  }
  if (Sampler.selectedChunk !== null) {
    const pitched = Sampler.selectedPitch !== null;
    Sampler.playSlice(
      Sampler.selectedChunk,
      pitched ? Sampler.selectedPitch : 0,
      pitched
    );
    return;
  }
  Sampler.playSample();
}

window.addEventListener(
  "keydown",
  (event) => {
    if (event.altKey) {
      return;
    }

    if ((event.metaKey || event.ctrlKey) && !event.altKey) {
      if (isTypingTarget(event.target)) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          if (event.shiftKey) {
            Tracks.redo();
          } else {
            Tracks.undo();
          }
        }
        return;
      }
      if (key === "y") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          Tracks.redo();
        }
        return;
      }
      return;
    }

    if (event.metaKey || event.ctrlKey) {
      return;
    }

    if (event.code === "Space" || event.key === " ") {
      if (isTypingTarget(event.target)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        if (shouldAuditionSample(event.target)) {
          auditionSample();
        } else {
          togglePlayPause();
        }
      }
      return;
    }

    if (isTypingTarget(event.target)) {
      return;
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      if (Sampler.removeSelectedTransient()) {
        event.preventDefault();
        return;
      }
      if (Tracks.selected) {
        event.preventDefault();
        Tracks.removeSelected();
        return;
      }
      if (
        Rack.tab === "audio" &&
        (Library.selectedIds.length > 0 || Library.selectedId)
      ) {
        event.preventDefault();
        const ids =
          Library.selectedIds.length > 0
            ? Library.selectedIds
            : [Library.selectedId];
        Library.askRemoveIds(ids);
      }
      return;
    }

    const letter = event.key.length === 1 ? event.key.toLowerCase() : "";
    if (letter < "a" || letter > "z") {
      return;
    }
    event.preventDefault();
    Sampler.handleLetter(letter, event.repeat);
  },
  true
);

Nts.syncUi();
Nts.refreshShows();
setInterval(() => Nts.refreshShows(), 60000);
Sampler.syncTransport();
Library.restore();
