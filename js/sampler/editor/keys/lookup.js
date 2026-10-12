import { SampleRecordings } from "../../sample-recordings/index.js";
import { SlicePack } from "../../slice-pack/index.js";

export const keysLookupApi = {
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
};
