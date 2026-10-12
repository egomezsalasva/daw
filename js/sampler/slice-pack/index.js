import { SampleRecordings } from "../sample-recordings/index.js";
import { Sampler } from "../editor/core.js";
import {
  isDefaultFilter,
  normalizeFilter,
  readFilterMap,
} from "../editor/filter-map.js";
import { clampReverb, readReverbMap } from "../editor/reverb-map.js";

export const SlicePack = {
  name: "",
  keys: {},
  /** @type {Record<string, object>} MIDI note number → binding */
  midi: {},

  get(letter) {
    return this.keys[letter] || null;
  },

  getMidi(note) {
    return this.midi[String(note)] || null;
  },

  letterFor(takeId, start, semitone, pitched) {
    const sample = Number(start);
    return (
      Object.keys(this.keys).find((letter) => {
        const binding = this.keys[letter];
        if (
          binding.takeId !== String(takeId) ||
          binding.semitone !== semitone ||
          Boolean(binding.pitched) !== Boolean(pitched)
        ) {
          return false;
        }
        if (binding.random && Array.isArray(binding.starts)) {
          return binding.starts.map(Number).includes(sample);
        }
        return binding.start === sample;
      }) || null
    );
  },

  midiFor(takeId, start, semitone, pitched) {
    const sample = Number(start);
    const found = Object.keys(this.midi).find((note) => {
      const binding = this.midi[note];
      if (
        binding.takeId !== String(takeId) ||
        binding.semitone !== semitone ||
        Boolean(binding.pitched) !== Boolean(pitched)
      ) {
        return false;
      }
      if (binding.random && Array.isArray(binding.starts)) {
        return binding.starts.map(Number).includes(sample);
      }
      return binding.start === sample;
    });
    return found == null ? null : Number(found);
  },

  bindingShape(binding) {
    const shape = {
      takeId: String(binding.takeId),
      start: Number(binding.start),
      end: Number(binding.end),
      semitone: Number(binding.semitone) || 0,
      pitched: Boolean(binding.pitched),
      reverb: clampReverb(binding.reverb),
    };
    if (binding.filterLow != null || binding.filterHigh != null) {
      const filter = normalizeFilter(binding.filterLow, binding.filterHigh);
      if (!isDefaultFilter(filter.low, filter.high)) {
        shape.filterLow = filter.low;
        shape.filterHigh = filter.high;
      }
    }
    const starts = Array.isArray(binding.starts)
      ? [
          ...new Set(
            binding.starts.map(Number).filter((value) => Number.isFinite(value))
          ),
        ].sort((left, right) => left - right)
      : [];
    if (binding.random && starts.length > 1) {
      shape.random = true;
      shape.starts = starts;
      shape.start = starts[0];
    }
    return shape;
  },

  assign(letter, binding) {
    this.keys[letter] = this.bindingShape(binding);
    Sampler.pullFromSlicePack();
  },

  assignMidi(note, binding) {
    this.midi[String(note)] = this.bindingShape(binding);
    Sampler.pullFromSlicePack();
  },

  attachFilter(binding, map, sample) {
    const stored =
      map?.sliceFilter?.[sample] || map?.sliceFilter?.[String(sample)];
    if (!stored) {
      return binding;
    }
    const filter = normalizeFilter(stored.low, stored.high);
    if (!isDefaultFilter(filter.low, filter.high)) {
      binding.filterLow = filter.low;
      binding.filterHigh = filter.high;
    }
    return binding;
  },

  importTake(takeId, map, buffer) {
    const ranges = buffer
      ? Sampler.rangesFromMap(buffer, map)
      : Sampler.sliceRanges();
    const endOf = (start) =>
      ranges.find((range) => range.start === start)?.end ?? start;

    const batchStarts = new Set();
    Object.entries(map?.chunkBatches || {}).forEach(([letter, starts]) => {
      const key = String(letter || "").toLowerCase();
      const list = Array.isArray(starts)
        ? [
            ...new Set(
              starts.map(Number).filter((value) => Number.isFinite(value))
            ),
          ].sort((left, right) => left - right)
        : [];
      if (!key || key.length !== 1 || list.length < 2 || this.keys[key]) {
        return;
      }
      list.forEach((sample) => batchStarts.add(sample));
      this.keys[key] = this.attachFilter(
        {
          takeId: String(takeId),
          start: list[0],
          end: endOf(list[0]),
          starts: list,
          random: true,
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[list[0]]),
        },
        map,
        list[0]
      );
    });
    Object.entries(map?.midiBatches || {}).forEach(([note, starts]) => {
      const key = String(Number(note));
      const list = Array.isArray(starts)
        ? [
            ...new Set(
              starts.map(Number).filter((value) => Number.isFinite(value))
            ),
          ].sort((left, right) => left - right)
        : [];
      if (!Number.isFinite(Number(note)) || list.length < 2 || this.midi[key]) {
        return;
      }
      list.forEach((sample) => batchStarts.add(sample));
      this.midi[key] = this.attachFilter(
        {
          takeId: String(takeId),
          start: list[0],
          end: endOf(list[0]),
          starts: list,
          random: true,
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[list[0]]),
        },
        map,
        list[0]
      );
    });

    Object.entries(map?.chunkKeys || {}).forEach(([start, letter]) => {
      const key = String(letter || "").toLowerCase();
      const sample = Number(start);
      if (
        !key ||
        key.length !== 1 ||
        this.keys[key] ||
        batchStarts.has(sample)
      ) {
        return;
      }
      this.keys[key] = this.attachFilter(
        {
          takeId: String(takeId),
          start: sample,
          end: endOf(sample),
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
    Object.entries(map?.pitchKeys || {}).forEach(([letter, binding]) => {
      const key = String(letter || "").toLowerCase();
      if (!key || key.length !== 1 || this.keys[key] || !binding) {
        return;
      }
      const sample = Number(binding.start);
      this.keys[key] = this.attachFilter(
        {
          takeId: String(takeId),
          start: sample,
          end: endOf(sample),
          semitone: Number(binding.semitone) || 0,
          pitched: true,
          reverb: clampReverb(binding.reverb ?? map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
    Object.entries(map?.chunkMidi || {}).forEach(([start, note]) => {
      const key = String(Number(note));
      const sample = Number(start);
      if (
        !Number.isFinite(Number(note)) ||
        this.midi[key] ||
        batchStarts.has(sample)
      ) {
        return;
      }
      this.midi[key] = this.attachFilter(
        {
          takeId: String(takeId),
          start: sample,
          end: endOf(sample),
          semitone: 0,
          pitched: false,
          reverb: clampReverb(map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
    Object.entries(map?.pitchMidi || {}).forEach(([note, binding]) => {
      const key = String(Number(note));
      if (!Number.isFinite(Number(note)) || this.midi[key] || !binding) {
        return;
      }
      const sample = Number(binding.start);
      this.midi[key] = this.attachFilter(
        {
          takeId: String(takeId),
          start: sample,
          end: endOf(sample),
          semitone: Number(binding.semitone) || 0,
          pitched: true,
          reverb: clampReverb(binding.reverb ?? map?.sliceReverb?.[sample]),
        },
        map,
        sample
      );
    });
  },

  remove(takeId, start, semitone, pitched) {
    const letter = this.letterFor(takeId, start, semitone, pitched);
    if (letter) {
      delete this.keys[letter];
    }
    const note = this.midiFor(takeId, start, semitone, pitched);
    if (note != null) {
      delete this.midi[String(note)];
    }
    if (letter || note != null) {
      Sampler.pullFromSlicePack();
    }
  },

  relocate(takeId, from, to) {
    Object.values(this.keys).forEach((binding) => {
      if (binding.takeId === String(takeId) && binding.start === from) {
        binding.start = to;
      }
    });
    Object.values(this.midi).forEach((binding) => {
      if (binding.takeId === String(takeId) && binding.start === from) {
        binding.start = to;
      }
    });
    this.refreshEnds(takeId);
    Sampler.pullFromSlicePack();
  },

  refreshEnds(takeId) {
    if (SampleRecordings.selectedId !== String(takeId)) {
      return;
    }
    const ranges = Sampler.sliceRanges();
    const update = (binding) => {
      if (binding.takeId !== String(takeId)) {
        return;
      }
      const range = ranges.find((entry) => entry.start === binding.start);
      if (range) {
        binding.end = range.end;
      }
    };
    Object.values(this.keys).forEach(update);
    Object.values(this.midi).forEach(update);
  },

  dropTake(takeId) {
    const id = String(takeId);
    Object.keys(this.keys).forEach((letter) => {
      if (this.keys[letter].takeId === id) {
        delete this.keys[letter];
      }
    });
    Object.keys(this.midi).forEach((note) => {
      if (this.midi[note].takeId === id) {
        delete this.midi[note];
      }
    });
  },

  dropStart(takeId, start) {
    const id = String(takeId);
    const sample = Number(start);
    let changed = false;
    Object.keys(this.keys).forEach((letter) => {
      const binding = this.keys[letter];
      if (binding.takeId !== id) {
        return;
      }
      if (binding.random && Array.isArray(binding.starts)) {
        const next = binding.starts
          .map(Number)
          .filter((value) => value !== sample);
        if (next.length === binding.starts.length) {
          return;
        }
        changed = true;
        if (next.length > 1) {
          binding.starts = next;
          binding.start = next[0];
        } else {
          delete this.keys[letter];
        }
        return;
      }
      if (binding.start === sample) {
        delete this.keys[letter];
        changed = true;
      }
    });
    Object.keys(this.midi).forEach((note) => {
      const binding = this.midi[note];
      if (binding.takeId !== id) {
        return;
      }
      if (binding.random && Array.isArray(binding.starts)) {
        const next = binding.starts
          .map(Number)
          .filter((value) => value !== sample);
        if (next.length === binding.starts.length) {
          return;
        }
        changed = true;
        if (next.length > 1) {
          binding.starts = next;
          binding.start = next[0];
        } else {
          delete this.midi[note];
        }
        return;
      }
      if (binding.start === sample) {
        delete this.midi[note];
        changed = true;
      }
    });
    if (changed) {
      Sampler.pullFromSlicePack();
    }
  },

  play(letter) {
    const binding = this.get(letter);
    if (!binding) {
      return false;
    }
    const item = SampleRecordings.items.find(
      (entry) => entry.id === binding.takeId
    );
    if (!item?.buffer) {
      return false;
    }
    return Sampler.playBinding(item, binding);
  },

  apply(data) {
    this.name = data?.name || "";
    this.keys = {};
    this.midi = {};
    Object.entries(data?.keys || {}).forEach(([letter, binding]) => {
      if (letter.length !== 1 || !binding) {
        return;
      }
      this.keys[letter.toLowerCase()] = this.bindingShape({
        takeId: String(binding.takeId),
        start: Number(binding.start),
        end: Number(binding.end),
        starts: binding.starts,
        random: Boolean(binding.random),
        semitone: Number(binding.semitone) || 0,
        pitched: Boolean(binding.pitched) || Number(binding.semitone) !== 0,
        reverb: clampReverb(binding.reverb),
        filterLow: binding.filterLow,
        filterHigh: binding.filterHigh,
      });
    });
    Object.entries(data?.midi || {}).forEach(([note, binding]) => {
      const key = String(Number(note));
      if (!Number.isFinite(Number(note)) || !binding) {
        return;
      }
      this.midi[key] = this.bindingShape({
        takeId: String(binding.takeId),
        start: Number(binding.start),
        end: Number(binding.end),
        starts: binding.starts,
        random: Boolean(binding.random),
        semitone: Number(binding.semitone) || 0,
        pitched: Boolean(binding.pitched) || Number(binding.semitone) !== 0,
        reverb: clampReverb(binding.reverb),
        filterLow: binding.filterLow,
        filterHigh: binding.filterHigh,
      });
    });
    this.applyMaps(data?.maps);
    [...Object.values(this.keys), ...Object.values(this.midi)].forEach(
      (binding) => {
        const item = SampleRecordings.items.find(
          (entry) => entry.id === binding.takeId
        );
        if (!item) {
          return;
        }
        item.map = item.map || {};
        if (binding.reverb > 0) {
          item.map.sliceReverb = {
            ...(item.map.sliceReverb || {}),
            [binding.start]: clampReverb(binding.reverb),
          };
        }
        if (binding.filterLow != null || binding.filterHigh != null) {
          const filter = normalizeFilter(binding.filterLow, binding.filterHigh);
          if (!isDefaultFilter(filter.low, filter.high)) {
            item.map.sliceFilter = {
              ...(item.map.sliceFilter || {}),
              [binding.start]: filter,
            };
          }
        }
      }
    );
    const current = SampleRecordings.items.find(
      (item) => item.id === SampleRecordings.selectedId
    );
    if (current?.map) {
      Sampler.applyMap(current.map);
    }
    Sampler.pullFromSlicePack();
  },

  snapshotMaps() {
    SampleRecordings.stash();
    const maps = {};
    SampleRecordings.items.forEach((item) => {
      const map = item.map || {};
      maps[item.id] = {
        transientStep: Number(map.transientStep) || 1,
        manualTransients: Array.isArray(map.manualTransients)
          ? map.manualTransients.map(Number)
          : [],
        suppressedTransients: Array.isArray(map.suppressedTransients)
          ? map.suppressedTransients.map(Number)
          : [],
        sliceReverb: readReverbMap(map.sliceReverb),
        sliceFilter: readFilterMap(map.sliceFilter),
      };
    });
    return maps;
  },

  applyMaps(maps) {
    if (!maps || typeof maps !== "object") {
      return;
    }
    SampleRecordings.items.forEach((item) => {
      const snap = maps[item.id] || maps[String(item.id)];
      if (!snap) {
        return;
      }
      item.map = {
        ...(item.map || {}),
        transientStep: Math.min(
          3,
          Math.max(1, Number(snap.transientStep) || 1)
        ),
        manualTransients: Array.isArray(snap.manualTransients)
          ? snap.manualTransients.map(Number)
          : [],
        suppressedTransients: Array.isArray(snap.suppressedTransients)
          ? snap.suppressedTransients.map(Number)
          : [],
        sliceReverb: readReverbMap(snap.sliceReverb),
        sliceFilter: readFilterMap(snap.sliceFilter),
      };
      window.daw?.sampleRecordings?.saveMeta({
        id: item.id,
        map: item.map,
      });
    });
  },

  openSave() {
    const modal = document.getElementById("packSaveModal");
    const input = document.getElementById("packNameInput");
    input.value = this.name || "";
    modal.showModal();
    input.focus();
    input.select();
  },

  async saveNamed() {
    const modal = document.getElementById("packSaveModal");
    const input = document.getElementById("packNameInput");
    const name = input.value.trim();
    if (!name || !window.daw?.slicePack) {
      return;
    }
    const saved = await window.daw.slicePack.save({
      name,
      keys: this.keys,
      midi: this.midi,
      maps: this.snapshotMaps(),
    });
    if (saved) {
      this.name = name;
      modal.close();
    }
  },

  closeSave() {
    document.getElementById("packSaveModal").close();
  },

  pendingRemoveName: null,

  async openLoader() {
    if (!window.daw?.slicePack) {
      return;
    }
    const names = await window.daw.slicePack.list();
    const list = document.getElementById("packList");
    const modal = document.getElementById("packLoadModal");
    list.replaceChildren();
    if (names.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No saved slice packs";
      empty.style.cursor = "default";
      list.append(empty);
    }
    names.forEach((name) => {
      const row = document.createElement("li");
      const title = document.createElement("span");
      title.className = "pack-list-name";
      title.textContent = name;
      const bin = document.createElement("button");
      bin.type = "button";
      bin.className = "audio-item-remove";
      bin.setAttribute("aria-label", `Remove ${name}`);
      bin.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l.5 1.5H14v1.5H2V3.5h3.5L6 2zm1 4.5V12h1.5V6.5H7zm2.5 0V12H11V6.5h-1.5zM4.5 6.5H6V12H4.5V6.5zM3 13.5h10V5H3v8.5z"/></svg>';
      bin.addEventListener("click", (event) => {
        event.stopPropagation();
        this.askRemove(name);
      });
      row.append(title, bin);
      row.addEventListener("click", async () => {
        const data = await window.daw.slicePack.load(name);
        if (data) {
          this.apply(data);
        }
        modal.close();
      });
      list.append(row);
    });
    if (!modal.open) {
      modal.showModal();
    }
  },

  askRemove(name) {
    this.pendingRemoveName = name;
    document.getElementById("packDeleteMessage").textContent =
      `Remove ${name}?`;
    document.getElementById("packDeleteModal").showModal();
  },

  cancelRemove() {
    this.pendingRemoveName = null;
    const modal = document.getElementById("packDeleteModal");
    if (modal.open) {
      modal.close();
    }
  },

  async confirmRemove() {
    const name = this.pendingRemoveName;
    this.pendingRemoveName = null;
    const modal = document.getElementById("packDeleteModal");
    if (modal.open) {
      modal.close();
    }
    if (!name || !window.daw?.slicePack) {
      return;
    }
    await window.daw.slicePack.remove(name);
    if (this.name === name) {
      this.name = "";
    }
    await this.openLoader();
  },

  askReset() {
    document.getElementById("packResetModal").showModal();
  },

  closeReset() {
    const modal = document.getElementById("packResetModal");
    if (modal.open) {
      modal.close();
    }
  },

  takeInKeys(takeId, keys) {
    const id = String(takeId);
    return Object.values(keys || {}).some(
      (binding) => String(binding.takeId) === id
    );
  },

  async slicePacksUsingTake(takeId) {
    const names = [];
    if (
      this.takeInKeys(takeId, this.keys) ||
      this.takeInKeys(takeId, this.midi)
    ) {
      names.push(this.name || "the current pack");
    }
    if (!window.daw?.slicePack) {
      return names;
    }
    const saved = await window.daw.slicePack.list();
    for (const name of saved) {
      if (names.includes(name)) {
        continue;
      }
      const data = await window.daw.slicePack.load(name);
      if (
        this.takeInKeys(takeId, data?.keys) ||
        this.takeInKeys(takeId, data?.midi)
      ) {
        names.push(name);
      }
    }
    return names;
  },

  reset() {
    this.closeReset();
    this.keys = {};
    this.midi = {};
    this.name = "";
    Sampler.selectedPitch = null;
    SampleRecordings.items.forEach((item) => {
      if (!item.map) {
        return;
      }
      item.map.chunkKeys = {};
      item.map.pitchKeys = {};
      item.map.chunkMidi = {};
      item.map.pitchMidi = {};
      item.map.sliceReverb = {};
      item.map.sliceFilter = {};
      window.daw?.sampleRecordings?.saveMeta({
        id: item.id,
        map: item.map,
      });
    });
    Sampler.pullFromSlicePack();
    Sampler.storeMap();
  },
};

export function bindSlicePack() {
  document.getElementById("packSave").addEventListener("click", () => {
    SlicePack.openSave();
  });
  document.getElementById("packLoad").addEventListener("click", () => {
    SlicePack.openLoader();
  });
  document.getElementById("packReset").addEventListener("click", () => {
    SlicePack.askReset();
  });
  document.getElementById("packResetCancel").addEventListener("click", () => {
    SlicePack.closeReset();
  });
  document.getElementById("packResetOk").addEventListener("click", () => {
    SlicePack.reset();
  });
  document.getElementById("packSaveOk").addEventListener("click", () => {
    SlicePack.saveNamed();
  });
  document.getElementById("packSaveCancel").addEventListener("click", () => {
    SlicePack.closeSave();
  });
  document
    .getElementById("packNameInput")
    .addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        SlicePack.saveNamed();
      }
    });
  document.getElementById("packLoadClose").addEventListener("click", () => {
    document.getElementById("packLoadModal").close();
  });
  document.getElementById("packDeleteCancel").addEventListener("click", () => {
    SlicePack.cancelRemove();
  });
  document.getElementById("packDeleteOk").addEventListener("click", () => {
    SlicePack.confirmRemove();
  });
  document.getElementById("packDeleteModal").addEventListener("cancel", () => {
    SlicePack.pendingRemoveName = null;
  });
}
