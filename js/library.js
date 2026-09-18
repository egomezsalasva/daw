import { encodeWav } from "./audio.js";
import { Pack } from "./pack.js";
import { Sampler } from "./sampler/core.js";
import { samplerTime } from "./sampler/dom.js";
import { splitTake } from "./stems.js";
import { formatSeconds } from "./util.js";

const audioList = document.getElementById("audioList");
const audioEmpty = document.getElementById("audioEmpty");
const confirmModal = document.getElementById("confirmModal");
const confirmMessage = document.getElementById("confirmMessage");

export const Library = {
  items: [],
  selectedId: null,
  nextId: 1,
  pendingRemoveId: null,

  add({ buffer, name, peaks, duration }) {
    const item = {
      id: String(this.nextId),
      buffer,
      name: `Take ${this.nextId} - ${name}`,
      peaks,
      duration,
      map: {
        transientStep: 1,
        manualTransients: [],
        suppressedTransients: [],
        chunkKeys: {},
        sliceReverb: {},
        pitchKeys: {},
      },
    };
    this.nextId += 1;
    this.items.unshift(item);
    this.selectedId = item.id;
    this.render();
    this.persist(item);
    return item;
  },

  stash() {
    const item = this.items.find((entry) => entry.id === this.selectedId);
    if (!item || !Sampler.buffer || Sampler.buffer !== item.buffer) {
      return;
    }
    item.map = Sampler.exportMap();
    window.daw?.library?.saveMeta({
      id: item.id,
      map: item.map,
    });
  },

  applyCurrent() {
    const item = this.items.find((entry) => entry.id === this.selectedId);
    if (item?.map) {
      Sampler.applyMap(item.map);
    }
    Sampler.pullFromPack();
  },

  persist(item) {
    if (!window.daw?.library || !item.buffer) {
      return;
    }
    window.daw.library.save({
      id: item.id,
      name: item.name,
      duration: item.duration,
      wav: new Uint8Array(encodeWav(item.buffer)),
    });
  },

  forget(id) {
    window.daw?.library?.remove(id);
  },

  async restore() {
    if (!window.daw?.library) {
      return;
    }
    const data = await window.daw.library.loadAll();
    this.nextId = Math.max(1, Number(data.nextId) || 1);
    for (const entry of data.items) {
      try {
        const bytes = entry.wav.buffer.slice(
          entry.wav.byteOffset,
          entry.wav.byteOffset + entry.wav.byteLength
        );
        const buffer = await Sampler.context().decodeAudioData(bytes);
        this.items.push({
          id: String(entry.id),
          buffer,
          name: entry.name,
          peaks: null,
          duration: entry.duration || buffer.duration,
          map: entry.map || {},
        });
      } catch {
        // Skip a take that no longer decodes.
      }
    }
    this.render();
    this.items.forEach((item) => {
      if (item.map) {
        Pack.importTake(item.id, item.map, item.buffer);
      }
    });
    if (this.items[0]) {
      this.select(this.items[0].id);
    }
  },

  select(id) {
    const item = this.items.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    if (this.selectedId === id && Sampler.buffer === item.buffer) {
      return;
    }
    this.stash();
    this.selectedId = id;
    Sampler.stopPlayback();
    Sampler.buffer = item.buffer;
    Sampler.sampleName = item.name;
    Sampler.previewPeaks = item.buffer ? null : item.peaks;
    Sampler.cachedPeaks = null;
    Sampler.preferSample = true;
    samplerTime.textContent = formatSeconds(item.duration);
    Sampler.showRecorded();
    this.render();
  },

  async askRemove(id) {
    const item = this.items.find((entry) => entry.id === id);
    if (!item) {
      return;
    }
    const packs = await Pack.packsUsingTake(id);
    if (packs.length > 0) {
      const list =
        packs.length === 1
          ? packs[0]
          : packs.length === 2
            ? `${packs[0]} and ${packs[1]}`
            : `${packs.slice(0, -1).join(", ")}, and ${packs[packs.length - 1]}`;
      document.getElementById("clipLockedMessage").textContent =
        `Can't remove ${item.name}. It's used by ${list}. Delete the pack first.`;
      document.getElementById("clipLockedModal").showModal();
      return;
    }
    this.pendingRemoveId = id;
    confirmMessage.textContent = `Remove ${item.name}?`;
    confirmModal.showModal();
  },

  cancelRemove() {
    this.pendingRemoveId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
  },

  confirmRemove() {
    const id = this.pendingRemoveId;
    this.pendingRemoveId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
    if (id) {
      this.remove(id);
    }
  },

  remove(id) {
    const index = this.items.findIndex((entry) => entry.id === id);
    if (index === -1) {
      return;
    }
    const [removed] = this.items.splice(index, 1);
    Pack.dropTake(id);
    if (Sampler.playBinding?.takeId === String(id)) {
      Sampler.stopPlayback();
    }
    this.forget(id);
    if (this.selectedId !== id && Sampler.buffer !== removed.buffer) {
      this.render();
      return;
    }
    const next = this.items[index] || this.items[index - 1];
    if (next) {
      this.select(next.id);
      return;
    }
    this.selectedId = null;
    Sampler.clear("Drop an audio file");
    this.render();
  },

  render() {
    if (!audioList || !audioEmpty) {
      return;
    }
    audioEmpty.hidden = this.items.length > 0;
    audioList.replaceChildren();
    this.items.forEach((item) => {
      const row = document.createElement("li");
      row.className = "audio-item";
      if (item.id === this.selectedId) {
        row.classList.add("is-selected");
      }
      const title = document.createElement("span");
      title.className = "audio-item-name";
      title.textContent = item.name;
      const time = document.createElement("span");
      time.className = "audio-item-time";
      time.textContent = formatSeconds(item.duration);
      const split = document.createElement("button");
      split.type = "button";
      split.className = "audio-item-split";
      split.setAttribute("aria-label", `Split stems for ${item.name}`);
      split.title = "Split stems";
      split.textContent = "Split";
      split.addEventListener("click", (event) => {
        event.stopPropagation();
        this.select(item.id);
        splitTake(item);
      });
      const bin = document.createElement("button");
      bin.type = "button";
      bin.className = "audio-item-remove";
      bin.setAttribute("aria-label", `Remove ${item.name}`);
      bin.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l.5 1.5H14v1.5H2V3.5h3.5L6 2zm1 4.5V12h1.5V6.5H7zm2.5 0V12H11V6.5h-1.5zM4.5 6.5H6V12H4.5V6.5zM3 13.5h10V5H3v8.5z"/></svg>';
      bin.addEventListener("click", (event) => {
        event.stopPropagation();
        this.askRemove(item.id);
      });
      row.append(title, time, split, bin);
      row.addEventListener("click", () => this.select(item.id));
      audioList.append(row);
    });
  },
};

export function bindLibrary() {
  document.getElementById("clipLockedClose").addEventListener("click", () => {
    document.getElementById("clipLockedModal").close();
  });
  document.getElementById("confirmCancel").addEventListener("click", () => {
    Library.cancelRemove();
  });
  document.getElementById("confirmOk").addEventListener("click", () => {
    Library.confirmRemove();
  });
  confirmModal.addEventListener("cancel", () => {
    Library.pendingRemoveId = null;
  });
}
