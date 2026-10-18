import { encodeWav } from "../../shared/audio.js";
import { SlicePack } from "../slice-pack/index.js";
import { Sampler } from "../editor/core.js";
import { readTagMap } from "../editor/tags.js";
import { ROOT, normalizeSampleRecordingMeta } from "./util.js";

export const persistApi = {
  add({
    buffer,
    name,
    peaks,
    duration,
    folderId = undefined,
    meta = null,
    recordedAt = undefined,
  }) {
    let parent;
    if (folderId !== undefined) {
      parent = folderId;
    } else if (this.path.length) {
      parent = this.path[this.path.length - 1];
    } else {
      const dayFolder = this.ensureDayFolder();
      parent = dayFolder?.id ?? ROOT;
      // Open today's folder so the new sample recording is visible at root.
      if (dayFolder && !this.path.length) {
        this.path = [dayFolder.id];
      }
    }
    const item = {
      id: String(this.nextId),
      buffer,
      name: `Sample recording ${this.nextId} - ${name}`,
      peaks,
      duration,
      folderId: parent != null ? String(parent) : null,
      meta: normalizeSampleRecordingMeta(meta),
      recordedAt: (() => {
        const ms = Number(recordedAt);
        return Number.isFinite(ms) && ms > 0 ? ms : Date.now();
      })(),
      map: {
        transientStep: 1,
        manualTransients: [],
        suppressedTransients: [],
        chunkKeys: {},
        sliceReverb: {},
        sliceFilter: {},
        sliceTags: {},
        pitchKeys: {},
      },
    };
    this.nextId += 1;
    this.items.unshift(item);
    this.setSampleRecordingSelection([item.id], item.id);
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
    window.daw?.sampleRecordings?.saveMeta({
      id: item.id,
      map: item.map,
      folderId: item.folderId,
    });
  },

  applyCurrent() {
    const item = this.items.find((entry) => entry.id === this.selectedId);
    if (item?.map) {
      Sampler.applyMap(item.map);
    }
    const working = this.sampleRecordingWorkingBpm(item);
    if (Number.isFinite(working) && working > 0) {
      Sampler.sampleRecordingBpm = working;
    } else {
      Sampler.sampleRecordingBpm = null;
    }
    Sampler.pullFromSlicePack();
    Sampler.syncBpmUi?.();
  },

  cloneMeta(meta) {
    if (!meta || typeof meta !== "object") {
      return null;
    }
    try {
      return JSON.parse(JSON.stringify(meta));
    } catch {
      return { ...meta };
    }
  },

  persist(item) {
    if (!window.daw?.sampleRecordings || !item.buffer) {
      return;
    }
    if (item.recordedAt == null || !Number.isFinite(Number(item.recordedAt))) {
      item.recordedAt = Date.now();
    }
    const meta = this.cloneMeta(item.meta);
    const recordedAt = Number(item.recordedAt);
    const payload = {
      id: item.id,
      name: item.name,
      duration: item.duration,
      folderId: item.folderId,
      meta,
      recordedAt,
      map: item.map || {},
      wav: new Uint8Array(encodeWav(item.buffer)),
    };
    // Await wav save, then write meta again — survives older main handlers
    // that ignored unknown fields on the first write.
    Promise.resolve(window.daw.sampleRecordings.save(payload))
      .then(() =>
        window.daw.sampleRecordings.saveMeta({
          id: item.id,
          map: item.map || {},
          folderId: item.folderId,
          meta,
          recordedAt,
        })
      )
      .catch(() => {});
  },

  persistFolders() {
    window.daw?.sampleRecordings?.saveFolders({
      folders: this.folders,
      nextFolderId: this.nextFolderId,
    });
  },

  persistItemMeta(item) {
    if (item.recordedAt == null || !Number.isFinite(Number(item.recordedAt))) {
      item.recordedAt = Date.now();
    }
    window.daw?.sampleRecordings?.saveMeta({
      id: item.id,
      name: item.name,
      map: item.map,
      folderId: item.folderId,
      meta: this.cloneMeta(item.meta),
      recordedAt: Number(item.recordedAt),
    });
  },

  /** Re-apply song meta after a Samplette record (and persist it). */
  attachSampleRecordingMeta(id, meta, recordedAt = Date.now()) {
    const item = this.items.find((entry) => String(entry.id) === String(id));
    if (!item) {
      return null;
    }
    const next = normalizeSampleRecordingMeta(meta);
    if (next) {
      item.meta = next;
    }
    const ms = Number(recordedAt);
    item.recordedAt = Number.isFinite(ms) && ms > 0 ? ms : Date.now();
    this.persistItemMeta(item);
    this.syncMetaPanel();
    return item;
  },

  forget(id) {
    window.daw?.sampleRecordings?.remove(id);
  },

  async restore() {
    if (!window.daw?.sampleRecordings) {
      return;
    }
    const data = await window.daw.sampleRecordings.loadAll();
    this.nextId = Math.max(1, Number(data.nextId) || 1);
    this.nextFolderId = Math.max(1, Number(data.nextFolderId) || 1);
    this.folders = Array.isArray(data.folders)
      ? data.folders.map((folder) => ({
          id: String(folder.id),
          name: String(folder.name || "Folder"),
          parentId: folder.parentId != null ? String(folder.parentId) : null,
        }))
      : [];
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
          folderId: entry.folderId != null ? String(entry.folderId) : null,
          meta: normalizeSampleRecordingMeta(entry.meta),
          recordedAt:
            entry.recordedAt != null &&
            Number.isFinite(Number(entry.recordedAt))
              ? Number(entry.recordedAt)
              : null,
          map: entry.map || {},
        });
      } catch {
        // Skip a sample recording that no longer decodes.
      }
    }
    // Drop legacy freeform slice tags; keep only { category, descriptors }.
    this.items.forEach((item) => {
      if (!item.map || typeof item.map !== "object") {
        return;
      }
      item.map.sliceTags = readTagMap(item.map.sliceTags);
    });
    this.sanitizeTree();
    this.render();
    this.items.forEach((item) => {
      if (item.map) {
        SlicePack.importSampleRecording(item.id, item.map, item.buffer);
      }
    });
    if (this.items[0]) {
      this.loadIntoSampler(this.items[0].id);
    }
  },

  sanitizeTree() {
    const ids = new Set(this.folders.map((folder) => folder.id));
    this.folders.forEach((folder) => {
      if (folder.parentId && !ids.has(folder.parentId)) {
        folder.parentId = null;
      }
      if (folder.parentId === folder.id) {
        folder.parentId = null;
      }
    });
    this.items.forEach((item) => {
      if (item.folderId && !ids.has(item.folderId)) {
        item.folderId = null;
      }
    });
    this.path = this.path.filter((id) => ids.has(id));
  },
};
