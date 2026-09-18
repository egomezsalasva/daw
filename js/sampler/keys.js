import { filterTransients, findTransientCandidates } from "../audio.js";
import { Library } from "../library.js";
import { midiNoteName } from "../midi-notes.js";
import { Pack } from "../pack.js";
import { samplerDrop, waveformCanvas } from "./dom.js";

export const keysApi = {
  sliceRanges() {
    if (!this.buffer) {
      return [];
    }
    const starts = (this.transients.length > 0 ? this.transients : [0])
      .map((sample) => this.markerSample(sample))
      .sort((left, right) => left - right);
    const ranges = [];
    for (let i = 0; i < starts.length; i += 1) {
      ranges.push({
        start: starts[i],
        end: i + 1 < starts.length ? starts[i + 1] : this.buffer.length,
      });
    }
    return ranges;
  },
  rangesFromMap(buffer, map) {
    if (!buffer) {
      return [];
    }
    const skipped = new Set((map?.suppressedTransients || []).map(Number));
    const starts = new Set([0]);
    filterTransients(
      findTransientCandidates(buffer),
      Math.min(3, Math.max(1, Number(map?.transientStep) || 1))
    ).forEach((sample) => {
      if (!skipped.has(sample) && sample > 0) {
        starts.add(sample);
      }
    });
    (map?.manualTransients || []).forEach((sample) => {
      const value = Number(sample);
      if (value > 0) {
        starts.add(value);
      }
    });
    const list = [...starts].sort((left, right) => left - right);
    return list.map((start, index) => ({
      start,
      end: index + 1 < list.length ? list[index + 1] : buffer.length,
    }));
  },
  rangeForStart(start) {
    return this.sliceRanges().find((range) => range.start === start) || null;
  },
  selectChunkAt(ratio) {
    if (!this.buffer || samplerDrop.classList.contains("is-live")) {
      return;
    }
    const sample = Math.max(
      0,
      Math.min(this.buffer.length - 1, this.sampleAtRatio(ratio))
    );
    const range = this.sliceRanges().find(
      (entry) => sample >= entry.start && sample < entry.end
    );
    if (!range) {
      return;
    }
    this.selectedTransient = null;
    this.selectedChunk =
      this.selectedChunk === range.start ? null : range.start;
    this.selectedPitch = null;
    this.syncSlices();
    this.syncPitchKeys();
    this.draw();
  },
  startForKey(letter) {
    const start = Object.keys(this.chunkKeys).find(
      (key) => this.chunkKeys[key] === letter
    );
    return start === undefined ? null : Number(start);
  },
  pitchBindingForKey(letter) {
    return this.pitchKeys[letter] || null;
  },
  pitchLetterFor(start, semitone) {
    return (
      Object.keys(this.pitchKeys).find((letter) => {
        const binding = this.pitchKeys[letter];
        return binding.start === start && binding.semitone === semitone;
      }) || null
    );
  },
  pitchBindingsFor(start) {
    return Object.keys(this.pitchKeys)
      .map((letter) => ({
        letter,
        start: this.pitchKeys[letter].start,
        semitone: this.pitchKeys[letter].semitone,
      }))
      .filter((binding) => binding.start === start)
      .sort((left, right) => left.semitone - right.semitone);
  },
  pullFromPack() {
    const takeId = Library.selectedId;
    this.chunkKeys = {};
    this.pitchKeys = {};
    this.chunkMidi = {};
    this.pitchMidi = {};
    if (!takeId) {
      this.syncSlices();
      this.syncPitchKeys();
      this.syncLetterKeys();
      this.syncMidiKeys();
      this.draw();
      return;
    }
    Object.entries(Pack.keys).forEach(([letter, binding]) => {
      if (binding.takeId !== takeId) {
        return;
      }
      if (binding.pitched) {
        this.pitchKeys[letter] = {
          start: binding.start,
          semitone: binding.semitone,
        };
      } else {
        this.chunkKeys[binding.start] = letter;
      }
    });
    Object.entries(Pack.midi || {}).forEach(([note, binding]) => {
      if (binding.takeId !== takeId) {
        return;
      }
      const n = Number(note);
      if (binding.pitched) {
        this.pitchMidi[n] = {
          start: binding.start,
          semitone: binding.semitone,
        };
      } else {
        this.chunkMidi[binding.start] = n;
      }
    });
    this.syncSlices();
    this.syncPitchKeys();
    this.syncLetterKeys();
    this.syncMidiKeys();
    this.draw();
  },
  recallLetter(binding) {
    const takeId = String(binding.takeId || "");
    if (takeId && takeId !== String(Library.selectedId || "")) {
      Library.select(takeId);
    }
    if (!this.buffer) {
      return;
    }
    this.selectedChunk = binding.start;
    this.selectedPitch = null;
    this.syncSlices();
    this.syncPitchKeys();
    this.playSlice(
      binding.start,
      binding.semitone || 0,
      Boolean(binding.pitched)
    );
  },
  handleLetter(letter, repeat) {
    // Browser key-repeat must not retrigger an assigned slice.
    if (repeat) {
      return;
    }
    const binding = Pack.get(letter);
    if (binding) {
      this.recallLetter(binding);
      return;
    }
    const assignedPitch = this.pitchBindingForKey(letter);
    if (assignedPitch) {
      this.playSlice(assignedPitch.start, assignedPitch.semitone, true);
      return;
    }
    const assignedChunk = this.startForKey(letter);
    if (assignedChunk !== null) {
      this.playSlice(assignedChunk);
      return;
    }
    if (!this.buffer) {
      return;
    }
    const range =
      this.selectedChunk === null
        ? null
        : this.rangeForStart(this.selectedChunk);
    if (!range) {
      return;
    }
    const takeId =
      Library.selectedId ||
      Library.items.find((entry) => entry.buffer === this.buffer)?.id;
    const pitched = this.selectedPitch !== null;
    const semitone = pitched ? this.selectedPitch : 0;
    if (
      (takeId && Pack.letterFor(takeId, range.start, semitone, pitched)) ||
      (!pitched && this.chunkKeys[range.start]) ||
      (pitched && this.pitchLetterFor(range.start, semitone))
    ) {
      return;
    }
    if (takeId) {
      Pack.assign(letter, {
        takeId,
        start: range.start,
        end: range.end,
        semitone,
        pitched,
        reverb: this.reverbFor(range.start),
      });
    } else if (pitched) {
      this.pitchKeys[letter] = { start: range.start, semitone };
    } else {
      this.chunkKeys[range.start] = letter;
      this.syncSlices();
      this.draw();
    }
    if (pitched) {
      this.selectedPitch = null;
      this.syncPitchKeys();
    }
    this.playSlice(range.start, semitone, pitched);
    this.storeMap();
  },
  midiForStart(start) {
    const note = this.chunkMidi[start];
    return note == null ? null : Number(note);
  },
  pitchMidiFor(start, semitone) {
    const found = Object.keys(this.pitchMidi).find((note) => {
      const binding = this.pitchMidi[note];
      return binding.start === start && binding.semitone === semitone;
    });
    return found == null ? null : Number(found);
  },
  handleMidi(note) {
    const n = Number(note);
    if (!Number.isFinite(n)) {
      return;
    }
    const binding = Pack.getMidi(n);
    if (binding) {
      this.recallLetter(binding);
      return;
    }
    const assignedPitch = this.pitchMidi[n];
    if (assignedPitch) {
      this.playSlice(assignedPitch.start, assignedPitch.semitone, true);
      return;
    }
    const assignedChunk = Object.keys(this.chunkMidi).find(
      (start) => Number(this.chunkMidi[start]) === n
    );
    if (assignedChunk !== undefined) {
      this.playSlice(Number(assignedChunk));
      return;
    }
    if (!this.buffer) {
      return;
    }
    const range =
      this.selectedChunk === null
        ? null
        : this.rangeForStart(this.selectedChunk);
    if (!range) {
      return;
    }
    const takeId =
      Library.selectedId ||
      Library.items.find((entry) => entry.buffer === this.buffer)?.id;
    const pitched = this.selectedPitch !== null;
    const semitone = pitched ? this.selectedPitch : 0;
    if (
      (takeId &&
        Pack.midiFor(takeId, range.start, semitone, pitched) != null) ||
      (!pitched && this.chunkMidi[range.start] != null) ||
      (pitched && this.pitchMidiFor(range.start, semitone) != null)
    ) {
      return;
    }
    if (takeId) {
      Pack.assignMidi(n, {
        takeId,
        start: range.start,
        end: range.end,
        semitone,
        pitched,
        reverb: this.reverbFor(range.start),
      });
    } else if (pitched) {
      this.pitchMidi[n] = { start: range.start, semitone };
    } else {
      this.chunkMidi[range.start] = n;
      this.syncSlices();
      this.draw();
    }
    if (pitched) {
      this.selectedPitch = null;
      this.syncPitchKeys();
    }
    this.syncMidiKeys();
    this.playSlice(range.start, semitone, pitched);
    this.storeMap();
  },
  clearChunkKey(start) {
    if (Library.selectedId) {
      Pack.remove(Library.selectedId, start, 0, false);
    }
    this.storeMap();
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
    this.sliceRanges().forEach((range) => {
      const letter =
        this.dragTransient && range.start === this.dragTransient.current
          ? this.chunkKeys[this.dragTransient.from] ||
            this.chunkKeys[range.start]
          : this.chunkKeys[range.start];
      const midi =
        this.dragTransient && range.start === this.dragTransient.current
          ? (this.chunkMidi[this.dragTransient.from] ??
            this.chunkMidi[range.start])
          : this.chunkMidi[range.start];
      if (
        (!letter && midi == null) ||
        range.end <= view.start ||
        range.start >= view.end
      ) {
        return;
      }
      const left = ((range.start - view.start) / span) * width;
      const chunkWidth = ((range.end - range.start) / span) * width;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chunk-clear";
      const label = [
        letter?.toUpperCase(),
        midi != null ? midiNoteName(midi) : "",
      ]
        .filter(Boolean)
        .join(" · ");
      button.setAttribute("aria-label", `Clear ${label}`);
      button.textContent = "×";
      button.style.left = `${Math.max(left + 2, left + chunkWidth - 16)}px`;
      button.style.top = "2px";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.clearChunkKey(range.start);
      });
      layer.append(button);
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
    if (Library.selectedId) {
      Pack.remove(Library.selectedId, this.selectedChunk, semitone, true);
    }
    this.storeMap();
  },
  togglePitchKeys() {
    this.pitchOpen = !this.pitchOpen;
    this.syncTransport();
    this.syncPitchKeys();
  },
  syncLetterKeys() {
    const root = document.getElementById("letterKeys");
    if (!root) {
      return;
    }
    const qwerty = "qwertyuiopasdfghjklzxcvbnm";
    const letters = Object.keys(Pack.keys).sort(
      (left, right) => qwerty.indexOf(left) - qwerty.indexOf(right)
    );
    root.classList.toggle("is-open", letters.length > 0);
    root.replaceChildren();
    letters.forEach((letter) => {
      const binding = Pack.keys[letter];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "letter-key";
      const playing =
        this.playing &&
        this.playBinding &&
        this.playBinding.takeId === binding.takeId &&
        this.playBinding.start === binding.start &&
        this.playBinding.semitone === binding.semitone &&
        Boolean(this.playBinding.pitched) === Boolean(binding.pitched);
      button.classList.toggle("is-playing", Boolean(playing));
      button.textContent = letter.toUpperCase();
      const item = Library.items.find((entry) => entry.id === binding.takeId);
      const interval =
        binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
      button.title = binding.pitched
        ? `${letter.toUpperCase()} · ${item?.name || "clip"} · ${interval}`
        : `${letter.toUpperCase()} · ${item?.name || "clip"}`;
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => this.recallLetter(binding));
      root.append(button);
    });
  },
  syncMidiKeys() {
    const root = document.getElementById("midiKeys");
    if (!root) {
      return;
    }
    const notes = Object.keys(Pack.midi || {})
      .map(Number)
      .filter((note) => Number.isFinite(note))
      .sort((left, right) => left - right);
    root.classList.toggle("is-open", notes.length > 0);
    root.replaceChildren();
    notes.forEach((note) => {
      const binding = Pack.midi[String(note)];
      if (!binding) {
        return;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "letter-key midi-key";
      const playing =
        this.playing &&
        this.playBinding &&
        this.playBinding.takeId === binding.takeId &&
        this.playBinding.start === binding.start &&
        this.playBinding.semitone === binding.semitone &&
        Boolean(this.playBinding.pitched) === Boolean(binding.pitched);
      button.classList.toggle("is-playing", Boolean(playing));
      button.textContent = midiNoteName(note);
      const item = Library.items.find((entry) => entry.id === binding.takeId);
      const interval =
        binding.semitone > 0 ? `+${binding.semitone}` : `${binding.semitone}`;
      button.title = binding.pitched
        ? `${midiNoteName(note)} · ${item?.name || "clip"} · ${interval}`
        : `${midiNoteName(note)} · ${item?.name || "clip"}`;
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => this.recallLetter(binding));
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
        this.playBinding.takeId === Library.selectedId;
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
