import { Tracks } from "../../../arrangement/tracks/core.js";
import { SampleRecordings } from "../../sample-recordings/index.js";
import { SlicePack } from "../../slice-pack/index.js";
import { packFilterFields } from "./util.js";

export const keysHandleApi = {
  handleLetter(letter, repeat) {
    // Browser key-repeat must not retrigger an assigned slice.
    if (repeat) {
      return;
    }
    Tracks.recordHitKeyAt = performance.now();
    if (this.batchOpen && this.currentBatchEntries().length >= 2) {
      const existing = SlicePack.get(letter);
      if (existing?.random && this.batchMatchesBinding?.(existing)) {
        this.recallLetter(existing);
        return;
      }
      if (this.tryAssignBatchLetter?.(letter)) {
        return;
      }
      // While batching, never override keys or assign slices to a new letter.
      if (existing) {
        this.recallLetter(existing);
      }
      return;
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

  handleMidi(note, velocity = 127) {
    const n = Number(note);
    if (!Number.isFinite(n)) {
      return;
    }
    this.noteGainAmount = this.velocityGainFromMidi?.(velocity) ?? 1;
    try {
      Tracks.recordHitKeyAt = performance.now();
      if (this.batchOpen && this.currentBatchEntries().length >= 2) {
        const existing = SlicePack.getMidi(n);
        if (existing?.random && this.batchMatchesBinding?.(existing)) {
          this.recallLetter(existing);
          return;
        }
        if (this.tryAssignBatchMidi?.(n)) {
          return;
        }
        if (existing) {
          this.recallLetter(existing);
        }
        return;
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
        SampleRecordings.items.find((entry) => entry.buffer === this.buffer)
          ?.id;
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
    } finally {
      this.noteGainAmount = 1;
    }
  },
};
