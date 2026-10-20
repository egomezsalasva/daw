import { SampleRecordings } from "../sample-recordings/index.js";
import { midiNoteName } from "../../shared/midi-notes.js";
import { SlicePack } from "../slice-pack/index.js";
import {
  batchEntriesFromBinding,
  batchEntryKey,
  normalizeBatchEntries,
} from "./batch-entries.js";
import { samplerDrop } from "./dom.js";
import { playbackApi } from "./playback.js";

function packFilterFields(sampler, start, takeId = null) {
  const filter = sampler.filterFor(start, takeId);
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
    const tag = document.createElement("button");
    tag.type = "button";
    tag.setAttribute("role", "menuitem");
    tag.dataset.action = "tag";
    tag.textContent = "Add tags";
    menu.append(tag);
    menu.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button || this.sliceMenuStart == null) {
        return;
      }
      event.preventDefault();
      const start = this.sliceMenuStart;
      if (button.dataset.action === "batch") {
        this.toggleBatchStart(start);
      } else if (button.dataset.action === "tag") {
        this.hideSliceMenu();
        this.openTagModal?.(start);
        return;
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

  ensureBatchTileMenu() {
    if (this.batchTileMenu) {
      return this.batchTileMenu;
    }
    const menu = document.createElement("div");
    menu.className = "sampler-slice-menu batch-tile-menu";
    menu.hidden = true;
    menu.setAttribute("role", "menu");
    menu.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button || !this.batchTileMenuEntry) {
        return;
      }
      event.preventDefault();
      const action = button.dataset.action;
      const entry = this.batchTileMenuEntry;
      if (action === "goto") {
        this.goToBatchSlice(entry);
      } else if (action === "move-letter") {
        this.moveBatchEntryToKey(entry, {
          kind: "letter",
          id: button.dataset.key,
        });
      } else if (action === "move-midi") {
        this.moveBatchEntryToKey(entry, {
          kind: "midi",
          id: button.dataset.key,
        });
      }
      this.hideBatchTileMenu();
    });
    document.body.append(menu);
    this.batchTileMenu = menu;
    window.addEventListener(
      "pointerdown",
      (event) => {
        if (!menu.hidden && !menu.contains(event.target)) {
          this.hideBatchTileMenu();
        }
      },
      true
    );
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.hideBatchTileMenu();
      }
    });
    return menu;
  },

  hideBatchTileMenu() {
    if (this.batchTileMenu) {
      this.batchTileMenu.hidden = true;
    }
    this.batchTileMenuEntry = null;
  },

  showBatchTileMenu(event, entry) {
    if (!entry) {
      return;
    }
    this.hideSliceMenu();
    const menu = this.ensureBatchTileMenu();
    this.batchTileMenuEntry = entry;
    menu.replaceChildren();

    const go = document.createElement("button");
    go.type = "button";
    go.setAttribute("role", "menuitem");
    go.dataset.action = "goto";
    go.textContent = "Go to slice";
    menu.append(go);

    const others = this.listCurrentSampleBatches().filter((batch) => {
      if (batch.kind === "letter") {
        return (
          !this.batchLetter ||
          String(this.batchLetter).toLowerCase() !== String(batch.id)
        );
      }
      return (
        this.batchMidi == null || String(this.batchMidi) !== String(batch.id)
      );
    });
    if (others.length > 0) {
      const label = document.createElement("div");
      label.className = "batch-tile-menu-label";
      label.textContent = "Move to";
      menu.append(label);
      others.forEach((batch) => {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("role", "menuitem");
        button.dataset.action =
          batch.kind === "letter" ? "move-letter" : "move-midi";
        button.dataset.key = String(batch.id);
        button.textContent = `Key ${batch.label}`;
        menu.append(button);
      });
    }

    menu.hidden = false;
    const pad = 4;
    const width = menu.offsetWidth || 160;
    const height = menu.offsetHeight || 80;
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

  goToBatchSlice(entry) {
    if (!entry) {
      return;
    }
    this.hideBatchTileMenu();
    this.closeBatchPanel();
    if (String(SampleRecordings.selectedId) !== String(entry.takeId)) {
      SampleRecordings.select(entry.takeId);
    }
    this.selectedChunk = Number(entry.start);
    this.selectedPitch = null;
    this.focusSlice?.(this.selectedChunk);
    this.syncSlices?.();
    this.syncPitchKeys?.();
    this.syncChunkButtons?.();
    this.draw();
  },

  moveBatchEntryToKey(entry, target) {
    if (!entry || !target?.id) {
      return;
    }
    const moving = {
      takeId: String(entry.takeId),
      start: Number(entry.start),
    };
    if (!Number.isFinite(moving.start)) {
      return;
    }

    const binding =
      target.kind === "midi"
        ? SlicePack.getMidi(target.id)
        : SlicePack.get(String(target.id).toLowerCase());
    const merged = normalizeBatchEntries(
      [...batchEntriesFromBinding(binding), moving],
      moving.takeId
    );
    const next = this.buildBatchBinding(merged);
    if (!next) {
      return;
    }

    this.batchStarts = normalizeBatchEntries(
      this.batchStarts,
      SampleRecordings.selectedId
    ).filter(
      (row) => !(row.takeId === moving.takeId && row.start === moving.start)
    );
    this.persistCurrentBatchBinding();

    if (target.kind === "midi") {
      SlicePack.assignMidi(Number(target.id), next);
    } else {
      SlicePack.assign(String(target.id).toLowerCase(), next);
    }
    this.syncBatchUi();
    this.syncLetterKeys?.();
    this.syncMidiKeys?.();
    this.storeMap?.();
    this.draw();
  },

  showSliceMenu(event, start) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const menu = this.ensureSliceMenu();
    this.sliceMenuStart = Number(start);
    const inBatch = this.batchHasEntry(
      SampleRecordings.selectedId,
      this.sliceMenuStart
    );
    const button = menu.querySelector('[data-action="batch"]');
    if (button) {
      button.textContent = inBatch ? "Remove from batch" : "Add to batch";
    }
    const tagButton = menu.querySelector('[data-action="tag"]');
    if (tagButton) {
      const existing = this.sliceTagFor?.(this.sliceMenuStart);
      tagButton.textContent = existing ? "Edit tags" : "Add tags";
    }
    menu.hidden = false;
    const pad = 4;
    const width = menu.offsetWidth || 150;
    const height = menu.offsetHeight || 64;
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

  normalizeBatchEntry(value, fallbackTakeId = SampleRecordings.selectedId) {
    const [entry] = normalizeBatchEntries([value], fallbackTakeId);
    return entry || null;
  },

  batchHasEntry(takeId, start) {
    const id = String(takeId || "");
    const sample = Number(start);
    if (!id || !Number.isFinite(sample)) {
      return false;
    }
    return this.currentBatchEntries().some(
      (entry) => entry.takeId === id && entry.start === sample
    );
  },

  batchEntryIsLive(entry) {
    const takeId = String(entry?.takeId || "");
    const start = Number(entry?.start);
    if (!takeId || !Number.isFinite(start)) {
      return false;
    }
    const item = SampleRecordings.items.find(
      (row) => String(row.id) === takeId
    );
    if (!item?.buffer) {
      return false;
    }
    if (String(SampleRecordings.selectedId) === takeId) {
      return Boolean(this.rangeForStart(start));
    }
    const ranges = this.rangeCacheFor?.(item) || [];
    return ranges.some((range) => range.start === start);
  },

  /** Softer check for prune: take still exists and start is in-buffer. */
  batchEntryInLibrary(entry) {
    const takeId = String(entry?.takeId || "");
    const start = Number(entry?.start);
    if (!takeId || !Number.isFinite(start) || start < 0) {
      return false;
    }
    const item = SampleRecordings.items.find(
      (row) => String(row.id) === takeId
    );
    return Boolean(item?.buffer && start < item.buffer.length);
  },

  currentBatchEntries() {
    return normalizeBatchEntries(
      this.batchStarts,
      SampleRecordings.selectedId
    ).filter((entry) => this.batchEntryIsLive(entry));
  },

  /** Drop orphaned starts from open batch + SlicePack after slice edits. */
  pruneStaleBatchState() {
    const before = this.batchStarts.map(batchEntryKey).join("|");
    const valid = this.currentBatchEntries();
    this.batchStarts = valid;
    let changed = before !== valid.map(batchEntryKey).join("|");

    const applyBinding = (map, key, binding) => {
      if (!binding?.random) {
        return;
      }
      const raw = batchEntriesFromBinding(binding);
      // Use in-library (not live-range) so a routine play/UI sync cannot
      // wipe a key just because chop markers briefly disagree.
      const kept = raw.filter((entry) => this.batchEntryInLibrary(entry));
      if (kept.length === raw.length) {
        return;
      }
      changed = true;
      if (kept.length < 2) {
        delete map[key];
        if (
          this.batchLetter &&
          String(this.batchLetter).toLowerCase() === String(key)
        ) {
          this.batchLetter = null;
          this.batchStarts = [];
        }
        if (this.batchMidi != null && String(this.batchMidi) === String(key)) {
          this.batchMidi = null;
          this.batchStarts = [];
        }
        return;
      }
      const next = this.buildBatchBinding(kept);
      if (!next) {
        return;
      }
      Object.assign(binding, next);
      if (
        (this.batchLetter &&
          String(this.batchLetter).toLowerCase() === String(key)) ||
        (this.batchMidi != null && String(this.batchMidi) === String(key))
      ) {
        this.batchStarts = kept;
      }
    };

    Object.keys(SlicePack.keys).forEach((letter) => {
      applyBinding(SlicePack.keys, letter, SlicePack.keys[letter]);
    });
    Object.keys(SlicePack.midi || {}).forEach((note) => {
      applyBinding(SlicePack.midi, note, SlicePack.midi[note]);
    });

    if (changed && this.isBatchKeyLocked()) {
      this.persistCurrentBatchBinding();
    }
    return changed;
  },

  toggleBatchStart(start) {
    const sample = Number(start);
    const takeId = String(SampleRecordings.selectedId || "");
    if (!Number.isFinite(sample) || !takeId) {
      return;
    }
    this.batchStarts = normalizeBatchEntries(
      this.batchStarts,
      SampleRecordings.selectedId
    );
    const index = this.batchStarts.findIndex(
      (entry) => entry.takeId === takeId && entry.start === sample
    );
    if (index >= 0) {
      this.batchStarts.splice(index, 1);
    } else {
      this.batchStarts.push({ takeId, start: sample });
    }
    this.persistCurrentBatchBinding();
    this.syncBatchUi();
    this.draw();
  },

  removeBatchEntry(takeId, start) {
    const id = String(takeId || "");
    const sample = Number(start);
    this.batchStarts = normalizeBatchEntries(
      this.batchStarts,
      SampleRecordings.selectedId
    ).filter((entry) => !(entry.takeId === id && entry.start === sample));
    this.persistCurrentBatchBinding();
    this.syncBatchUi();
    this.draw();
  },

  isBatchKeyLocked() {
    return Boolean(this.batchLetter) || this.batchMidi != null;
  },

  buildBatchBinding(entries) {
    const list = normalizeBatchEntries(entries);
    if (list.length < 2) {
      return null;
    }
    const first = list[0];
    const item = SampleRecordings.items.find(
      (row) => String(row.id) === first.takeId
    );
    let end = first.start;
    if (item?.buffer) {
      const ranges =
        String(SampleRecordings.selectedId) === first.takeId
          ? this.sliceRanges()
          : this.rangeCacheFor?.(item) || [];
      end = ranges.find((range) => range.start === first.start)?.end ?? end;
    }
    return {
      takeId: first.takeId,
      start: first.start,
      end,
      entries: list,
      starts: list
        .filter((entry) => entry.takeId === first.takeId)
        .map((entry) => entry.start),
      random: true,
      semitone: 0,
      pitched: false,
      reverb: this.reverbFor(first.start, first.takeId),
      ...packFilterFields(this, first.start, first.takeId),
    };
  },

  /** Keep SlicePack in sync when editing a locked batch's slices. */
  persistCurrentBatchBinding() {
    if (!this.isBatchKeyLocked()) {
      return;
    }
    const entries = this.currentBatchEntries();
    if (entries.length < 2) {
      this.unbindCurrentBatchKey();
      this.batchLetter = null;
      this.batchMidi = null;
      this.syncLetterKeys?.();
      this.syncMidiKeys?.();
      return;
    }
    const binding = this.buildBatchBinding(entries);
    if (!binding) {
      return;
    }
    if (this.batchLetter) {
      SlicePack.assign(String(this.batchLetter).toLowerCase(), binding);
    } else if (this.batchMidi != null) {
      SlicePack.assignMidi(this.batchMidi, binding);
    }
    this.storeMap?.();
  },

  /** Start an empty batch without removing existing key assignments. */
  newBatch() {
    this.batchStarts = [];
    this.batchLetter = null;
    this.batchMidi = null;
    this.batchOpen = true;
    this.selectedPitch = null;
    this.syncPitchKeys?.();
    this.syncBatchUi();
    this.draw();
  },

  listCurrentSampleBatches() {
    const liveCount = (binding) =>
      batchEntriesFromBinding(binding).filter((entry) =>
        this.batchEntryIsLive(entry)
      ).length;
    const qwerty = "qwertyuiopasdfghjklzxcvbnm";
    const letters = Object.keys(SlicePack.keys)
      .filter((letter) => liveCount(SlicePack.keys[letter]) >= 2)
      .sort((left, right) => qwerty.indexOf(left) - qwerty.indexOf(right))
      .map((letter) => ({
        kind: "letter",
        id: letter,
        label: letter.toUpperCase(),
        binding: SlicePack.keys[letter],
      }));
    const midis = Object.keys(SlicePack.midi || {})
      .map(Number)
      .filter((note) => {
        const binding = SlicePack.midi[String(note)];
        return Number.isFinite(note) && liveCount(binding) >= 2;
      })
      .sort((left, right) => left - right)
      .map((note) => ({
        kind: "midi",
        id: String(note),
        label: midiNoteName(note),
        binding: SlicePack.midi[String(note)],
      }));
    return [...letters, ...midis];
  },

  openBatchEntry(entry, { play = true } = {}) {
    const entries = batchEntriesFromBinding(entry?.binding).filter((row) =>
      this.batchEntryIsLive(row)
    );
    if (entries.length < 2) {
      return;
    }
    // Play like a keyboard hit first — never block sound on grid/peaks work.
    if (play && entry.binding) {
      this.recallLetter?.(entry.binding);
    }
    this.batchOpen = true;
    this.batchStarts = entries;
    this.batchLetter = entry.kind === "letter" ? String(entry.id) : null;
    this.batchMidi = entry.kind === "midi" ? Number(entry.id) : null;
    this.selectedPitch = null;
    this.syncPitchKeys?.();
    // Heavy tile peak draws happen after the note has started.
    requestAnimationFrame(() => {
      this.syncBatchUi();
      this.draw();
    });
  },

  syncBatchListUi() {
    const block = document.getElementById("batchListBlock");
    const list = document.getElementById("batchList");
    const controls = document.getElementById("samplerFxControls");
    if (!block || !list) {
      return;
    }
    const showBatches = Boolean(this.batchOpen);
    block.hidden = !showBatches;
    if (controls) {
      controls.hidden = showBatches;
    }
    list.replaceChildren();
    if (!showBatches) {
      return;
    }
    this.listCurrentSampleBatches().forEach((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "batch-list-key";
      button.textContent = entry.label;
      button.title = `Play / open batch ${entry.label}`;
      const active =
        (entry.kind === "letter" &&
          this.batchLetter &&
          String(this.batchLetter).toLowerCase() === entry.id) ||
        (entry.kind === "midi" &&
          this.batchMidi != null &&
          String(this.batchMidi) === entry.id);
      button.classList.toggle("is-active", Boolean(active));
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => this.openBatchEntry(entry));
      list.append(button);
    });
  },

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
    if (!removed && this.currentBatchEntries().length >= 2) {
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
      this.closeTagSearch?.();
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
    const entries = this.currentBatchEntries();
    if (entries.length < 2) {
      return "";
    }
    const foundLetter = Object.keys(SlicePack.keys).find((letter) =>
      this.batchMatchesBinding(SlicePack.keys[letter])
    );
    if (foundLetter) {
      return foundLetter.toUpperCase();
    }
    const foundMidi = Object.keys(SlicePack.midi || {}).find((note) =>
      this.batchMatchesBinding(SlicePack.midi[note])
    );
    return foundMidi != null ? midiNoteName(Number(foundMidi)) : "";
  },

  syncBatchUi() {
    const pruned = this.pruneStaleBatchState();
    this.batchStarts = this.currentBatchEntries();
    const count = this.batchStarts.length;
    if (pruned) {
      this.syncLetterKeys?.();
      this.syncMidiKeys?.();
      this.storeMap?.();
    }
    const button = document.getElementById("batchToggle");
    const panel = document.getElementById("batchPanel");
    const grid = document.getElementById("batchGrid");
    const hint = document.getElementById("batchHint");
    const keyEl = document.getElementById("batchKeyLabel");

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
          "Add slices from any sample, then press a free key — New batch starts another";
      } else if (count === 1) {
        hint.textContent =
          "Add at least one more slice (any sample), then press a key";
      } else {
        const label = this.batchKeyLabel();
        hint.textContent = label
          ? `Key ${label} locked — press it to play, or New batch for another`
          : "Press a free letter or MIDI note to assign this batch";
      }
    }

    if (grid && this.batchOpen) {
      this.renderBatchGrid(grid);
    } else if (grid && !this.batchOpen) {
      grid.replaceChildren();
    }

    this.syncBatchListUi();
    this.syncSlices?.();
  },

  renderBatchGrid(grid) {
    const entries = this.currentBatchEntries();
    const playing =
      this.playing && this.playBinding
        ? {
            takeId: String(this.playBinding.takeId || ""),
            start: Number(this.playBinding.start),
          }
        : null;

    grid.replaceChildren();
    if (entries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "batch-empty";
      empty.textContent = "No slices in batch";
      grid.append(empty);
      return;
    }

    entries.forEach((entry, index) => {
      const item = SampleRecordings.items.find(
        (row) => String(row.id) === entry.takeId
      );
      const ranges = !item?.buffer
        ? []
        : String(SampleRecordings.selectedId) === entry.takeId
          ? this.sliceRanges()
          : this.rangeCacheFor?.(item) || [];
      const range =
        ranges.find((row) => row.start === entry.start) ||
        (item?.buffer ? { start: entry.start, end: item.buffer.length } : null);
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "batch-tile";
      tile.dataset.takeId = entry.takeId;
      tile.dataset.start = String(entry.start);
      if (
        playing &&
        playing.takeId === entry.takeId &&
        playing.start === entry.start
      ) {
        tile.classList.add("is-playing");
      }
      const canvas = document.createElement("canvas");
      canvas.className = "batch-tile-wave";
      canvas.width = 120;
      canvas.height = 44;
      this.drawBatchTile(canvas, range, item?.buffer || null, entry.takeId);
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
          this.removeBatchEntry(entry.takeId, entry.start);
          return;
        }
        // Play in place — do not loadIntoSampler (select) on every tile hit.
        playbackApi.playBinding.call(this, item, {
          takeId: entry.takeId,
          start: entry.start,
          end: range?.end,
          random: false,
          pitched: false,
          semitone: 0,
        });
        this.syncPlayingHighlights?.();
      });
      tile.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.showBatchTileMenu(event, entry);
      });
      grid.append(tile);
    });
  },

  drawBatchTile(canvas, range, buffer = this.buffer, takeId = "") {
    if (!buffer || !range) {
      return;
    }
    const width = canvas.width;
    const height = canvas.height;
    const cacheKey = `${takeId}:${range.start}:${range.end}:${width}`;
    if (!this._batchTilePeakCache) {
      this._batchTilePeakCache = new Map();
    }
    let peaks = this._batchTilePeakCache.get(cacheKey);
    if (!peaks) {
      peaks = this.computePeaks(buffer, width, range.start, range.end);
      this._batchTilePeakCache.set(cacheKey, peaks);
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#161616";
    ctx.fillRect(0, 0, width, height);
    const mid = height / 2;
    ctx.fillStyle = "#c45a4c";
    for (let x = 0; x < width; x += 1) {
      const column = peaks[x];
      const top = mid + column.min * mid * 0.9;
      const bottom = mid + column.max * mid * 0.9;
      ctx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
  },

  pickBatchEntry(binding) {
    const entries = batchEntriesFromBinding(binding);
    if (binding?.random && entries.length > 0) {
      return entries[Math.floor(Math.random() * entries.length)];
    }
    if (binding) {
      return {
        takeId: String(binding.takeId || binding.sampleRecordingId || ""),
        start: Number(binding.start) || 0,
      };
    }
    return { takeId: "", start: 0 };
  },

  pickBatchStart(binding) {
    return this.pickBatchEntry(binding).start;
  },

  batchMatchesBinding(binding) {
    const starts = batchEntriesFromBinding(binding).map(batchEntryKey).sort();
    const current = this.currentBatchEntries().map(batchEntryKey).sort();
    return (
      starts.length >= 2 &&
      starts.length === current.length &&
      starts.every((value, index) => value === current[index])
    );
  },

  tryAssignBatchLetter(letter) {
    if (!this.batchOpen || this.batchStarts.length < 2) {
      return false;
    }
    const key = String(letter || "").toLowerCase();
    if (!key) {
      return false;
    }
    if (this.batchMidi != null) {
      return false;
    }
    if (this.batchLetter) {
      if (String(this.batchLetter).toLowerCase() !== key) {
        return false;
      }
    } else {
      const existing = SlicePack.get(key);
      if (existing && !this.batchMatchesBinding(existing)) {
        return false;
      }
    }
    const entries = this.currentBatchEntries();
    if (entries.length < 2) {
      return false;
    }
    const binding = this.buildBatchBinding(entries);
    if (!binding) {
      return false;
    }
    SlicePack.assign(key, binding);
    this.batchLetter = key;
    this.batchMidi = null;
    const pick = entries[Math.floor(Math.random() * entries.length)];
    const item = SampleRecordings.items.find(
      (row) => String(row.id) === pick.takeId
    );
    playbackApi.playBinding.call(this, item, binding);
    this.syncBatchUi();
    this.syncLetterKeys?.();
    this.storeMap();
    return true;
  },

  tryAssignBatchMidi(note) {
    if (!this.batchOpen || this.batchStarts.length < 2) {
      return false;
    }
    const n = Number(note);
    if (!Number.isFinite(n)) {
      return false;
    }
    if (this.batchLetter) {
      return false;
    }
    if (this.batchMidi != null) {
      if (Number(this.batchMidi) !== n) {
        return false;
      }
    } else {
      const existing = SlicePack.getMidi(n);
      if (existing && !this.batchMatchesBinding(existing)) {
        return false;
      }
    }
    const entries = this.currentBatchEntries();
    if (entries.length < 2) {
      return false;
    }
    const binding = this.buildBatchBinding(entries);
    if (!binding) {
      return false;
    }
    SlicePack.assignMidi(n, binding);
    this.batchMidi = n;
    this.batchLetter = null;
    const pick = entries[Math.floor(Math.random() * entries.length)];
    const item = SampleRecordings.items.find(
      (row) => String(row.id) === pick.takeId
    );
    playbackApi.playBinding.call(this, item, binding);
    this.syncMidiKeys();
    this.syncBatchUi();
    this.storeMap();
    return true;
  },
};
