import { encodeWav, resampleBuffer } from "../../shared/audio.js";
import { SlicePack } from "../slice-pack/index.js";
import { Rack } from "../rack.js";
import { Sampler } from "../editor/core.js";
import { samplerTime } from "../editor/dom.js";
import { splitTake } from "../stems.js";
import { formatSeconds } from "../../shared/util.js";

const audioColumns = document.getElementById("audioColumns");
const audioEmpty = document.getElementById("audioEmpty");
const audioMeta = document.getElementById("audioMeta");
const audioSearch = document.getElementById("audioSearch");
const confirmModal = document.getElementById("confirmModal");
const confirmMessage = document.getElementById("confirmMessage");
const folderModal = document.getElementById("folderModal");
const folderNameInput = document.getElementById("folderNameInput");

const ROOT = null;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatMetaValue(value) {
  if (value == null || value === "") {
    return "";
  }
  if (Array.isArray(value)) {
    return value.filter(Boolean).join(", ");
  }
  return String(value);
}

function formatRecordedAt(value) {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms <= 0) {
    return "";
  }
  try {
    return new Date(ms).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

/** Keep only useful, serializable song/take fields. */
export function normalizeTakeMeta(input) {
  if (!input || typeof input !== "object") {
    return null;
  }
  const text = (value) => {
    if (value == null || value === "") {
      return undefined;
    }
    if (Array.isArray(value)) {
      const joined = value.filter(Boolean).map(String).join(", ");
      return joined || undefined;
    }
    return String(value);
  };
  const meta = {
    title: text(input.title),
    artist: text(input.artist),
    release: text(input.release),
    year: text(input.year),
    key: text(input.key),
    bpm: (() => {
      const raw =
        input.bpm != null && input.bpm !== ""
          ? input.bpm
          : input.tempo != null && input.tempo !== ""
            ? input.tempo
            : null;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    })(),
    genres: text(input.genres),
    styles: text(input.styles),
    country: text(input.country),
    label: text(input.label ?? input.labels),
    channel: text(input.channel),
    cover: text(input.cover ?? input.coverImage ?? input.thumb),
    source: text(input.source),
    youtubeId: text(input.youtubeId),
    discogsUri: text(input.discogsUri),
    sampletteId: text(
      input.sampletteId ??
        (input.source === "samplette" || input.youtubeId ? input.id : null)
    ),
    duration:
      input.duration != null && Number.isFinite(Number(input.duration))
        ? Number(input.duration)
        : undefined,
    url: text(input.url),
  };
  const cleaned = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value !== undefined && value !== null && value !== "") {
      cleaned[key] = value;
    }
  }
  return Object.keys(cleaned).length ? cleaned : null;
}

const FOLDER_ICON =
  '<svg class="audio-row-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4l1.2 1.5H14.5v8H1.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const AUDIO_ICON =
  '<svg class="audio-row-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8.5h1.5l1.5-3 2 6 2-8 1.5 5H14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BIN_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l.5 1.5H14v1.5H2V3.5h3.5L6 2zm1 4.5V12h1.5V6.5H7zm2.5 0V12H11V6.5h-1.5zM4.5 6.5H6V12H4.5V6.5zM3 13.5h10V5H3v8.5z"/></svg>';

function rowIcon(html) {
  const wrap = document.createElement("span");
  wrap.className = "audio-row-icon-wrap";
  wrap.innerHTML = html;
  return wrap;
}

function binButton({ className, label, onClick }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.innerHTML = BIN_ICON;
  button.addEventListener("click", onClick);
  return button;
}

export const SampleRecordings = {
  items: [],
  folders: [],
  selectedId: null,
  /** @type {string[]} multi-selected takes */
  selectedIds: [],
  /** @type {string[]} multi-selected folders */
  selectedFolderIds: [],
  /** @type {{ kind: "take" | "folder", id: string } | null} */
  selectionAnchor: null,
  nextId: 1,
  nextFolderId: 1,
  pendingRemoveId: null,
  pendingRemoveIds: null,
  pendingRemoveFolderId: null,
  query: "",
  /** @type {string[]} folder ids drilled into (Miller path) */
  path: [],
  dragTakeId: null,
  dragFolderId: null,
  /** @type {string[]} */
  dragTakeIds: [],
  /** @type {string[]} */
  dragFolderIds: [],
  /** Per-column widths keyed by folder id ("" = sample-recordings root, "search" = results). */
  columnWidths: {},
  /** Parent for next folder created via modal; undefined → current path */
  createTargetParent: undefined,
  bpmBusy: false,

  dayFolderName(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  },

  /** Root folder for today's recordings; creates it if missing. */
  ensureDayFolder(date = new Date()) {
    const name = this.dayFolderName(date);
    const existing = this.childFolders(ROOT).find(
      (folder) => folder.name === name
    );
    if (existing) {
      return existing;
    }
    return this.addFolder({ name, parentId: ROOT });
  },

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
      // Open today's folder so the new take is visible at root.
      if (dayFolder && !this.path.length) {
        this.path = [dayFolder.id];
      }
    }
    const item = {
      id: String(this.nextId),
      buffer,
      name: `Take ${this.nextId} - ${name}`,
      peaks,
      duration,
      folderId: parent != null ? String(parent) : null,
      meta: normalizeTakeMeta(meta),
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
        pitchKeys: {},
      },
    };
    this.nextId += 1;
    this.items.unshift(item);
    this.setTakeSelection([item.id], item.id);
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
    const working = this.takeWorkingBpm(item);
    if (Number.isFinite(working) && working > 0) {
      Sampler.takeBpm = working;
    } else {
      Sampler.takeBpm = null;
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
  attachTakeMeta(id, meta, recordedAt = Date.now()) {
    const item = this.items.find((entry) => String(entry.id) === String(id));
    if (!item) {
      return null;
    }
    const next = normalizeTakeMeta(meta);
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
          meta: normalizeTakeMeta(entry.meta),
          recordedAt:
            entry.recordedAt != null &&
            Number.isFinite(Number(entry.recordedAt))
              ? Number(entry.recordedAt)
              : null,
          map: entry.map || {},
        });
      } catch {
        // Skip a take that no longer decodes.
      }
    }
    this.sanitizeTree();
    this.render();
    this.items.forEach((item) => {
      if (item.map) {
        SlicePack.importTake(item.id, item.map, item.buffer);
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

  setTakeSelection(takeIds, focusId = null) {
    const ids = [...new Set(takeIds.map(String))];
    this.selectedIds = ids;
    this.selectedFolderIds = [];
    this.selectedId = focusId != null ? String(focusId) : ids[0] || null;
    this.selectionAnchor = this.selectedId
      ? { kind: "take", id: this.selectedId }
      : null;
  },

  highlight(id) {
    if (!this.items.some((entry) => entry.id === String(id))) {
      return;
    }
    this.setTakeSelection([id], id);
    this.paintSelection();
  },

  pathEquals(next) {
    return (
      next.length === this.path.length &&
      next.every((id, index) => id === this.path[index])
    );
  },

  paintSelection() {
    if (!audioColumns) {
      return;
    }
    const takes = new Set(this.selectedIds.map(String));
    if (this.selectedId != null) {
      takes.add(String(this.selectedId));
    }
    const folders = new Set(this.selectedFolderIds.map(String));
    audioColumns.querySelectorAll(".audio-item").forEach((row) => {
      row.classList.toggle(
        "is-selected",
        takes.has(String(row.dataset.takeId))
      );
    });
    audioColumns.querySelectorAll(".audio-folder-row").forEach((row) => {
      row.classList.toggle(
        "is-selected",
        folders.has(String(row.dataset.folderId))
      );
    });
    this.syncMetaPanel();
  },

  metaRowHtml(label, value, { href = null } = {}) {
    const text = formatMetaValue(value);
    if (!text && text !== "0") {
      return "";
    }
    const content = href
      ? `<a class="audio-meta-link" href="${escapeHtml(href)}" target="_blank" rel="noreferrer noopener">${escapeHtml(text)}</a>`
      : escapeHtml(text);
    return `<div class="audio-meta-row" title="${escapeHtml(text)}">
      <span class="audio-meta-label">${escapeHtml(label)}</span>
      <span class="audio-meta-value">${content}</span>
    </div>`;
  },

  /** Source tempo from take meta (unchanged by sampler retargets). */
  takeOriginalBpm(item) {
    if (!item) {
      return null;
    }
    const meta = Number(item.meta?.bpm ?? item.meta?.tempo);
    return Number.isFinite(meta) && meta > 0 ? meta : null;
  },

  /** Working tempo for the loaded buffer (map), falling back to source meta. */
  takeWorkingBpm(item) {
    if (!item) {
      return null;
    }
    const mapped = Number(item.map?.bpm);
    if (Number.isFinite(mapped) && mapped > 0) {
      return mapped;
    }
    return this.takeOriginalBpm(item);
  },

  async resetTakeBpm(takeId) {
    const item = this.items.find(
      (entry) => String(entry.id) === String(takeId)
    );
    const original = this.takeOriginalBpm(item);
    if (!original) {
      return false;
    }
    return this.setTakeBpm(takeId, original);
  },

  scaleSampleIndex(sample, ratio, maxSample) {
    const next = Math.round(Number(sample) * ratio);
    if (!Number.isFinite(next)) {
      return 0;
    }
    return Math.max(0, Math.min(maxSample, next));
  },

  scaleSampleList(list, ratio, maxSample) {
    if (!Array.isArray(list)) {
      return [];
    }
    return [
      ...new Set(
        list
          .map((sample) => this.scaleSampleIndex(sample, ratio, maxSample))
          .filter((sample) => Number.isFinite(sample))
      ),
    ].sort((left, right) => left - right);
  },

  scaleSampleKeyedMap(map, ratio, maxSample) {
    const next = {};
    Object.entries(map || {}).forEach(([key, value]) => {
      const scaled = this.scaleSampleIndex(key, ratio, maxSample);
      next[String(scaled)] = value;
    });
    return next;
  },

  scaleTakeMap(map, ratio, maxSample) {
    const source = map && typeof map === "object" ? map : {};
    const pitchKeys = {};
    Object.entries(source.pitchKeys || {}).forEach(([letter, binding]) => {
      if (!binding) {
        return;
      }
      pitchKeys[letter] = {
        ...binding,
        start: this.scaleSampleIndex(binding.start, ratio, maxSample),
      };
    });
    const pitchMidi = {};
    Object.entries(source.pitchMidi || {}).forEach(([note, binding]) => {
      if (!binding) {
        return;
      }
      pitchMidi[note] = {
        ...binding,
        start: this.scaleSampleIndex(binding.start, ratio, maxSample),
      };
    });
    const chunkBatches = {};
    Object.entries(source.chunkBatches || {}).forEach(([letter, starts]) => {
      chunkBatches[letter] = this.scaleSampleList(starts, ratio, maxSample);
    });
    const midiBatches = {};
    Object.entries(source.midiBatches || {}).forEach(([note, starts]) => {
      midiBatches[note] = this.scaleSampleList(starts, ratio, maxSample);
    });
    return {
      ...source,
      manualTransients: this.scaleSampleList(
        source.manualTransients,
        ratio,
        maxSample
      ),
      suppressedTransients: this.scaleSampleList(
        source.suppressedTransients,
        ratio,
        maxSample
      ),
      chunkKeys: this.scaleSampleKeyedMap(source.chunkKeys, ratio, maxSample),
      chunkMidi: this.scaleSampleKeyedMap(source.chunkMidi, ratio, maxSample),
      sliceReverb: this.scaleSampleKeyedMap(
        source.sliceReverb,
        ratio,
        maxSample
      ),
      sliceFilter: this.scaleSampleKeyedMap(
        source.sliceFilter,
        ratio,
        maxSample
      ),
      pitchKeys,
      pitchMidi,
      chunkBatches,
      midiBatches,
    };
  },

  /**
   * Retarget the loaded sample to a new BPM from the Sampler tab.
   * Source meta tempo is left unchanged; working BPM is stored on the map.
   */
  async setTakeBpm(takeId, nextBpm) {
    if (this.bpmBusy) {
      return false;
    }
    const item = this.items.find(
      (entry) => String(entry.id) === String(takeId)
    );
    if (!item?.buffer) {
      return false;
    }
    const oldBpm = this.takeWorkingBpm(item);
    const newBpm = Number(nextBpm);
    if (!Number.isFinite(oldBpm) || oldBpm <= 0) {
      return false;
    }
    if (!Number.isFinite(newBpm) || newBpm < 20 || newBpm > 400) {
      Sampler.syncBpmUi?.();
      return false;
    }
    if (Math.abs(oldBpm - newBpm) < 0.05) {
      Sampler.syncBpmUi?.();
      return false;
    }

    const selected = String(this.selectedId) === String(item.id);
    if (selected) {
      this.stash();
    }
    const map = item.map || {};
    const playRate = newBpm / oldBpm;
    const sampleRatio = oldBpm / newBpm;

    this.bpmBusy = true;
    Sampler.syncBpmUi?.();

    try {
      const newBuffer = await resampleBuffer(item.buffer, playRate);
      const maxSample = Math.max(0, newBuffer.length - 1);
      const scaledMap = this.scaleTakeMap(map, sampleRatio, maxSample);
      const rounded =
        Math.abs(newBpm - Math.round(newBpm)) < 0.05
          ? Math.round(newBpm)
          : Math.round(newBpm * 10) / 10;
      scaledMap.bpm = rounded;

      item.buffer = newBuffer;
      item.duration = newBuffer.duration;
      item.peaks = null;
      item.map = scaledMap;
      // Keep item.meta.bpm as the original source tempo.

      if (selected) {
        Sampler.stopPlayback();
        Sampler.buffer = newBuffer;
        Sampler.takeBpm = rounded;
        Sampler.cachedPeaks = null;
        Sampler.previewPeaks = null;
        Sampler.preferSample = true;
        samplerTime.textContent = formatSeconds(item.duration);
        Sampler.showRecorded();
      }
      SlicePack.importTake(item.id, scaledMap, newBuffer);
      this.persist(item);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    } finally {
      this.bpmBusy = false;
      Sampler.syncBpmUi?.();
      this.syncMetaPanel();
    }
  },

  syncMetaPanel() {
    if (!audioMeta) {
      return;
    }
    const item = this.items.find(
      (entry) => String(entry.id) === String(this.selectedId)
    );
    if (!item) {
      audioMeta.innerHTML = `<p class="audio-meta-empty">Select a take</p>`;
      return;
    }
    const meta = item.meta || {};
    const recorded =
      formatRecordedAt(item.recordedAt) ||
      (item.recordedAt ? String(item.recordedAt) : "");
    const bpm = meta.bpm != null && meta.bpm !== "" ? `${meta.bpm} BPM` : null;
    const cover = meta.cover
      ? `<img class="audio-meta-cover" src="${escapeHtml(meta.cover)}" alt="" />`
      : "";
    const title = meta.title || item.name;
    const openLink = meta.youtubeId
      ? `<button type="button" class="audio-meta-open" data-open-samplette="${escapeHtml(String(item.id))}">View source</button>`
      : "";
    const rows = [
      this.metaRowHtml("Artist", meta.artist),
      this.metaRowHtml("Release", meta.release),
      this.metaRowHtml("Year", meta.year),
      this.metaRowHtml("Key", meta.key),
      this.metaRowHtml("Tempo", bpm),
      this.metaRowHtml("Genre", meta.genres),
      this.metaRowHtml("Style", meta.styles),
      this.metaRowHtml("Region", meta.country),
      this.metaRowHtml("Label", meta.label),
      this.metaRowHtml("Channel", meta.channel),
      this.metaRowHtml("Source", meta.source),
      this.metaRowHtml("Length", formatSeconds(item.duration || 0)),
      this.metaRowHtml("Recorded", recorded || "—"),
    ]
      .filter(Boolean)
      .join("");
    audioMeta.innerHTML = `${cover}
      <div class="audio-meta-title" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
      <div class="audio-meta-take" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
      ${openLink}
      <div class="audio-meta-body">${rows}</div>`;
  },

  async openTakeInSamplette(takeId) {
    const item = this.items.find(
      (entry) => String(entry.id) === String(takeId)
    );
    if (!item?.meta?.youtubeId) {
      return;
    }
    Rack.setTab("sources");
    Rack.setSource("samplette");
    const { Samplette } = await import("../samplette/index.js");
    await Samplette.openFromTakeMeta(item.meta);
  },

  captureScroll() {
    if (!audioColumns) {
      return null;
    }
    const lists = [...audioColumns.querySelectorAll(".audio-column")].map(
      (column) => {
        const list = column.querySelector(".audio-column-list");
        return {
          key: column.dataset.folderId ?? "",
          scrollTop: list?.scrollTop || 0,
        };
      }
    );
    return {
      lists,
      columnsScrollLeft: audioColumns.scrollLeft || 0,
    };
  },

  restoreScroll(state) {
    if (!state || !audioColumns) {
      return;
    }
    audioColumns.querySelectorAll(".audio-column").forEach((column) => {
      const key = column.dataset.folderId ?? "";
      const saved = state.lists.find((entry) => entry.key === key);
      const list = column.querySelector(".audio-column-list");
      if (list && saved) {
        list.scrollTop = saved.scrollTop;
      }
    });
    audioColumns.scrollLeft = state.columnsScrollLeft;
  },

  itemsForColumn(columnIndex) {
    if (this.query) {
      return this.filteredItems();
    }
    if (columnIndex <= 0) {
      return this.itemsInFolder(ROOT);
    }
    const folderId = this.path[columnIndex - 1];
    return folderId ? this.itemsInFolder(folderId) : [];
  },

  foldersForColumn(columnIndex) {
    if (this.query) {
      return [];
    }
    if (columnIndex <= 0) {
      return this.childFolders(ROOT);
    }
    const folderId = this.path[columnIndex - 1];
    return folderId ? this.childFolders(folderId) : [];
  },

  /** Visual order in a column: folders first, then takes. */
  entriesForColumn(columnIndex) {
    return [
      ...this.foldersForColumn(columnIndex).map((folder) => ({
        kind: "folder",
        id: String(folder.id),
      })),
      ...this.itemsForColumn(columnIndex).map((item) => ({
        kind: "take",
        id: String(item.id),
      })),
    ];
  },

  entryKey(entry) {
    return `${entry.kind}:${entry.id}`;
  },

  isTakeSelected(id) {
    const takeId = String(id);
    return (
      this.selectedIds.map(String).includes(takeId) ||
      String(this.selectedId) === takeId
    );
  },

  isFolderSelected(id) {
    return this.selectedFolderIds.map(String).includes(String(id));
  },

  selectEntry(
    kind,
    id,
    columnIndex,
    {
      shiftKey = false,
      altKey = false,
      metaKey = false,
      ctrlKey = false,
      openFolder = false,
    } = {}
  ) {
    const entry = { kind, id: String(id) };
    const nextPath = this.path.slice(0, columnIndex);
    const pathChanged = !this.pathEquals(nextPath);
    this.path = nextPath;
    const entries = this.entriesForColumn(columnIndex);
    const keys = entries.map((row) => this.entryKey(row));
    const key = this.entryKey(entry);
    const inColumn = (row) => row && keys.includes(this.entryKey(row));
    const finish = () => {
      if (
        openFolder &&
        kind === "folder" &&
        !shiftKey &&
        !altKey &&
        !metaKey &&
        !ctrlKey
      ) {
        this.openFolder(entry.id, columnIndex);
        return;
      }
      if (pathChanged) {
        this.render();
      } else {
        this.paintSelection();
      }
    };
    const applyEntries = (rows, focus) => {
      this.selectedIds = rows
        .filter((row) => row.kind === "take")
        .map((row) => row.id);
      this.selectedFolderIds = rows
        .filter((row) => row.kind === "folder")
        .map((row) => row.id);
      this.selectedId =
        focus.kind === "take"
          ? focus.id
          : this.selectedIds[0] || this.selectedId;
      this.selectionAnchor = focus;
    };

    if (shiftKey) {
      const anchor =
        this.selectionAnchor && inColumn(this.selectionAnchor)
          ? this.selectionAnchor
          : entry;
      const from = keys.indexOf(this.entryKey(anchor));
      const to = keys.indexOf(key);
      if (from >= 0 && to >= 0) {
        const start = Math.min(from, to);
        const end = Math.max(from, to);
        applyEntries(entries.slice(start, end + 1), entry);
        if (!this.selectionAnchor || !inColumn(this.selectionAnchor)) {
          this.selectionAnchor = entry;
        }
      } else {
        applyEntries([entry], entry);
      }
      finish();
      return;
    }

    if (altKey || metaKey || ctrlKey) {
      const selected = [
        ...this.selectedFolderIds.map((folderId) => ({
          kind: "folder",
          id: String(folderId),
        })),
        ...this.selectedIds.map((takeId) => ({
          kind: "take",
          id: String(takeId),
        })),
      ].filter(inColumn);
      const index = selected.findIndex((row) => this.entryKey(row) === key);
      let next;
      if (index >= 0) {
        next = selected.filter((row) => this.entryKey(row) !== key);
        if (next.length === 0) {
          next = [entry];
        }
      } else {
        next = selected.concat(entry);
      }
      applyEntries(next, entry);
      if (!this.selectionAnchor || !inColumn(this.selectionAnchor)) {
        this.selectionAnchor = entry;
      }
      finish();
      return;
    }

    applyEntries([entry], entry);
    finish();
  },

  selectItem(item, columnIndex, modifiers = {}) {
    this.selectEntry("take", item.id, columnIndex, modifiers);
  },

  selectFolder(folder, columnIndex, modifiers = {}) {
    this.selectEntry("folder", folder.id, columnIndex, {
      ...modifiers,
      openFolder: true,
    });
  },

  loadIntoSampler(id) {
    const item = this.items.find((entry) => entry.id === String(id));
    if (!item) {
      return;
    }
    if (this.selectedId === item.id && Sampler.buffer === item.buffer) {
      this.paintSelection();
      return;
    }
    this.stash();
    this.setTakeSelection([item.id], item.id);
    Sampler.stopPlayback();
    Sampler.buffer = item.buffer;
    Sampler.sampleName = item.name;
    Sampler.previewPeaks = item.buffer ? null : item.peaks;
    Sampler.cachedPeaks = null;
    Sampler.preferSample = true;
    samplerTime.textContent = formatSeconds(item.duration);
    Sampler.showRecorded();
    this.paintSelection();
  },

  openInSampler(id) {
    this.loadIntoSampler(id);
    Rack.setTab("sampler");
  },

  select(id) {
    this.loadIntoSampler(id);
  },

  setQuery(value) {
    this.query = String(value || "")
      .trim()
      .toLowerCase();
    if (this.query) {
      this.path = [];
    }
    this.render();
  },

  filteredItems() {
    if (!this.query) {
      return this.items;
    }
    return this.items.filter((item) =>
      item.name.toLowerCase().includes(this.query)
    );
  },

  folderById(id) {
    return this.folders.find((folder) => folder.id === String(id)) || null;
  },

  childFolders(parentId) {
    const parent =
      parentId == null || parentId === "" ? null : String(parentId);
    return this.folders
      .filter((folder) => (folder.parentId || null) === parent)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  itemsInFolder(folderId, list = this.items) {
    const parent =
      folderId == null || folderId === "" ? null : String(folderId);
    return list.filter((item) => (item.folderId || null) === parent);
  },

  currentParentId() {
    return this.path.length ? this.path[this.path.length - 1] : ROOT;
  },

  openFolder(folderId, columnIndex) {
    const id = String(folderId);
    if (!this.folderById(id)) {
      return;
    }
    this.path = this.path.slice(0, columnIndex).concat(id);
    this.render();
    requestAnimationFrame(() => {
      audioColumns?.lastElementChild?.scrollIntoView({
        behavior: "smooth",
        inline: "end",
        block: "nearest",
      });
    });
  },

  openFolderModal(parentId) {
    this.createTargetParent =
      parentId !== undefined ? parentId : this.currentParentId();
    folderNameInput.value = "";
    folderModal.showModal();
    requestAnimationFrame(() => folderNameInput.focus());
  },

  createFolder() {
    const name = folderNameInput.value.trim().slice(0, 40);
    const parentId =
      this.createTargetParent !== undefined
        ? this.createTargetParent
        : this.currentParentId();
    this.createTargetParent = undefined;
    if (folderModal.open) {
      folderModal.close();
    }
    if (!name) {
      return;
    }
    this.addFolder({ name, parentId });
  },

  addFolder({ name, parentId = ROOT }) {
    const label = String(name || "")
      .trim()
      .slice(0, 60);
    if (!label) {
      return null;
    }
    const folder = {
      id: String(this.nextFolderId),
      name: label,
      parentId: parentId != null ? String(parentId) : null,
    };
    this.nextFolderId += 1;
    this.folders.push(folder);
    this.persistFolders();
    this.render();
    return folder;
  },

  /** Reveal a folder in the Miller columns (root → … → folder). */
  revealFolder(folderId) {
    const id = String(folderId);
    if (!this.folderById(id)) {
      return;
    }
    const chain = [];
    let current = this.folderById(id);
    while (current) {
      chain.unshift(current.id);
      current = current.parentId ? this.folderById(current.parentId) : null;
    }
    this.path = chain;
    this.render();
    requestAnimationFrame(() => {
      audioColumns?.lastElementChild?.scrollIntoView({
        behavior: "smooth",
        inline: "end",
        block: "nearest",
      });
    });
  },

  renameFolder(folderId, name) {
    const folder = this.folderById(folderId);
    if (!folder) {
      return;
    }
    const next = String(name || "")
      .trim()
      .slice(0, 40);
    if (!next || next === folder.name) {
      this.render();
      return;
    }
    folder.name = next;
    this.persistFolders();
    this.render();
  },

  startFolderRename(folder, nameEl) {
    if (nameEl.dataset.editing === "1") {
      return;
    }
    nameEl.dataset.editing = "1";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "audio-folder-rename";
    input.value = folder.name;
    input.maxLength = 40;
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (commit) => {
      if (done) {
        return;
      }
      done = true;
      if (commit) {
        this.renameFolder(folder.id, input.value);
      } else {
        this.render();
      }
    };
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      } else if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("dblclick", (event) => event.stopPropagation());
  },

  descendantFolderIds(folderId) {
    const root = String(folderId);
    const ids = new Set([root]);
    let grew = true;
    while (grew) {
      grew = false;
      this.folders.forEach((folder) => {
        if (
          folder.parentId &&
          ids.has(folder.parentId) &&
          !ids.has(folder.id)
        ) {
          ids.add(folder.id);
          grew = true;
        }
      });
    }
    return ids;
  },

  itemsInFolderTree(folderId) {
    const doomed = this.descendantFolderIds(folderId);
    return this.items.filter(
      (item) => item.folderId && doomed.has(String(item.folderId))
    );
  },

  async askRemoveFolder(folderId) {
    const folder = this.folderById(folderId);
    if (!folder) {
      return;
    }
    const takes = this.itemsInFolderTree(folder.id);
    for (const take of takes) {
      const packs = await SlicePack.slicePacksUsingTake(take.id);
      if (packs.length > 0) {
        const list =
          packs.length === 1
            ? packs[0]
            : packs.length === 2
              ? `${packs[0]} and ${packs[1]}`
              : `${packs.slice(0, -1).join(", ")}, and ${packs[packs.length - 1]}`;
        document.getElementById("clipLockedMessage").textContent =
          `Can't delete ${folder.name}. ${take.name} is used by ${list}. Delete the slice pack first.`;
        document.getElementById("clipLockedModal").showModal();
        return;
      }
    }
    this.pendingRemoveId = null;
    this.pendingRemoveIds = null;
    this.pendingRemoveFolderId = folder.id;
    const count = takes.length;
    confirmMessage.textContent =
      count === 0
        ? `Delete folder "${folder.name}"?`
        : count === 1
          ? `Delete folder "${folder.name}" and the take inside?`
          : `Delete folder "${folder.name}" and all ${count} recordings inside?`;
    confirmModal.showModal();
  },

  deleteFolder(folderId) {
    const id = String(folderId);
    const folder = this.folderById(id);
    if (!folder) {
      return;
    }
    const doomed = this.descendantFolderIds(id);
    const takeIds = this.itemsInFolderTree(id).map((item) => item.id);
    let clearedSelection = false;

    takeIds.forEach((takeId) => {
      const index = this.items.findIndex((entry) => entry.id === takeId);
      if (index === -1) {
        return;
      }
      const [removed] = this.items.splice(index, 1);
      SlicePack.dropTake(takeId);
      if (Sampler.playBinding?.takeId === String(takeId)) {
        Sampler.stopPlayback();
      }
      this.forget(takeId);
      this.selectedIds = this.selectedIds.filter((entry) => entry !== takeId);
      if (
        this.selectionAnchor?.kind === "take" &&
        this.selectionAnchor.id === takeId
      ) {
        this.selectionAnchor = null;
      }
      if (this.selectedId === takeId || Sampler.buffer === removed.buffer) {
        clearedSelection = true;
        this.selectedId = null;
      }
    });

    this.folders = this.folders.filter((entry) => !doomed.has(entry.id));
    this.path = this.path.filter((entry) => !doomed.has(entry));
    this.selectedFolderIds = this.selectedFolderIds.filter(
      (entry) => !doomed.has(String(entry))
    );
    if (
      this.selectionAnchor?.kind === "folder" &&
      doomed.has(this.selectionAnchor.id)
    ) {
      this.selectionAnchor = null;
    }
    this.persistFolders();

    if (clearedSelection) {
      const next = this.items[0];
      if (next) {
        this.select(next.id);
      } else {
        Sampler.clear("Drop an audio file");
      }
    }
    this.render();
  },

  moveToFolder(takeId, folderId, { silent = false } = {}) {
    const item = this.items.find((entry) => entry.id === String(takeId));
    if (!item) {
      return false;
    }
    const next = folderId == null || folderId === "" ? null : String(folderId);
    if (item.folderId === next) {
      return false;
    }
    item.folderId = next;
    this.persistItemMeta(item);
    if (!silent) {
      this.render();
    }
    return true;
  },

  canDropFolder(folderId, parentId) {
    const id = String(folderId);
    if (!this.folderById(id)) {
      return false;
    }
    const next = parentId == null || parentId === "" ? null : String(parentId);
    if (next === id) {
      return false;
    }
    if (next && this.descendantFolderIds(id).has(next)) {
      return false;
    }
    return true;
  },

  canAcceptDrop(targetFolderId) {
    if (!this.dragTakeIds.length && !this.dragFolderIds.length) {
      return false;
    }
    const target =
      targetFolderId == null || targetFolderId === ""
        ? null
        : String(targetFolderId);
    if (target && this.dragFolderIds.includes(target)) {
      return false;
    }
    for (const id of this.dragFolderIds) {
      if (target && this.descendantFolderIds(id).has(target)) {
        return false;
      }
      if (!this.canDropFolder(id, target)) {
        return false;
      }
    }
    return true;
  },

  sanitizePath() {
    const valid = [];
    for (let i = 0; i < this.path.length; i += 1) {
      const folder = this.folderById(this.path[i]);
      if (!folder) {
        break;
      }
      const expectedParent = i === 0 ? null : this.path[i - 1];
      if ((folder.parentId || null) !== (expectedParent || null)) {
        break;
      }
      valid.push(folder.id);
    }
    this.path = valid;
  },

  moveFolder(folderId, parentId, { silent = false } = {}) {
    const folder = this.folderById(folderId);
    if (!folder || !this.canDropFolder(folderId, parentId)) {
      return false;
    }
    const next = parentId == null || parentId === "" ? null : String(parentId);
    if ((folder.parentId || null) === next) {
      return false;
    }
    folder.parentId = next;
    if (!silent) {
      this.sanitizePath();
      this.persistFolders();
      this.render();
    }
    return true;
  },

  moveSelectionToFolder(targetFolderId) {
    const takeIds = this.dragTakeIds.length
      ? this.dragTakeIds.slice()
      : this.dragTakeId
        ? [this.dragTakeId]
        : [];
    const folderIds = this.dragFolderIds.length
      ? this.dragFolderIds.slice()
      : this.dragFolderId
        ? [this.dragFolderId]
        : [];
    if (!takeIds.length && !folderIds.length) {
      return;
    }
    if (!this.canAcceptDrop(targetFolderId)) {
      return;
    }
    let changed = false;
    // Move deepest folders first so parents can move afterward cleanly.
    const orderedFolders = folderIds
      .map(String)
      .sort(
        (left, right) =>
          this.descendantFolderIds(right).size -
          this.descendantFolderIds(left).size
      );
    orderedFolders.forEach((id) => {
      if (this.moveFolder(id, targetFolderId, { silent: true })) {
        changed = true;
      }
    });
    takeIds.forEach((id) => {
      if (this.moveToFolder(id, targetFolderId, { silent: true })) {
        changed = true;
      }
    });
    if (!changed) {
      return;
    }
    this.sanitizePath();
    this.persistFolders();
    this.render();
  },

  clearDragState() {
    this.dragTakeId = null;
    this.dragFolderId = null;
    this.dragTakeIds = [];
    this.dragFolderIds = [];
    audioColumns
      ?.querySelectorAll(
        ".audio-column.is-drop, .audio-folder-row.is-drop, .is-dragging"
      )
      .forEach((el) => {
        el.classList.remove("is-drop", "is-dragging");
      });
  },

  acceptRecordingsDrag() {
    return this.dragTakeIds.length > 0 || this.dragFolderIds.length > 0;
  },

  beginDragFromTake(takeId) {
    const id = String(takeId);
    if (!this.isTakeSelected(id)) {
      this.setTakeSelection([id], id);
      this.paintSelection();
    }
    this.dragTakeId = id;
    this.dragFolderId = null;
    this.dragTakeIds = this.selectedIds.map(String);
    this.dragFolderIds = this.selectedFolderIds.map(String);
  },

  beginDragFromFolder(folderId) {
    const id = String(folderId);
    if (!this.isFolderSelected(id)) {
      this.selectedFolderIds = [id];
      this.selectedIds = [];
      this.selectionAnchor = { kind: "folder", id };
      this.paintSelection();
    }
    this.dragFolderId = id;
    this.dragTakeId = null;
    this.dragTakeIds = this.selectedIds.map(String);
    this.dragFolderIds = this.selectedFolderIds.map(String);
  },

  markDraggingRows() {
    const takes = new Set(this.dragTakeIds);
    const folders = new Set(this.dragFolderIds);
    audioColumns?.querySelectorAll(".audio-item").forEach((row) => {
      row.classList.toggle(
        "is-dragging",
        takes.has(String(row.dataset.takeId))
      );
    });
    audioColumns?.querySelectorAll(".audio-folder-row").forEach((row) => {
      row.classList.toggle(
        "is-dragging",
        folders.has(String(row.dataset.folderId))
      );
    });
  },

  dropRecordingsDrag(targetFolderId) {
    this.moveSelectionToFolder(targetFolderId);
  },

  async askRemove(id) {
    const ids =
      this.selectedIds.includes(String(id)) && this.selectedIds.length > 1
        ? this.selectedIds.slice()
        : [String(id)];
    await this.askRemoveIds(ids);
  },

  async askRemoveIds(ids) {
    const unique = [...new Set(ids.map(String))].filter((id) =>
      this.items.some((entry) => entry.id === id)
    );
    if (unique.length === 0) {
      return;
    }

    const locked = [];
    for (const id of unique) {
      const packs = await SlicePack.slicePacksUsingTake(id);
      if (packs.length > 0) {
        const item = this.items.find((entry) => entry.id === id);
        locked.push({ name: item?.name || id, packs });
      }
    }
    if (locked.length > 0) {
      const first = locked[0];
      const packs = first.packs;
      const list =
        packs.length === 1
          ? packs[0]
          : packs.length === 2
            ? `${packs[0]} and ${packs[1]}`
            : `${packs.slice(0, -1).join(", ")}, and ${packs[packs.length - 1]}`;
      const extra =
        locked.length > 1
          ? ` (${locked.length - 1} more selected take${locked.length === 2 ? "" : "s"} also locked)`
          : "";
      document.getElementById("clipLockedMessage").textContent =
        `Can't remove ${first.name}. It's used by ${list}. Delete the slice pack first.${extra}`;
      document.getElementById("clipLockedModal").showModal();
      return;
    }

    this.pendingRemoveFolderId = null;
    this.pendingRemoveId = null;
    this.pendingRemoveIds = unique;
    confirmMessage.textContent =
      unique.length === 1
        ? `Remove ${this.items.find((entry) => entry.id === unique[0])?.name || "take"}?`
        : `Remove ${unique.length} recordings?`;
    confirmModal.showModal();
  },

  cancelRemove() {
    this.pendingRemoveId = null;
    this.pendingRemoveIds = null;
    this.pendingRemoveFolderId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
  },

  confirmRemove() {
    const takeId = this.pendingRemoveId;
    const takeIds = this.pendingRemoveIds;
    const folderId = this.pendingRemoveFolderId;
    this.pendingRemoveId = null;
    this.pendingRemoveIds = null;
    this.pendingRemoveFolderId = null;
    if (confirmModal.open) {
      confirmModal.close();
    }
    if (folderId) {
      this.deleteFolder(folderId);
      return;
    }
    if (takeIds?.length) {
      this.removeMany(takeIds);
      return;
    }
    if (takeId) {
      this.remove(takeId);
    }
  },

  removeMany(ids) {
    const unique = [...new Set(ids.map(String))];
    let clearedSampler = false;
    unique.forEach((id) => {
      const index = this.items.findIndex((entry) => entry.id === id);
      if (index === -1) {
        return;
      }
      const [removed] = this.items.splice(index, 1);
      SlicePack.dropTake(id);
      if (Sampler.playBinding?.takeId === String(id)) {
        Sampler.stopPlayback();
      }
      this.forget(id);
      if (this.selectedId === id || Sampler.buffer === removed.buffer) {
        clearedSampler = true;
      }
      this.selectedIds = this.selectedIds.filter((entry) => entry !== id);
    });
    if (clearedSampler) {
      const next = this.items[0];
      if (next) {
        this.select(next.id);
      } else {
        this.selectedId = null;
        this.selectedIds = [];
        this.selectedFolderIds = [];
        this.selectionAnchor = null;
        Sampler.clear("Drop an audio file");
      }
    } else if (this.selectedId && !this.selectedIds.includes(this.selectedId)) {
      this.selectedIds = this.selectedId ? [this.selectedId] : [];
    }
    this.render();
  },

  remove(id) {
    this.removeMany([id]);
  },

  makeFolderRow(folder, columnIndex, opened) {
    const row = document.createElement("li");
    const selected = this.isFolderSelected(folder.id);
    row.className = `audio-folder-row${opened ? " is-open" : ""}${
      selected ? " is-selected" : ""
    }`;
    row.draggable = true;
    row.dataset.folderId = folder.id;
    const name = document.createElement("span");
    name.className = "audio-folder-row-name";
    name.textContent = folder.name;
    name.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.startFolderRename(folder, name);
    });
    const chevron = document.createElement("span");
    chevron.className = "audio-folder-row-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "›";
    const remove = binButton({
      className: "audio-folder-row-remove",
      label: `Delete folder ${folder.name}`,
      onClick: (event) => {
        event.stopPropagation();
        this.askRemoveFolder(folder.id);
      },
    });
    row.append(rowIcon(FOLDER_ICON), name, remove, chevron);

    let ignoreClick = false;
    row.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || event.target.closest("button, input")) {
        return;
      }
      const modified =
        event.shiftKey || event.altKey || event.metaKey || event.ctrlKey;
      if (modified) {
        event.preventDefault();
        ignoreClick = true;
        this.selectFolder(folder, columnIndex, {
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
        });
      }
    });
    row.addEventListener("click", (event) => {
      if (event.target.closest("button, input")) {
        return;
      }
      if (
        ignoreClick ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      ) {
        ignoreClick = false;
        event.preventDefault();
        return;
      }
      this.selectFolder(folder, columnIndex);
    });
    row.addEventListener("dragstart", (event) => {
      if (
        event.target.closest("button, input") ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        ignoreClick
      ) {
        event.preventDefault();
        return;
      }
      this.beginDragFromFolder(folder.id);
      this.markDraggingRows();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", `folder:${folder.id}`);
    });
    row.addEventListener("dragend", () => {
      ignoreClick = false;
      this.clearDragState();
    });
    row.addEventListener("dragover", (event) => {
      if (!this.acceptRecordingsDrag() || !this.canAcceptDrop(folder.id)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      row.classList.add("is-drop");
    });
    row.addEventListener("dragleave", (event) => {
      if (!row.contains(event.relatedTarget)) {
        row.classList.remove("is-drop");
      }
    });
    row.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      row.classList.remove("is-drop");
      if (!this.canAcceptDrop(folder.id)) {
        return;
      }
      this.dropRecordingsDrag(folder.id);
      this.clearDragState();
    });
    return row;
  },

  makeItemRow(item, columnIndex = 0) {
    const row = document.createElement("li");
    row.className = "audio-item";
    row.draggable = true;
    row.dataset.takeId = item.id;
    if (this.isTakeSelected(item.id)) {
      row.classList.add("is-selected");
    }
    const title = document.createElement("span");
    title.className = "audio-item-name";
    title.textContent = item.name;
    const split = document.createElement("button");
    split.type = "button";
    split.className = "audio-item-split";
    split.setAttribute("aria-label", `Split stems for ${item.name}`);
    split.title = "Split stems";
    split.textContent = "Split";
    split.addEventListener("click", (event) => {
      event.stopPropagation();
      this.highlight(item.id);
      splitTake(item);
    });
    const bin = binButton({
      className: "audio-item-remove",
      label: `Remove ${item.name}`,
      onClick: (event) => {
        event.stopPropagation();
        this.askRemove(item.id);
      },
    });
    row.append(rowIcon(AUDIO_ICON), title, split, bin);

    // Mac/Electron: HTML5 drag eats modifier-clicks. Handle select on
    // mousedown when Shift / Alt / Cmd / Ctrl is held; ignore the click.
    let ignoreClick = false;
    row.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || event.target.closest("button")) {
        return;
      }
      const modified =
        event.shiftKey || event.altKey || event.metaKey || event.ctrlKey;
      if (modified) {
        event.preventDefault();
        ignoreClick = true;
        this.selectItem(item, columnIndex, {
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
        });
      }
    });
    row.addEventListener("click", (event) => {
      if (event.target.closest("button")) {
        return;
      }
      if (
        ignoreClick ||
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      ) {
        ignoreClick = false;
        event.preventDefault();
        return;
      }
      this.selectItem(item, columnIndex);
    });
    row.addEventListener("dblclick", (event) => {
      if (event.target.closest("button")) {
        return;
      }
      this.openInSampler(item.id);
    });
    row.addEventListener("dragstart", (event) => {
      if (
        event.shiftKey ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        ignoreClick
      ) {
        event.preventDefault();
        return;
      }
      this.beginDragFromTake(item.id);
      this.markDraggingRows();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", item.id);
    });
    row.addEventListener("dragend", () => {
      ignoreClick = false;
      this.clearDragState();
    });
    return row;
  },

  bindColumnDrop(column, folderId) {
    column.addEventListener("dragover", (event) => {
      if (!this.acceptRecordingsDrag() || !this.canAcceptDrop(folderId)) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      column.classList.add("is-drop");
    });
    column.addEventListener("dragleave", (event) => {
      if (!column.contains(event.relatedTarget)) {
        column.classList.remove("is-drop");
      }
    });
    column.addEventListener("drop", (event) => {
      event.preventDefault();
      column.classList.remove("is-drop");
      if (!this.canAcceptDrop(folderId)) {
        this.clearDragState();
        return;
      }
      this.dropRecordingsDrag(folderId);
      this.clearDragState();
    });
  },

  columnWidthKey(column) {
    if (column?.dataset?.folderId != null) {
      return column.dataset.folderId;
    }
    return "search";
  },

  applyColumnWidth(column) {
    const key = this.columnWidthKey(column);
    const stored = this.columnWidths[key];
    const width = Math.max(
      140,
      Math.min(480, Number.isFinite(stored) ? stored : 220)
    );
    column.style.flexBasis = `${width}px`;
    column.style.width = `${width}px`;
  },

  bindColumnResize(column) {
    const handle = document.createElement("span");
    handle.className = "audio-column-resize";
    handle.title = "Drag to resize column";
    column.append(handle);

    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("is-active");
      document.body.classList.add("is-resizing-audio-column");
      const startX = event.clientX;
      const startWidth = column.getBoundingClientRect().width;
      const key = this.columnWidthKey(column);

      const onMove = (moveEvent) => {
        const next = Math.max(
          140,
          Math.min(480, startWidth + (moveEvent.clientX - startX))
        );
        this.columnWidths[key] = next;
        this.applyColumnWidth(column);
      };
      const onUp = () => {
        handle.classList.remove("is-active");
        document.body.classList.remove("is-resizing-audio-column");
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
      };
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    });
  },

  makeColumn(parentId, columnIndex, openChildId) {
    const parent = parentId != null ? this.folderById(parentId) : null;
    const folders = this.childFolders(parentId);
    const items = this.itemsInFolder(parentId);
    const column = document.createElement("div");
    column.className = "audio-column";
    column.dataset.folderId = parentId == null ? "" : String(parentId);
    this.applyColumnWidth(column);

    const header = document.createElement("div");
    header.className = "audio-column-header";
    const name = document.createElement("span");
    name.className = "audio-column-name";
    name.textContent = parent ? parent.name : "Recordings";
    const count = document.createElement("span");
    count.className = "audio-column-count";
    count.textContent = String(folders.length + items.length);
    header.append(name, count);
    const add = document.createElement("button");
    add.type = "button";
    add.className = "audio-column-add";
    add.title = "New folder here";
    add.setAttribute(
      "aria-label",
      parent ? `New folder in ${parent.name}` : "New folder in Recordings"
    );
    add.textContent = "+";
    add.addEventListener("click", (event) => {
      event.stopPropagation();
      this.openFolderModal(parentId);
    });
    header.append(add);
    if (parent) {
      header.append(
        binButton({
          className: "audio-column-remove",
          label: `Delete folder ${parent.name}`,
          onClick: (event) => {
            event.stopPropagation();
            this.askRemoveFolder(parent.id);
          },
        })
      );
    }

    const list = document.createElement("ul");
    list.className = "audio-column-list";
    folders.forEach((folder) => {
      list.append(
        this.makeFolderRow(folder, columnIndex, folder.id === openChildId)
      );
    });
    items.forEach((item) => list.append(this.makeItemRow(item, columnIndex)));

    column.append(header, list);
    this.bindColumnDrop(column, parentId);
    this.bindColumnResize(column);
    return column;
  },

  renderSearch() {
    const matches = this.filteredItems();
    audioEmpty.hidden = matches.length > 0;
    audioEmpty.textContent = matches.length ? "" : "No matches";
    const column = document.createElement("div");
    column.className = "audio-column";
    column.dataset.folderId = "search";
    this.applyColumnWidth(column);
    const header = document.createElement("div");
    header.className = "audio-column-header";
    const name = document.createElement("span");
    name.className = "audio-column-name";
    name.textContent = "Results";
    const count = document.createElement("span");
    count.className = "audio-column-count";
    count.textContent = String(matches.length);
    header.append(name, count);
    const list = document.createElement("ul");
    list.className = "audio-column-list";
    matches.forEach((item) => list.append(this.makeItemRow(item, 0)));
    column.append(header, list);
    this.bindColumnResize(column);
    audioColumns.append(column);
  },

  render() {
    if (!audioColumns || !audioEmpty) {
      return;
    }
    const scroll = this.captureScroll();
    this.sanitizeTree();
    audioColumns.replaceChildren();

    if (this.query) {
      this.renderSearch();
      this.restoreScroll(scroll);
      this.syncMetaPanel();
      return;
    }

    const hasContent = this.items.length > 0 || this.folders.length > 0;
    audioEmpty.hidden = hasContent;
    audioEmpty.textContent = "No recordings yet";

    audioColumns.append(this.makeColumn(ROOT, 0, this.path[0] || null));
    this.path.forEach((folderId, index) => {
      audioColumns.append(
        this.makeColumn(folderId, index + 1, this.path[index + 1] || null)
      );
    });
    this.restoreScroll(scroll);
    this.syncMetaPanel();
  },
};

export function bindSampleRecordings() {
  document.getElementById("clipLockedClose").addEventListener("click", () => {
    document.getElementById("clipLockedModal").close();
  });
  document.getElementById("confirmCancel").addEventListener("click", () => {
    SampleRecordings.cancelRemove();
  });
  document.getElementById("confirmOk").addEventListener("click", () => {
    SampleRecordings.confirmRemove();
  });
  confirmModal.addEventListener("cancel", () => {
    SampleRecordings.pendingRemoveId = null;
    SampleRecordings.pendingRemoveIds = null;
    SampleRecordings.pendingRemoveFolderId = null;
  });
  audioSearch?.addEventListener("input", () => {
    SampleRecordings.setQuery(audioSearch.value);
  });
  audioMeta?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open-samplette]");
    if (!button) {
      return;
    }
    SampleRecordings.openTakeInSamplette(button.dataset.openSamplette);
  });
  document.getElementById("folderCancel")?.addEventListener("click", () => {
    SampleRecordings.createTargetParent = undefined;
    folderModal.close();
  });
  folderModal?.addEventListener("cancel", () => {
    SampleRecordings.createTargetParent = undefined;
  });
  document.getElementById("folderOk")?.addEventListener("click", () => {
    SampleRecordings.createFolder();
  });
  folderNameInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      SampleRecordings.createFolder();
    }
  });
}
