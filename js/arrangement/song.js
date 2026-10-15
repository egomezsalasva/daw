import { encodeWav } from "../shared/audio.js";
import { Sampler } from "../sampler/editor/core.js";
import { Tracks } from "./tracks/core.js";
import { Transport } from "./transport.js";

export const Song = {
  name: "",
  pendingRemoveName: null,

  snapshot() {
    const clips = {};
    Tracks.ids.forEach((trackId) => {
      clips[trackId] = (Tracks.clips[trackId] || []).map((clip) => ({
        id: clip.id,
        startBeat: clip.startBeat,
        offset: clip.offset,
        duration: clip.duration,
        rate: clip.rate || 1,
        z: clip.z || 0,
        warps: (clip.warps || []).map((warp) => ({ ...warp })),
        transientStep: clip.transientStep == null ? 1 : clip.transientStep,
        wav: clip.buffer ? new Uint8Array(encodeWav(clip.buffer)) : null,
      }));
    });
    return {
      name: this.name,
      transport: {
        bpm: Transport.bpm,
        loop: Boolean(Transport.loop),
        loopStart: Transport.loopStart,
        loopEnd: Transport.loopEnd,
        metronome: Boolean(Transport.metronome),
        position: Transport.position,
      },
      tracks: {
        ids: Tracks.ids.slice(),
        nextId: Tracks.nextId,
        nextClip: Tracks.nextClip,
        activeId: Tracks.activeId,
        listWidth: Tracks.listWidth,
        heights: { ...Tracks.heights },
        muted: { ...Tracks.muted },
        volumeDb: { ...Tracks.volumeDb },
        inputMode: { ...Tracks.inputMode },
        fxChains: Object.fromEntries(
          Tracks.ids.map((id) => [
            id,
            (Tracks.fxChains?.[id] || []).map((entry) => ({
              id: entry.id,
              type: entry.type,
              params: { ...(entry.params || {}) },
            })),
          ])
        ),
        clips,
      },
    };
  },

  openSave() {
    const modal = document.getElementById("songSaveModal");
    const input = document.getElementById("songNameInput");
    if (!modal || !input) {
      return;
    }
    // Set the name after showModal — Chromium restores default "" on open.
    const existing = String(this.name || "").trim();
    modal.showModal();
    input.value = existing;
    input.focus();
    if (existing) {
      input.select();
    }
  },

  closeSave() {
    document.getElementById("songSaveModal")?.close();
  },

  async saveNamed() {
    const modal = document.getElementById("songSaveModal");
    const input = document.getElementById("songNameInput");
    const name = String(input?.value || "").trim();
    if (!name || !window.daw?.song) {
      return;
    }
    const payload = this.snapshot();
    payload.name = name;
    const saved = await window.daw.song.save(payload);
    if (saved) {
      this.name = name;
      modal?.close();
    }
  },

  async openLoader() {
    if (!window.daw?.song) {
      return;
    }
    const names = await window.daw.song.list();
    const list = document.getElementById("songList");
    const modal = document.getElementById("songLoadModal");
    if (!list || !modal) {
      return;
    }
    list.replaceChildren();
    if (names.length === 0) {
      const empty = document.createElement("li");
      empty.textContent = "No saved songs";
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
        const data = await window.daw.song.load(name);
        if (data) {
          await this.apply(data, name);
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
    const message = document.getElementById("songDeleteMessage");
    if (message) {
      message.textContent = `Remove ${name}?`;
    }
    document.getElementById("songDeleteModal")?.showModal();
  },

  cancelRemove() {
    this.pendingRemoveName = null;
    const modal = document.getElementById("songDeleteModal");
    if (modal?.open) {
      modal.close();
    }
  },

  async confirmRemove() {
    const name = this.pendingRemoveName;
    this.pendingRemoveName = null;
    const modal = document.getElementById("songDeleteModal");
    if (modal?.open) {
      modal.close();
    }
    if (!name || !window.daw?.song) {
      return;
    }
    await window.daw.song.remove(name);
    if (this.name === name) {
      this.name = "";
    }
    // Always rebuild the list (delete confirm can leave the loader modal
    // without an open refresh otherwise).
    await this.openLoader();
  },

  setLoading(visible, message = "Loading song…") {
    const overlay = document.getElementById("songLoading");
    const label = document.getElementById("songLoadingMessage");
    if (!overlay) {
      return;
    }
    if (label) {
      label.textContent = message;
    }
    overlay.hidden = !visible;
    overlay.setAttribute("aria-busy", visible ? "true" : "false");
    document.body.classList.toggle("is-song-loading", Boolean(visible));
  },

  /** Reload the song that was open last time the app closed. */
  async restoreLast() {
    if (!window.daw?.song?.getLast || !window.daw?.song?.load) {
      return null;
    }
    const name = await window.daw.song.getLast();
    if (!name) {
      return null;
    }
    this.setLoading(true, `Loading ${name}…`);
    try {
      const data = await window.daw.song.load(name);
      if (!data) {
        return null;
      }
      await this.apply(data, name);
      return name;
    } finally {
      this.setLoading(false);
    }
  },

  async apply(data, fallbackName = "") {
    if (!data?.tracks) {
      return;
    }
    this.name = String(data.name || fallbackName || "").trim();
    await Tracks.loadSong(data);
    const transport = data.transport || {};
    Transport.stop();
    Transport.setBpm(transport.bpm);
    Transport.loop = Boolean(transport.loop);
    Transport.loopStart = Math.max(0, Number(transport.loopStart) || 0);
    Transport.loopEnd = Math.max(
      Transport.loopStart + 1,
      Number(transport.loopEnd) || Transport.loopEnd
    );
    Transport.metronome = Boolean(transport.metronome);
    Transport.position = Math.max(0, Number(transport.position) || 0);
    const loopButton = document.getElementById("loopToggle");
    if (loopButton) {
      loopButton.classList.toggle("is-active", Transport.loop);
      loopButton.setAttribute(
        "aria-pressed",
        Transport.loop ? "true" : "false"
      );
    }
    const metronomeButton = document.getElementById("metronome");
    if (metronomeButton) {
      metronomeButton.classList.toggle("is-active", Transport.metronome);
      metronomeButton.setAttribute(
        "aria-pressed",
        Transport.metronome ? "true" : "false"
      );
    }
    Transport.layoutLoop();
    Transport.syncUi();
  },
};

export function bindSong() {
  document.getElementById("songSave")?.addEventListener("click", () => {
    Song.openSave();
  });
  document.getElementById("songLoad")?.addEventListener("click", () => {
    Song.openLoader();
  });
  document.getElementById("songSaveOk")?.addEventListener("click", () => {
    Song.saveNamed();
  });
  document.getElementById("songSaveCancel")?.addEventListener("click", () => {
    Song.closeSave();
  });
  document.getElementById("songLoadClose")?.addEventListener("click", () => {
    document.getElementById("songLoadModal")?.close();
  });
  document.getElementById("songDeleteCancel")?.addEventListener("click", () => {
    Song.cancelRemove();
  });
  document.getElementById("songDeleteOk")?.addEventListener("click", () => {
    Song.confirmRemove();
  });
  document.getElementById("songDeleteModal")?.addEventListener("cancel", () => {
    Song.pendingRemoveName = null;
  });
  document
    .getElementById("songNameInput")
    ?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        Song.saveNamed();
      }
    });
}
