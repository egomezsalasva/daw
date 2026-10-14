import { Tracks } from "../../../arrangement/tracks/core.js";
import { SampleRecordings } from "../../sample-recordings/index.js";
import { midiNoteName } from "../../../shared/midi-notes.js";
import { SlicePack } from "../../slice-pack/index.js";
import { batchEntriesFromBinding } from "../batch-entries.js";
import { samplerDrop, waveformCanvas } from "../dom.js";

function bindingIsPlaying(binding, voice, playing) {
  if (!playing || !voice || !binding) {
    return false;
  }
  if (binding.random) {
    return batchEntriesFromBinding(binding).some(
      (entry) =>
        entry.takeId === String(voice.takeId) &&
        entry.start === Number(voice.start)
    );
  }
  return (
    String(voice.takeId) === String(binding.takeId) &&
    voice.semitone === binding.semitone &&
    Boolean(voice.pitched) === Boolean(binding.pitched) &&
    Number(voice.start) === Number(binding.start)
  );
}

export const keysSyncApi = {
  makeChunkBadge(label, left, top, onClear) {
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "chunk-key-badge";
    badge.setAttribute("aria-label", `Clear ${label}`);
    badge.title = `Clear ${label}`;
    badge.style.left = `${left}px`;
    badge.style.top = `${top}px`;
    const text = document.createElement("span");
    text.className = "chunk-key-label";
    text.textContent = label;
    const clear = document.createElement("span");
    clear.className = "chunk-key-clear";
    clear.textContent = "×";
    badge.append(text, clear);
    badge.addEventListener("click", (event) => {
      event.stopPropagation();
      onClear();
    });
    return badge;
  },

  syncChunkButtons() {
    const layer = document.getElementById("chunkButtons");
    if (!layer) {
      return;
    }
    layer.replaceChildren();
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const width = waveformCanvas.getBoundingClientRect().width;
    if (width <= 0) {
      return;
    }
    const view = this.viewRange();
    const span = Math.max(1, view.end - view.start);
    const row = 18;

    this.sliceRanges().forEach((range) => {
      if (range.end <= view.start || range.start >= view.end) {
        return;
      }
      const origin =
        this.dragTransient && range.start === this.dragTransient.current
          ? this.dragTransient.from
          : range.start;
      const letter =
        this.chunkKeys[origin] || this.chunkKeys[range.start] || null;
      const midi =
        this.chunkMidi[origin] ?? this.chunkMidi[range.start] ?? null;
      const pitches = this.pitchBindingsFor(origin);
      const pitchMidis = this.pitchMidiBindingsFor(origin);
      if (
        !letter &&
        midi == null &&
        pitches.length === 0 &&
        pitchMidis.length === 0
      ) {
        return;
      }

      const left = ((range.start - view.start) / span) * width + 4;
      let top = 2;

      if (letter) {
        layer.append(
          this.makeChunkBadge(letter.toUpperCase(), left, top, () =>
            this.clearSliceLetter(range.start)
          )
        );
        top += row;
      }
      if (midi != null) {
        layer.append(
          this.makeChunkBadge(midiNoteName(midi), left, top, () =>
            this.clearSliceMidi(range.start)
          )
        );
        top += row;
      }
      pitches.forEach((binding) => {
        const interval =
          binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
        layer.append(
          this.makeChunkBadge(
            `${binding.letter.toUpperCase()} (${interval})`,
            left,
            top,
            () => this.clearSlicePitchLetter(range.start, binding.semitone)
          )
        );
        top += row;
      });
      pitchMidis.forEach((binding) => {
        const interval =
          binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
        layer.append(
          this.makeChunkBadge(
            `${midiNoteName(binding.note)} (${interval})`,
            left,
            top,
            () => this.clearSlicePitchMidi(range.start, binding.semitone)
          )
        );
        top += row;
      });
    });
  },

  selectPitch(semitone) {
    this.selectedPitch = this.selectedPitch === semitone ? null : semitone;
    this.playPitched(semitone);
    this.syncPitchKeys();
  },

  clearPitchKey(semitone) {
    if (this.selectedChunk === null) {
      return;
    }
    if (SampleRecordings.selectedId) {
      SlicePack.remove(
        SampleRecordings.selectedId,
        this.selectedChunk,
        semitone,
        true
      );
    }
    this.storeMap();
  },

  togglePitchKeys() {
    this.pitchOpen = !this.pitchOpen;
    this.syncTransport();
    this.syncPitchKeys();
  },

  /** Cheap play-state update — no DOM rebuild / peak redraw. */
  syncPlayingHighlights() {
    const voice = this.playBinding;
    const playing = Boolean(this.playing && voice);
    document.querySelectorAll("#letterKeys .letter-key").forEach((button) => {
      const letter = String(
        button.dataset.letter || button.textContent || ""
      ).toLowerCase();
      button.classList.toggle(
        "is-playing",
        bindingIsPlaying(SlicePack.keys[letter], voice, playing)
      );
    });
    document.querySelectorAll("#midiKeys .midi-key").forEach((button) => {
      const label = String(button.textContent || "");
      const note = Object.keys(SlicePack.midi || {}).find(
        (value) => midiNoteName(Number(value)) === label
      );
      button.classList.toggle(
        "is-playing",
        bindingIsPlaying(
          note != null ? SlicePack.midi[String(note)] : null,
          voice,
          playing
        )
      );
    });
    document
      .querySelectorAll("#batchGrid .batch-tile, #tagSearchGrid .batch-tile")
      .forEach((tile) => {
        tile.classList.toggle(
          "is-playing",
          playing &&
            String(tile.dataset.takeId) === String(voice.takeId) &&
            Number(tile.dataset.start) === Number(voice.start)
        );
      });
  },

  syncLetterKeys() {
    const root = document.getElementById("letterKeys");
    if (!root) {
      return;
    }
    const qwerty = "qwertyuiopasdfghjklzxcvbnm";
    const letters = Object.keys(SlicePack.keys).sort(
      (left, right) => qwerty.indexOf(left) - qwerty.indexOf(right)
    );
    root.classList.toggle("is-open", letters.length > 0);
    root.replaceChildren();
    letters.forEach((letter) => {
      const binding = SlicePack.keys[letter];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "letter-key";
      button.classList.toggle(
        "is-playing",
        bindingIsPlaying(binding, this.playBinding, this.playing)
      );
      button.textContent = letter.toUpperCase();
      const item = SampleRecordings.items.find(
        (entry) => entry.id === binding.takeId
      );
      const interval =
        binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
      button.title = binding.pitched
        ? `${letter.toUpperCase()} · ${item?.name || "clip"} · ${interval}`
        : binding.random
          ? `${letter.toUpperCase()} · ${item?.name || "clip"} · random batch`
          : `${letter.toUpperCase()} · ${item?.name || "clip"}`;
      button.dataset.letter = letter;
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        Tracks.recordHitKeyAt = performance.now();
        // Same path as keyboard — play only, no pack/UI rebuild.
        this.recallLetter(SlicePack.get(letter) || binding);
      });
      root.append(button);
    });
    this.syncBatchListUi?.();
  },

  syncMidiKeys() {
    const root = document.getElementById("midiKeys");
    if (!root) {
      return;
    }
    const notes = Object.keys(SlicePack.midi || {})
      .map(Number)
      .filter((note) => Number.isFinite(note))
      .sort((left, right) => left - right);
    root.classList.toggle("is-open", notes.length > 0);
    root.replaceChildren();
    notes.forEach((note) => {
      const binding = SlicePack.midi[String(note)];
      if (!binding) {
        return;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "letter-key midi-key";
      button.classList.toggle(
        "is-playing",
        bindingIsPlaying(binding, this.playBinding, this.playing)
      );
      button.textContent = midiNoteName(note);
      const item = SampleRecordings.items.find(
        (entry) => entry.id === binding.takeId
      );
      const interval =
        binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
      button.title = binding.pitched
        ? `${midiNoteName(note)} · ${item?.name || "clip"} · ${interval}`
        : binding.random
          ? `${midiNoteName(note)} · ${item?.name || "clip"} · random batch`
          : `${midiNoteName(note)} · ${item?.name || "clip"}`;
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        Tracks.recordHitKeyAt = performance.now();
        this.recallLetter(binding);
      });
      root.append(button);
    });
  },

  syncPitchKeys() {
    document.querySelectorAll("#pitchKeys .pitch-key").forEach((button) => {
      const semitone = Number(button.dataset.semitone);
      const key =
        this.selectedChunk === null
          ? null
          : this.pitchLetterFor(this.selectedChunk, semitone);
      const midi =
        this.selectedChunk === null
          ? null
          : this.pitchMidiFor(this.selectedChunk, semitone);
      const playing =
        this.pitchOpen &&
        this.playing &&
        this.playBinding &&
        this.playBinding.start !== null &&
        this.playBinding.semitone === semitone &&
        this.playBinding.takeId === SampleRecordings.selectedId;
      button.classList.toggle(
        "is-selected",
        this.selectedPitch === semitone && !playing
      );
      button.classList.toggle("is-playing", Boolean(playing));
      button.replaceChildren();
      const label = document.createElement("span");
      label.textContent = key
        ? key.toUpperCase()
        : midi != null
          ? midiNoteName(midi)
          : String(semitone);
      button.append(label);
      if (key || midi != null) {
        const clear = document.createElement("span");
        clear.className = "pitch-key-clear";
        clear.textContent = "×";
        clear.addEventListener("click", (event) => {
          event.stopPropagation();
          this.clearPitchKey(semitone);
        });
        button.append(clear);
      }
    });
  },
};
