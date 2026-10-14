import { SampleRecordings } from "../sample-recordings/index.js";
import { pinchDistance } from "../../shared/util.js";
import { samplerDrop, waveRatio, waveformCanvas, waveUi } from "./dom.js";
import { Sampler } from "./core.js";

const PITCH_NOTES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

export function buildPitchKeys() {
  const root = document.getElementById("pitchKeys");
  if (!root) {
    return;
  }
  for (let semitone = -12; semitone <= 12; semitone += 1) {
    const note = PITCH_NOTES[((semitone % 12) + 12) % 12];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pitch-key";
    if (note.includes("#")) {
      button.classList.add("is-sharp");
    }
    button.dataset.semitone = String(semitone);
    button.textContent = String(semitone);
    button.title =
      semitone === 0 ? "0 · original" : `${note} · ${semitone} semitones`;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => Sampler.selectPitch(semitone));
    root.append(button);
  }
}

export function bindSampler() {
  if (!samplerDrop.hasAttribute("tabindex")) {
    samplerDrop.tabIndex = -1;
  }
  samplerDrop.addEventListener("pointerdown", () => {
    if (!samplerDrop.contains(document.activeElement)) {
      samplerDrop.focus({ preventScroll: true });
    }
  });
  document.querySelector(".sampler-fx")?.addEventListener("pointerdown", () => {
    if (!samplerDrop.contains(document.activeElement)) {
      samplerDrop.focus({ preventScroll: true });
    }
  });

  ["dragenter", "dragover"].forEach((type) => {
    samplerDrop.addEventListener(type, (event) => {
      event.preventDefault();
      if (samplerDrop.classList.contains("is-live")) {
        return;
      }
      event.dataTransfer.dropEffect = "copy";
      samplerDrop.classList.add("is-dragover");
    });
  });

  samplerDrop.addEventListener("dragleave", (event) => {
    if (!samplerDrop.contains(event.relatedTarget)) {
      samplerDrop.classList.remove("is-dragover");
    }
  });

  waveformCanvas.addEventListener("mousedown", (event) => {
    if (event.button !== 0) {
      return;
    }
    const marker = Sampler.hitTransientAt(event.clientX);
    if (marker === null) {
      waveformCanvas.classList.remove("is-over-marker");
      return;
    }
    event.preventDefault();
    window.clearTimeout(waveUi.clickTimer);
    waveUi.ignoreClick = true;
    Sampler.beginTransientDrag(marker);
  });

  waveformCanvas.addEventListener("mousemove", (event) => {
    if (Sampler.dragTransient) {
      return;
    }
    waveformCanvas.classList.toggle(
      "is-over-marker",
      Sampler.hitTransientAt(event.clientX) !== null
    );
  });

  waveformCanvas.addEventListener("mouseleave", () => {
    if (!Sampler.dragTransient) {
      waveformCanvas.classList.remove("is-over-marker");
    }
  });

  window.addEventListener("mousemove", (event) => {
    if (!Sampler.dragTransient) {
      return;
    }
    Sampler.moveTransientDrag(waveRatio(event.clientX));
  });

  window.addEventListener("mouseup", () => {
    if (Sampler.endTransientDrag()) {
      waveUi.ignoreClick = true;
    }
  });

  waveformCanvas.addEventListener("click", (event) => {
    if (waveUi.ignoreClick) {
      waveUi.ignoreClick = false;
      window.clearTimeout(waveUi.clickTimer);
      return;
    }
    if (event.detail > 1) {
      window.clearTimeout(waveUi.clickTimer);
      return;
    }
    const ratio = waveRatio(event.clientX);
    window.clearTimeout(waveUi.clickTimer);
    waveUi.clickTimer = window.setTimeout(() => {
      Sampler.selectChunkAt(ratio);
    }, 220);
  });

  waveformCanvas.addEventListener("dblclick", (event) => {
    event.preventDefault();
    window.clearTimeout(waveUi.clickTimer);
    Sampler.addTransientAt(waveRatio(event.clientX));
  });

  waveformCanvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    window.clearTimeout(waveUi.clickTimer);
    const range = Sampler.sliceAtClientX(event.clientX);
    if (range) {
      Sampler.showSliceMenu(event, range.start);
    }
  });

  samplerDrop.addEventListener(
    "wheel",
    (event) => {
      if (!Sampler.buffer || samplerDrop.classList.contains("is-live")) {
        return;
      }
      if (event.ctrlKey) {
        event.preventDefault();
        const factor = Math.exp(-event.deltaY * 0.01);
        Sampler.zoomAt(waveRatio(event.clientX), factor);
        return;
      }
      if (Sampler.viewEnd != null) {
        event.preventDefault();
        Sampler.panBy(event.deltaX || event.deltaY);
      }
    },
    { passive: false }
  );
  samplerDrop.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length === 2) {
        window.clearTimeout(waveUi.clickTimer);
        waveUi.pinch = {
          distance: pinchDistance(event.touches),
        };
      }
    },
    { passive: true }
  );

  samplerDrop.addEventListener(
    "touchmove",
    (event) => {
      if (!waveUi.pinch || event.touches.length !== 2) {
        return;
      }
      event.preventDefault();
      const distance = pinchDistance(event.touches);
      if (waveUi.pinch.distance > 0) {
        const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
        Sampler.zoomAt(waveRatio(midX), distance / waveUi.pinch.distance);
      }
      waveUi.pinch.distance = distance;
    },
    { passive: false }
  );

  samplerDrop.addEventListener("touchend", (event) => {
    if (event.touches.length < 2) {
      waveUi.pinch = null;
    }
  });

  samplerDrop.addEventListener("touchcancel", () => {
    waveUi.pinch = null;
  });

  samplerDrop.addEventListener("drop", (event) => {
    event.preventDefault();
    samplerDrop.classList.remove("is-dragover");
    if (samplerDrop.classList.contains("is-live")) {
      return;
    }
    const file = event.dataTransfer.files[0];
    if (file) {
      Sampler.loadFile(file);
    }
  });

  window.addEventListener("dragover", (event) => event.preventDefault());
  window.addEventListener("drop", (event) => event.preventDefault());

  const sampleBpm = document.getElementById("sampleBpm");
  const sampleBpmReset = document.getElementById("sampleBpmReset");
  sampleBpm?.addEventListener("change", () => {
    if (!SampleRecordings.selectedId) {
      Sampler.syncBpmUi();
      return;
    }
    SampleRecordings.setSampleRecordingBpm(
      SampleRecordings.selectedId,
      sampleBpm.value
    );
  });
  sampleBpm?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    sampleBpm.blur();
  });
  sampleBpmReset?.addEventListener("click", () => {
    if (!SampleRecordings.selectedId) {
      return;
    }
    SampleRecordings.resetSampleRecordingBpm(SampleRecordings.selectedId);
  });

  new ResizeObserver(() => {
    if (!Sampler.liveRaf) {
      Sampler.draw();
    }
    Sampler.syncChunkButtons();
  }).observe(samplerDrop);
  Sampler.bindTagModal?.();
  Sampler.bindTagSearch?.();
  Sampler.draw();
  Sampler.syncBpmUi();
}
