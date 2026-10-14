import { samplerDrop, waveformCanvas, waveRatio } from "./dom.js";
import { SampleRecordings } from "../sample-recordings/index.js";
import { SlicePack } from "../slice-pack/index.js";

export const transientsApi = {
  addTransientAt(ratio) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const sample = Math.round(this.sampleAtRatio(ratio));
    const minGap = Math.max(1, Math.floor(this.buffer.sampleRate * 0.01));
    if (sample <= minGap || sample >= this.buffer.length - minGap) {
      return;
    }
    if (this.transients.some((start) => Math.abs(start - sample) < minGap)) {
      return;
    }
    this.manualTransients.push(sample);
    this.manualTransients.sort((left, right) => left - right);
    this.splitOnTransients();
    this.selectedChunk = sample;
    this.syncSlices();
    this.draw();
    this.storeMap();
  },
  hitTransientAt(clientX) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return null;
    }
    const rect = waveformCanvas.getBoundingClientRect();
    if (rect.width <= 0) {
      return null;
    }
    const sample = this.sampleAtRatio(waveRatio(clientX));
    const { start, end } = this.viewRange();
    const threshold = (8 / rect.width) * (end - start);
    let best = null;
    let bestDist = threshold;
    for (let i = 0; i < this.transients.length; i += 1) {
      const marker = this.markerSample(this.transients[i]);
      if (marker <= 0) {
        continue;
      }
      const dist = Math.abs(marker - sample);
      if (dist <= bestDist) {
        best = this.transients[i];
        bestDist = dist;
      }
    }
    return best;
  },
  markerSample(sample) {
    if (this.dragTransient && sample === this.dragTransient.from) {
      return this.dragTransient.current;
    }
    return sample;
  },
  dragBounds(from) {
    const minGap = Math.max(1, Math.floor(this.buffer.sampleRate * 0.01));
    const others = this.transients
      .filter((sample) => sample !== from)
      .sort((left, right) => left - right);
    let min = minGap;
    let max = this.buffer.length - minGap;
    for (let i = 0; i < others.length; i += 1) {
      if (others[i] < from) {
        min = others[i] + minGap;
      } else if (others[i] > from) {
        max = others[i] - minGap;
        break;
      }
    }
    return { min, max };
  },
  beginTransientDrag(from) {
    this.selectedTransient = from;
    this.dragTransient = { from, current: from };
    waveformCanvas.classList.add("is-dragging-marker");
    this.draw();
  },
  moveTransientDrag(ratio) {
    if (!this.dragTransient || !this.buffer) {
      return;
    }
    const bounds = this.dragBounds(this.dragTransient.from);
    this.dragTransient.current = Math.max(
      bounds.min,
      Math.min(bounds.max, Math.round(this.sampleAtRatio(ratio)))
    );
    this.draw();
    this.syncChunkButtons();
  },
  endTransientDrag() {
    if (!this.dragTransient) {
      return false;
    }
    const { from, current } = this.dragTransient;
    this.dragTransient = null;
    waveformCanvas.classList.remove("is-dragging-marker");
    if (from === current) {
      // Click on a bar — keep it selected for Backspace delete.
      this.selectedTransient = from;
      this.draw();
      return true;
    }
    this.manualTransients = this.manualTransients.filter(
      (sample) => sample !== from
    );
    this.manualTransients.push(current);
    this.manualTransients.sort((left, right) => left - right);
    if (!this.suppressedTransients.includes(from)) {
      this.suppressedTransients.push(from);
    }
    this.suppressedTransients = this.suppressedTransients.filter(
      (sample) => sample !== current
    );
    if (this.selectedChunk === from) {
      this.selectedChunk = current;
    }
    this.selectedTransient = current;
    this.moveReverb(from, current);
    this.moveFilter(from, current);
    this.moveTag?.(from, current);
    this.splitOnTransients();
    if (SampleRecordings.selectedId) {
      SlicePack.relocate(SampleRecordings.selectedId, from, current);
    }
    this.syncBatchUi?.();
    this.draw();
    this.storeMap();
    return true;
  },
  /** Remove the transient bar that was last clicked (not the buffer start). */
  removeSelectedTransient() {
    const sample = this.selectedTransient;
    if (
      !this.buffer ||
      samplerDrop.classList.contains("is-live") ||
      sample == null ||
      sample <= 0
    ) {
      return false;
    }
    if (!this.transients.includes(sample)) {
      this.selectedTransient = null;
      this.draw();
      return false;
    }
    this.manualTransients = this.manualTransients.filter(
      (entry) => entry !== sample
    );
    if (!this.suppressedTransients.includes(sample)) {
      this.suppressedTransients.push(sample);
    }
    delete this.chunkKeys[sample];
    delete this.chunkMidi[sample];
    delete this.sliceTags?.[sample];
    delete this.sliceTags?.[String(sample)];
    Object.keys(this.pitchKeys).forEach((letter) => {
      if (this.pitchKeys[letter].start === sample) {
        delete this.pitchKeys[letter];
      }
    });
    Object.keys(this.pitchMidi).forEach((note) => {
      if (this.pitchMidi[note].start === sample) {
        delete this.pitchMidi[note];
      }
    });
    if (SampleRecordings.selectedId) {
      SlicePack.dropStart(SampleRecordings.selectedId, sample);
    }
    if (this.selectedChunk === sample) {
      this.selectedChunk = null;
      this.selectedPitch = null;
    }
    this.selectedTransient = null;
    this.splitOnTransients();
    this.syncSlices();
    this.syncPitchKeys();
    this.syncLetterKeys();
    this.syncMidiKeys?.();
    this.syncBatchUi?.();
    this.draw();
    this.storeMap();
    return true;
  },
  syncSlices() {
    const status = document.getElementById("sliceStatus");
    const slider = document.getElementById("sliceSensitivity");
    if (slider) {
      slider.disabled = !this.buffer;
      slider.value = String(this.transientStep);
    }
    if (status) {
      if (!this.buffer) {
        status.textContent = "";
      } else if (this.batchOpen) {
        const count = this.currentBatchEntries?.().length ?? 0;
        status.textContent =
          count === 0
            ? "Batch open — right-click slices to add"
            : `Batch ${count} · press a key to assign`;
      } else {
        const count = Math.max(1, this.transients.length);
        const label = count === 1 ? "1 slice" : `${count} slices`;
        const key =
          this.selectedChunk === null
            ? null
            : this.chunkKeys[this.selectedChunk];
        if (this.selectedChunk === null) {
          status.textContent = label;
        } else if (key) {
          status.textContent = `${label} · ${key.toUpperCase()}`;
        } else {
          status.textContent = `${label} · press a letter`;
        }
        const tags = this.tagsFor?.(this.selectedChunk) || [];
        if (this.selectedChunk !== null && tags.length > 0) {
          status.textContent += ` · ${tags.join(", ")}`;
        }
        const reverb = this.reverbForSelected();
        if (this.selectedChunk !== null && reverb > 0) {
          status.textContent += ` · rev ${Math.round(reverb * 100)}%`;
        }
      }
    }
    this.syncReverbKnob();
    this.loadSelectedFilter();
    this.syncChunkButtons();
  },
};
