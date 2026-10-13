import { SampleRecordings } from "../../sample-recordings/index.js";
import { SlicePack } from "../../slice-pack/index.js";
import { batchEntriesFromBinding } from "../batch-entries.js";
import { playbackApi } from "../playback.js";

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
      if (binding.pitched) {
        if (binding.takeId !== takeId) {
          return;
        }
        this.pitchKeys[letter] = {
          start: binding.start,
          semitone: binding.semitone,
        };
        return;
      }
      if (binding.random) {
        batchEntriesFromBinding(binding).forEach((entry) => {
          if (entry.takeId === String(takeId)) {
            this.chunkKeys[entry.start] = letter;
          }
        });
        return;
      }
      if (binding.takeId !== takeId) {
        return;
      }
      this.chunkKeys[binding.start] = letter;
    });
    Object.entries(SlicePack.midi || {}).forEach(([note, binding]) => {
      const n = Number(note);
      if (binding.pitched) {
        if (binding.takeId !== takeId) {
          return;
        }
        this.pitchMidi[n] = {
          start: binding.start,
          semitone: binding.semitone,
        };
        return;
      }
      if (binding.random) {
        batchEntriesFromBinding(binding).forEach((entry) => {
          if (entry.takeId === String(takeId)) {
            this.chunkMidi[entry.start] = n;
          }
        });
        return;
      }
      if (binding.takeId !== takeId) {
        return;
      }
      this.chunkMidi[binding.start] = n;
    });
    this.syncSlices();
    this.syncPitchKeys();
    this.syncLetterKeys();
    this.syncMidiKeys();
    this.draw();
  },

  recallLetter(binding) {
    if (!binding) {
      return;
    }
    this.selectedPitch = null;
    // Play from the binding's buffer directly — do not loadIntoSampler
    // (that stash/split/draw path is what made Q→A feel delayed).
    const fallback = SampleRecordings.items.find(
      (entry) => String(entry.id) === String(binding.takeId || "")
    );
    playbackApi.playBinding.call(this, fallback, binding);
    const voice = this.playBinding;
    if (
      voice &&
      String(voice.takeId) === String(SampleRecordings.selectedId || "")
    ) {
      this.selectedChunk = Number(voice.start);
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
