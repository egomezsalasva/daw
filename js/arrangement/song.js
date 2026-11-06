import { encodeWav } from "../shared/audio.js";
import { BPM, BEATS_PER_BAR } from "../shared/constants.js";
import { Sampler } from "../sampler/editor/core.js";
import { SlicePack } from "../sampler/slice-pack/index.js";
import { Tracks } from "./tracks/core.js";
import { Transport } from "./transport.js";

/** Clip ids in a snapshot whose wav bytes are missing (would destroy audio on save). */
export function clipIdsMissingWav(payload) {
  const missing = [];
  const trackClips = payload?.tracks?.clips || {};
  Object.entries(trackClips).forEach(([trackId, list]) => {
    (Array.isArray(list) ? list : []).forEach((clip) => {
      const wav = clip?.wav;
      const ok =
        wav &&
        (typeof wav.byteLength === "number"
          ? wav.byteLength > 0
          : typeof wav.length === "number" && wav.length > 0);
      if (!ok) {
        missing.push({ trackId: String(trackId), id: String(clip?.id || "") });
      }
    });
  });
  return missing;
}

function saveSucceeded(result) {
  return result === true || result?.ok === true;
}

export const Song = {
  name: "",
  pendingRemoveName: null,
  pendingNewAfterSave: false,
  /** Set when a load dropped clip audio — blocks overwrite saves. */
  loadIssues: null,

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

  warnLoadIssues(missingClipIds) {
    const count = missingClipIds.length;
    window.alert(
      `Song loaded incompletely: ${count} clip${
        count === 1 ? "" : "s"
      } missing audio. Saving is blocked so the file on disk is not overwritten.`
    );
  },

  warnSaveBlocked(reason) {
    if (reason === "load-incomplete") {
      window.alert(
        "Cannot save: this song loaded with missing clip audio. Start a new song or reload a complete copy to avoid overwriting the file on disk."
      );
      return;
    }
    if (reason === "missing-wav") {
      window.alert(
        "Cannot save: some clips have no audio in memory. The song on disk was left unchanged."
      );
      return;
    }
    window.alert("Could not save song. The file on disk was left unchanged.");
  },

  /** Build + validate snapshot; returns payload or null if save must abort. */
  prepareSavePayload(name) {
    if (this.loadIssues?.missingClipIds?.length) {
      this.warnSaveBlocked("load-incomplete");
      return null;
    }
    const payload = this.snapshot();
    payload.name = name;
    const missing = clipIdsMissingWav(payload);
    if (missing.length > 0) {
      this.warnSaveBlocked("missing-wav");
      return null;
    }
    return payload;
  },

  askNew() {
    document.getElementById("songNewModal")?.showModal();
  },

  closeNew() {
    const modal = document.getElementById("songNewModal");
    if (modal?.open) {
      modal.close();
    }
  },

  /** Yes = save first, No = discard and start blank. */
  async respondNewSave(shouldSave) {
    this.closeNew();
    if (shouldSave) {
      if (this.name && window.daw?.song) {
        const payload = this.prepareSavePayload(this.name);
        if (!payload) {
          return;
        }
        const saved = await window.daw.song.save(payload);
        if (!saveSucceeded(saved)) {
          this.warnSaveBlocked(saved?.reason || "write-failed");
          return;
        }
        await this.createNew();
        return;
      }
      this.pendingNewAfterSave = true;
      this.openSave();
      return;
    }
    await this.createNew();
  },

  /** Blank arrangement + clear sampler key assignments. */
  async createNew() {
    this.pendingNewAfterSave = false;
    this.loadIssues = null;
    this.closeNew();
    this.name = "";
    await window.daw?.song?.clearLast?.();

    Transport.stop();
    await Tracks.loadSong({
      tracks: {
        ids: ["1", "2"],
        nextId: 3,
        nextClip: 1,
        activeId: "1",
        listWidth: Tracks.listWidth || 180,
        heights: { 1: 80, 2: 80 },
        muted: {},
        volumeDb: { 1: 0, 2: 0 },
        inputMode: { 1: "sampler", 2: "sampler" },
        fxChains: { 1: [], 2: [] },
        clips: { 1: [], 2: [] },
      },
    });

    Transport.setBpm(BPM);
    Transport.loop = false;
    Transport.loopStart = 0;
    Transport.loopEnd = BEATS_PER_BAR * 4;
    Transport.metronome = false;
    Transport.position = 0;
    const loopButton = document.getElementById("loopToggle");
    if (loopButton) {
      loopButton.classList.toggle("is-active", false);
      loopButton.setAttribute("aria-pressed", "false");
    }
    const metronomeButton = document.getElementById("metronome");
    if (metronomeButton) {
      metronomeButton.classList.toggle("is-active", false);
      metronomeButton.setAttribute("aria-pressed", "false");
    }
    Transport.layoutLoop();
    Transport.syncUi();

    Sampler.closeTagSearch?.();
    Sampler.closeBatchPanel?.();
    SlicePack.reset();
  },

  openSave() {
    if (this.loadIssues?.missingClipIds?.length) {
      this.warnSaveBlocked("load-incomplete");
      this.pendingNewAfterSave = false;
      return;
    }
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
    this.pendingNewAfterSave = false;
    document.getElementById("songSaveModal")?.close();
  },

  async saveNamed() {
    const modal = document.getElementById("songSaveModal");
    const input = document.getElementById("songNameInput");
    const name = String(input?.value || "").trim();
    if (!name || !window.daw?.song) {
      return;
    }
    const payload = this.prepareSavePayload(name);
    if (!payload) {
      return;
    }
    const saved = await window.daw.song.save(payload);
    if (!saveSucceeded(saved)) {
      this.warnSaveBlocked(saved?.reason || "write-failed");
      return;
    }
    this.name = name;
    this.loadIssues = null;
    modal?.close();
    if (this.pendingNewAfterSave) {
      this.pendingNewAfterSave = false;
      await this.createNew();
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
    const loadResult = await Tracks.loadSong(data);
    const missingClipIds = [
      ...new Set(
        [
          ...(Array.isArray(data.missingClipIds) ? data.missingClipIds : []),
          ...(Array.isArray(loadResult?.missingClipIds)
            ? loadResult.missingClipIds
            : []),
        ].map(String)
      ),
    ];
    if (missingClipIds.length > 0) {
      this.loadIssues = { missingClipIds };
      this.warnLoadIssues(missingClipIds);
    } else {
      this.loadIssues = null;
    }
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
  document.getElementById("songNew")?.addEventListener("click", () => {
    Song.askNew();
  });
  document.getElementById("songNewYes")?.addEventListener("click", () => {
    Song.respondNewSave(true);
  });
  document.getElementById("songNewNo")?.addEventListener("click", () => {
    Song.respondNewSave(false);
  });
  document.getElementById("songNewCancel")?.addEventListener("click", () => {
    Song.closeNew();
  });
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
  document.getElementById("songSaveModal")?.addEventListener("cancel", () => {
    Song.pendingNewAfterSave = false;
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
