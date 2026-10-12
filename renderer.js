import { bindExportLoop } from "./js/arrangement/export-loop.js";
import { bindSong } from "./js/arrangement/song.js";
import { bindTimeline } from "./js/arrangement/timeline.js";
import { Tracks } from "./js/arrangement/tracks/core.js";
import "./js/arrangement/tracks/index.js";
import {
  Transport,
  bindTransport,
  togglePlayPause,
} from "./js/arrangement/transport.js";
import { bindMidi } from "./js/sampler/midi.js";
import { Nts, bindNts } from "./js/sampler/nts.js";
import { bindSlicePack } from "./js/sampler/slice-pack/index.js";
import { Rack, bindRack } from "./js/sampler/rack.js";
import { bindSamplette } from "./js/sampler/samplette/index.js";
import { bindStems } from "./js/sampler/stems.js";
import {
  SampleRecordings,
  bindSampleRecordings,
} from "./js/sampler/sample-recordings/index.js";
import { bindSampler, buildPitchKeys } from "./js/sampler/editor/bind.js";
import { Sampler } from "./js/sampler/editor/core.js";
import "./js/sampler/editor/index.js";
import { isTypingTarget } from "./js/shared/util.js";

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
bindSlicePack();
bindSong();
bindExportLoop();
bindMidi();
bindNts();
bindSamplette();
bindSampleRecordings();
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

    if (event.key === "Delete" || event.key === "Backspace") {
      if (Tracks.selected) {
        event.preventDefault();
        Tracks.removeSelected();
      }
      return;
    }

    const letter = event.key.toLowerCase();
    if (letter.length === 1 && letter >= "a" && letter <= "z") {
      if (Sampler.tryAssignLetter?.(letter)) {
        event.preventDefault();
        return;
      }
      if (Sampler.tryAssignBatchLetter?.(letter)) {
        event.preventDefault();
      }
    }
  },
  true
);

window.addEventListener("resize", () => {
  Sampler.draw();
  Rack.applyHeight();
});

SampleRecordings.restore().then(() => {
  Sampler.syncTransport();
});
