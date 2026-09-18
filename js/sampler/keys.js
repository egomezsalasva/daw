import { filterTransients, findTransientCandidates } from "../audio.js";
import { Library } from "../library.js";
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
    if (!takeId) {
      this.syncSlices();
      this.syncPitchKeys();
      this.syncLetterKeys();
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
    this.syncSlices();
    this.syncPitchKeys();
    this.syncLetterKeys();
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
      const key =
        this.dragTransient && range.start === this.dragTransient.current
          ? this.chunkKeys[this.dragTransient.from] ||
            this.chunkKeys[range.start]
          : this.chunkKeys[range.start];
      if (!key || range.end <= view.start || range.start >= view.end) {
        return;
      }
      const left = ((range.start - view.start) / span) * width;
      const chunkWidth = ((range.end - range.start) / span) * width;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chunk-clear";
      button.setAttribute("aria-label", `Clear ${key.toUpperCase()}`);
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
    const letter = this.pitchLetterFor(this.selectedChunk, semitone);
    if (letter && Library.selectedId) {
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
  syncPitchKeys() {
    document.querySelectorAll("#pitchKeys .pitch-key").forEach((button) => {
      const semitone = Number(button.dataset.semitone);
      const key =
        this.selectedChunk === null
          ? null
          : this.pitchLetterFor(this.selectedChunk, semitone);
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
      label.textContent = key ? key.toUpperCase() : String(semitone);
      button.append(label);
      if (key) {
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
