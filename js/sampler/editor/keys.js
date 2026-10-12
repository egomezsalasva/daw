import {
  filterTransients,
  findTransientCandidates,
} from "../../shared/audio.js";
import { SampleRecordings } from "../sample-recordings/index.js";
import { midiNoteName } from "../../shared/midi-notes.js";
import { SlicePack } from "../slice-pack/index.js";
import { samplerDrop, waveformCanvas } from "./dom.js";

function packFilterFields(sampler, start) {
  const filter = sampler.filterFor(start);
  return { filterLow: filter.low, filterHigh: filter.high };
}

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
    this.selectedPitch = null;
    this.selectedChunk =
      this.selectedChunk === range.start ? null : range.start;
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
  pullFromSlicePack() {
    const takeId = SampleRecordings.selectedId;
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
    Object.entries(SlicePack.keys).forEach(([letter, binding]) => {
      if (binding.takeId !== takeId) {
        return;
      }
      if (binding.pitched) {
        this.pitchKeys[letter] = {
          start: binding.start,
          semitone: binding.semitone,
        };
      } else if (binding.random && Array.isArray(binding.starts)) {
        binding.starts.forEach((start) => {
          this.chunkKeys[Number(start)] = letter;
        });
      } else {
        this.chunkKeys[binding.start] = letter;
      }
    });
    Object.entries(SlicePack.midi || {}).forEach(([note, binding]) => {
      if (binding.takeId !== takeId) {
        return;
      }
      const n = Number(note);
      if (binding.pitched) {
        this.pitchMidi[n] = {
          start: binding.start,
          semitone: binding.semitone,
        };
      } else if (binding.random && Array.isArray(binding.starts)) {
        binding.starts.forEach((start) => {
          this.chunkMidi[Number(start)] = n;
        });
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
    if (takeId && takeId !== String(SampleRecordings.selectedId || "")) {
      SampleRecordings.select(takeId);
    }
    if (!this.buffer) {
      return;
    }
    const start = this.pickBatchStart(binding);
    this.selectedChunk = start;
    this.selectedPitch = null;
    this.syncSlices();
    this.syncPitchKeys();
    this.playSlice(start, binding.semitone || 0, Boolean(binding.pitched));
    if (this.batchOpen) {
      this.syncBatchUi?.();
    }
  },
  handleLetter(letter, repeat) {
    // Browser key-repeat must not retrigger an assigned slice.
    if (repeat) {
      return;
    }
    if (this.batchOpen && this.batchStarts.length >= 2) {
      const existing = SlicePack.get(letter);
      if (existing?.random && this.batchMatchesBinding?.(existing)) {
        this.recallLetter(existing);
        return;
      }
      if (this.tryAssignBatchLetter?.(letter)) {
        return;
      }
    }
    const binding = SlicePack.get(letter);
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
      SampleRecordings.selectedId ||
      SampleRecordings.items.find((entry) => entry.buffer === this.buffer)?.id;
    const pitched = this.selectedPitch !== null;
    const semitone = pitched ? this.selectedPitch : 0;
    if (
      (takeId && SlicePack.letterFor(takeId, range.start, semitone, pitched)) ||
      (!pitched && this.chunkKeys[range.start]) ||
      (pitched && this.pitchLetterFor(range.start, semitone))
    ) {
      return;
    }
    if (takeId) {
      SlicePack.assign(letter, {
        takeId,
        start: range.start,
        end: range.end,
        semitone,
        pitched,
        reverb: this.reverbFor(range.start),
        ...packFilterFields(this, range.start),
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
    if (this.batchOpen && this.batchStarts.length >= 2) {
      const existing = SlicePack.getMidi(n);
      if (existing?.random && this.batchMatchesBinding?.(existing)) {
        this.recallLetter(existing);
        return;
      }
      if (this.tryAssignBatchMidi?.(n)) {
        return;
      }
    }
    const binding = SlicePack.getMidi(n);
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
      SampleRecordings.selectedId ||
      SampleRecordings.items.find((entry) => entry.buffer === this.buffer)?.id;
    const pitched = this.selectedPitch !== null;
    const semitone = pitched ? this.selectedPitch : 0;
    if (
      (takeId &&
        SlicePack.midiFor(takeId, range.start, semitone, pitched) != null) ||
      (!pitched && this.chunkMidi[range.start] != null) ||
      (pitched && this.pitchMidiFor(range.start, semitone) != null)
    ) {
      return;
    }
    if (takeId) {
      SlicePack.assignMidi(n, {
        takeId,
        start: range.start,
        end: range.end,
        semitone,
        pitched,
        reverb: this.reverbFor(range.start),
        ...packFilterFields(this, range.start),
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
    this.clearSliceBinding(start, { letter: true, midi: true });
  },
  clearSliceLetter(start) {
    this.clearSliceBinding(start, { letter: true });
  },
  clearSliceMidi(start) {
    this.clearSliceBinding(start, { midi: true });
  },
  clearSlicePitchLetter(start, semitone) {
    this.clearSliceBinding(start, { pitchedLetter: true, semitone });
  },
  clearSlicePitchMidi(start, semitone) {
    this.clearSliceBinding(start, { pitchedMidi: true, semitone });
  },
  clearSliceBinding(
    start,
    {
      letter = false,
      midi = false,
      pitchedLetter = false,
      pitchedMidi = false,
      semitone = 0,
    } = {}
  ) {
    const sample = Number(start);
    const takeId = SampleRecordings.selectedId;
    const tone = Number(semitone) || 0;

    if (letter) {
      if (takeId) {
        const key = SlicePack.letterFor(takeId, sample, 0, false);
        if (key) {
          const binding = SlicePack.keys[key];
          if (binding?.random && Array.isArray(binding.starts)) {
            SlicePack.dropStart(takeId, sample);
          } else {
            delete SlicePack.keys[key];
          }
        }
      }
      delete this.chunkKeys[sample];
      delete this.chunkKeys[String(sample)];
    }

    if (midi) {
      if (takeId) {
        const note = SlicePack.midiFor(takeId, sample, 0, false);
        if (note != null) {
          const binding = SlicePack.midi[String(note)];
          if (binding?.random && Array.isArray(binding.starts)) {
            SlicePack.dropStart(takeId, sample);
          } else {
            delete SlicePack.midi[String(note)];
          }
        }
      }
      delete this.chunkMidi[sample];
      delete this.chunkMidi[String(sample)];
    }

    if (pitchedLetter) {
      if (takeId) {
        const key = SlicePack.letterFor(takeId, sample, tone, true);
        if (key) {
          delete SlicePack.keys[key];
        }
      }
      Object.keys(this.pitchKeys).forEach((key) => {
        const binding = this.pitchKeys[key];
        if (binding.start === sample && (binding.semitone || 0) === tone) {
          delete this.pitchKeys[key];
        }
      });
    }

    if (pitchedMidi) {
      if (takeId) {
        const note = SlicePack.midiFor(takeId, sample, tone, true);
        if (note != null) {
          delete SlicePack.midi[String(note)];
        }
      }
      Object.keys(this.pitchMidi).forEach((note) => {
        const binding = this.pitchMidi[note];
        if (binding.start === sample && (binding.semitone || 0) === tone) {
          delete this.pitchMidi[note];
        }
      });
    }

    if (takeId) {
      this.pullFromSlicePack();
    } else {
      this.syncSlices();
      this.syncPitchKeys();
      this.syncLetterKeys();
      this.syncMidiKeys();
      this.draw();
    }
    this.storeMap();
  },
  pitchMidiBindingsFor(start) {
    return Object.keys(this.pitchMidi)
      .map((note) => ({
        note: Number(note),
        start: this.pitchMidi[note].start,
        semitone: this.pitchMidi[note].semitone,
      }))
      .filter((binding) => binding.start === start)
      .sort((left, right) => left.semitone - right.semitone);
  },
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
      const playing =
        this.playing &&
        this.playBinding &&
        this.playBinding.takeId === binding.takeId &&
        this.playBinding.semitone === binding.semitone &&
        Boolean(this.playBinding.pitched) === Boolean(binding.pitched) &&
        (binding.random && Array.isArray(binding.starts)
          ? binding.starts.map(Number).includes(Number(this.playBinding.start))
          : this.playBinding.start === binding.start);
      button.classList.toggle("is-playing", Boolean(playing));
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
      const playing =
        this.playing &&
        this.playBinding &&
        this.playBinding.takeId === binding.takeId &&
        this.playBinding.semitone === binding.semitone &&
        Boolean(this.playBinding.pitched) === Boolean(binding.pitched) &&
        (binding.random && Array.isArray(binding.starts)
          ? binding.starts.map(Number).includes(Number(this.playBinding.start))
          : this.playBinding.start === binding.start);
      button.classList.toggle("is-playing", Boolean(playing));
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
