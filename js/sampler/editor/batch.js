import { SampleRecordings } from "../sample-recordings/index.js";
import { midiNoteName } from "../../shared/midi-notes.js";
import { SlicePack } from "../slice-pack/index.js";
import { samplerDrop } from "./dom.js";

function packFilterFields(sampler, start) {
  const filter = sampler.filterFor(start);
  return { filterLow: filter.low, filterHigh: filter.high };
}

export const batchApi = {
  ensureSliceMenu() {
    if (this.sliceMenu) {
      return this.sliceMenu;
    }
    const menu = document.createElement("div");
    menu.className = "sampler-slice-menu";
    menu.hidden = true;
    menu.setAttribute("role", "menu");
    const add = document.createElement("button");
    add.type = "button";
    add.setAttribute("role", "menuitem");
    add.dataset.action = "batch";
    add.textContent = "Add to batch";
    menu.append(add);
    menu.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button || this.sliceMenuStart == null) {
        return;
      }
      event.preventDefault();
      if (button.dataset.action === "batch") {
        this.toggleBatchStart(this.sliceMenuStart);
      }
      this.hideSliceMenu();
    });
    document.body.append(menu);
    this.sliceMenu = menu;
    window.addEventListener(
      "pointerdown",
      (event) => {
        if (!menu.hidden && !menu.contains(event.target)) {
          this.hideSliceMenu();
        }
      },
      true
    );
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.hideSliceMenu();
      }
    });
    return menu;
  },
  hideSliceMenu() {
    if (this.sliceMenu) {
      this.sliceMenu.hidden = true;
    }
    this.sliceMenuStart = null;
  },
  showSliceMenu(event, start) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const menu = this.ensureSliceMenu();
    this.sliceMenuStart = Number(start);
    const inBatch = this.batchStarts.includes(this.sliceMenuStart);
    const button = menu.querySelector('[data-action="batch"]');
    if (button) {
      button.textContent = inBatch ? "Remove from batch" : "Add to batch";
    }
    menu.hidden = false;
    const pad = 4;
    const width = menu.offsetWidth || 150;
    const height = menu.offsetHeight || 36;
    const left = Math.min(
      window.innerWidth - width - pad,
      Math.max(pad, event.clientX)
    );
    const top = Math.min(
      window.innerHeight - height - pad,
      Math.max(pad, event.clientY)
    );
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  },
  sliceAtClientX(clientX) {
    if (!this.buffer) {
      return null;
    }
    const rect = document.getElementById("waveform")?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return null;
    }
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const sample = Math.max(
      0,
      Math.min(this.buffer.length - 1, this.sampleAtRatio(ratio))
    );
    const range = this.sliceRanges().find(
      (entry) => sample >= entry.start && sample < entry.end
    );
    return range || null;
  },
  toggleBatchStart(start) {
    const sample = Number(start);
    if (!Number.isFinite(sample)) {
      return;
    }
    const index = this.batchStarts.indexOf(sample);
    if (index >= 0) {
      this.batchStarts.splice(index, 1);
    } else {
      this.batchStarts.push(sample);
    }
    this.syncBatchUi();
    this.draw();
  },
  removeBatchStart(start) {
    const sample = Number(start);
    this.batchStarts = this.batchStarts.filter((value) => value !== sample);
    this.syncBatchUi();
    this.draw();
  },
  /** Remove SlicePack letter/MIDI binding for the open batch (if any). */
  unbindCurrentBatchKey() {
    let removed = false;
    const letter = this.batchLetter
      ? String(this.batchLetter).toLowerCase()
      : null;
    if (letter && SlicePack.keys[letter]?.random) {
      delete SlicePack.keys[letter];
      removed = true;
    }
    if (this.batchMidi != null) {
      const note = String(this.batchMidi);
      if (SlicePack.midi[note]?.random) {
        delete SlicePack.midi[note];
        removed = true;
      }
    }
    // Fallback: match by current starts (e.g. key set before batchLetter synced).
    if (!removed && this.batchStarts.length >= 2) {
      Object.keys(SlicePack.keys).forEach((key) => {
        if (this.batchMatchesBinding(SlicePack.keys[key])) {
          delete SlicePack.keys[key];
          removed = true;
        }
      });
      Object.keys(SlicePack.midi || {}).forEach((note) => {
        if (this.batchMatchesBinding(SlicePack.midi[note])) {
          delete SlicePack.midi[note];
          removed = true;
        }
      });
    }
    if (removed) {
      this.pullFromSlicePack?.();
      this.storeMap?.();
    }
    return removed;
  },

  clearBatchStarts() {
    this.unbindCurrentBatchKey();
    this.batchStarts = [];
    this.batchLetter = null;
    this.batchMidi = null;
    this.syncBatchUi();
    this.syncLetterKeys?.();
    this.syncMidiKeys?.();
    this.draw();
  },
  toggleBatchPanel() {
    if (!this.buffer) {
      return;
    }
    this.batchOpen = !this.batchOpen;
    if (this.batchOpen) {
      this.selectedPitch = null;
      this.syncPitchKeys();
    }
    this.syncBatchUi();
    this.draw();
  },
  closeBatchPanel() {
    if (!this.batchOpen) {
      return;
    }
    this.batchOpen = false;
    this.syncBatchUi();
    this.draw();
  },
  batchKeyLabel() {
    if (this.batchLetter) {
      return this.batchLetter.toUpperCase();
    }
    if (this.batchMidi != null) {
      return midiNoteName(this.batchMidi);
    }
    const takeId = SampleRecordings.selectedId;
    if (!takeId || this.batchStarts.length < 2) {
      return "";
    }
    const sample = this.batchStarts[0];
    const letter = SlicePack.letterFor(takeId, sample, 0, false);
    if (letter) {
      const binding = SlicePack.get(letter);
      if (
        binding?.random &&
        Array.isArray(binding.starts) &&
        binding.starts.length === this.batchStarts.length &&
        this.batchStarts.every((start) =>
          binding.starts.map(Number).includes(start)
        )
      ) {
        return letter.toUpperCase();
      }
    }
    const note = SlicePack.midiFor(takeId, sample, 0, false);
    if (note != null) {
      const binding = SlicePack.getMidi(note);
      if (
        binding?.random &&
        Array.isArray(binding.starts) &&
        binding.starts.length === this.batchStarts.length &&
        this.batchStarts.every((start) =>
          binding.starts.map(Number).includes(start)
        )
      ) {
        return midiNoteName(note);
      }
    }
    return "";
  },
  syncBatchUi() {
    const button = document.getElementById("batchToggle");
    const panel = document.getElementById("batchPanel");
    const grid = document.getElementById("batchGrid");
    const hint = document.getElementById("batchHint");
    const keyEl = document.getElementById("batchKeyLabel");
    const count = this.batchStarts.length;

    if (button) {
      button.disabled = !this.buffer;
      button.classList.toggle("is-active", this.batchOpen);
      button.setAttribute("aria-pressed", this.batchOpen ? "true" : "false");
      button.textContent = count > 0 ? `Batch (${count})` : "Batch";
    }

    if (panel) {
      panel.hidden = !this.batchOpen;
      samplerDrop.classList.toggle("is-batch", this.batchOpen);
    }

    if (keyEl) {
      const label = this.batchKeyLabel();
      keyEl.textContent = label ? `Key ${label}` : "";
      keyEl.hidden = !label;
    }

    if (hint) {
      if (count === 0) {
        hint.textContent =
          "Go Back, right-click slices on the waveform, then open Batch again";
      } else if (count === 1) {
        hint.textContent = "Add at least one more slice, then press a key";
      } else {
        const label = this.batchKeyLabel();
        hint.textContent = label
          ? `Press ${label} to play a random slice`
          : "Press a letter or MIDI note to assign this batch";
      }
    }

    if (grid && this.batchOpen) {
      this.renderBatchGrid(grid);
    } else if (grid && !this.batchOpen) {
      grid.replaceChildren();
    }

    this.syncSlices?.();
  },
  renderBatchGrid(grid) {
    const starts = this.batchStarts
      .map(Number)
      .filter((value) => this.rangeForStart(value))
      .sort((left, right) => left - right);
    const playing =
      this.playing &&
      this.playBinding &&
      this.playBinding.takeId === SampleRecordings.selectedId
        ? Number(this.playBinding.start)
        : null;

    grid.replaceChildren();
    if (starts.length === 0) {
      const empty = document.createElement("p");
      empty.className = "batch-empty";
      empty.textContent = "No slices in batch";
      grid.append(empty);
      return;
    }

    starts.forEach((start, index) => {
      const range = this.rangeForStart(start);
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "batch-tile";
      tile.dataset.start = String(start);
      if (playing === start) {
        tile.classList.add("is-playing");
      }
      const canvas = document.createElement("canvas");
      canvas.className = "batch-tile-wave";
      canvas.width = 120;
      canvas.height = 44;
      this.drawBatchTile(canvas, range);
      const meta = document.createElement("span");
      meta.className = "batch-tile-meta";
      meta.textContent = String(index + 1);
      const remove = document.createElement("span");
      remove.className = "batch-tile-remove";
      remove.textContent = "×";
      remove.title = "Remove from batch";
      tile.append(canvas, meta, remove);
      tile.addEventListener("click", (event) => {
        if (event.target.closest(".batch-tile-remove")) {
          this.removeBatchStart(start);
          return;
        }
        this.selectedChunk = start;
        this.playSlice(start);
        this.syncBatchUi();
      });
      grid.append(tile);
    });
  },
  drawBatchTile(canvas, range) {
    if (!this.buffer || !range) {
      return;
    }
    const ctx = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#161616";
    ctx.fillRect(0, 0, width, height);
    const peaks = this.computePeaks(this.buffer, width, range.start, range.end);
    const mid = height / 2;
    ctx.fillStyle = "#c45a4c";
    for (let x = 0; x < width; x += 1) {
      const column = peaks[x];
      const top = mid + column.min * mid * 0.9;
      const bottom = mid + column.max * mid * 0.9;
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
  },
  pickBatchStart(binding) {
    const starts = Array.isArray(binding?.starts)
      ? binding.starts.map(Number).filter((value) => Number.isFinite(value))
      : [];
    if (binding?.random && starts.length > 0) {
      return starts[Math.floor(Math.random() * starts.length)];
    }
    return Number(binding?.start) || 0;
  },
  batchMatchesBinding(binding) {
    if (!binding?.random || !Array.isArray(binding.starts)) {
      return false;
    }
    const starts = binding.starts.map(Number).sort((a, b) => a - b);
    const current = this.batchStarts.map(Number).sort((a, b) => a - b);
    return (
      starts.length === current.length &&
      starts.every((value, index) => value === current[index])
    );
  },
  tryAssignBatchLetter(letter) {
    if (!this.batchOpen || this.batchStarts.length < 2 || !this.buffer) {
      return false;
    }
    const starts = this.batchStarts
      .map(Number)
      .filter((value) => this.rangeForStart(value))
      .sort((left, right) => left - right);
    if (starts.length < 2) {
      return false;
    }
    const takeId =
      SampleRecordings.selectedId ||
      SampleRecordings.items.find((entry) => entry.buffer === this.buffer)?.id;
    if (!takeId) {
      return false;
    }
    const first = this.rangeForStart(starts[0]);
    SlicePack.assign(letter, {
      takeId,
      start: first.start,
      end: first.end,
      starts,
      random: true,
      semitone: 0,
      pitched: false,
      reverb: this.reverbFor(first.start),
      ...packFilterFields(this, first.start),
    });
    this.batchLetter = letter;
    this.batchMidi = null;
    const pick = starts[Math.floor(Math.random() * starts.length)];
    this.selectedChunk = pick;
    this.playSlice(pick);
    this.syncBatchUi();
    this.storeMap();
    return true;
  },
  tryAssignBatchMidi(note) {
    if (!this.batchOpen || this.batchStarts.length < 2 || !this.buffer) {
      return false;
    }
    const n = Number(note);
    if (!Number.isFinite(n)) {
      return false;
    }
    const starts = this.batchStarts
      .map(Number)
      .filter((value) => this.rangeForStart(value))
      .sort((left, right) => left - right);
    if (starts.length < 2) {
      return false;
    }
    const takeId =
      SampleRecordings.selectedId ||
      SampleRecordings.items.find((entry) => entry.buffer === this.buffer)?.id;
    if (!takeId) {
      return false;
    }
    const first = this.rangeForStart(starts[0]);
    SlicePack.assignMidi(n, {
      takeId,
      start: first.start,
      end: first.end,
      starts,
      random: true,
      semitone: 0,
      pitched: false,
      reverb: this.reverbFor(first.start),
      ...packFilterFields(this, first.start),
    });
    this.batchMidi = n;
    this.batchLetter = null;
    const pick = starts[Math.floor(Math.random() * starts.length)];
    this.selectedChunk = pick;
    this.syncMidiKeys();
    this.playSlice(pick);
    this.syncBatchUi();
    this.storeMap();
    return true;
  },
};
