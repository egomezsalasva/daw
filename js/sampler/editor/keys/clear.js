import { SampleRecordings } from "../../sample-recordings/index.js";
import { SlicePack } from "../../slice-pack/index.js";

export const keysClearApi = {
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
    // Block clears that ride on a right-click / menu gesture.
    if (
      this.suppressKeyClearUntil &&
      performance.now() < this.suppressKeyClearUntil
    ) {
      return;
    }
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
};
