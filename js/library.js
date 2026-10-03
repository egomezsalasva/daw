import { encodeWav } from "./audio.js";
import { Pack } from "./pack.js";
import { Rack } from "./rack.js";
import { Sampler } from "./sampler/core.js";
import { samplerTime } from "./sampler/dom.js";
import { splitTake } from "./stems.js";
import { formatSeconds } from "./util.js";

const audioColumns = document.getElementById("audioColumns");
const audioEmpty = document.getElementById("audioEmpty");
const audioSearch = document.getElementById("audioSearch");
const confirmModal = document.getElementById("confirmModal");
const confirmMessage = document.getElementById("confirmMessage");
const folderModal = document.getElementById("folderModal");
const folderNameInput = document.getElementById("folderNameInput");

const ROOT = null;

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

export const Library = {
  items: [],
  folders: [],
  selectedId: null,
  /** @type {string[]} multi-select (shift+click takes in one column) */
  selectedIds: [],
  selectionAnchorId: null,
  nextId: 1,
  nextFolderId: 1,
  pendingRemoveId: null,
  pendingRemoveIds: null,
  pendingRemoveFolderId: null,
  query: "",
  /** @type {string[]} folder ids drilled into (Miller path) */
  path: [],
  dragTakeId: null,
  /** Per-column widths keyed by folder id ("" = Library root, "search" = results). */
  columnWidths: {},
  /** Parent for next folder created via modal; undefined → current path */
  createTargetParent: undefined,

  add({ buffer, name, peaks, duration, folderId = undefined }) {
    const parent =
      folderId !== undefined
        ? folderId
        : this.path.length
          ? this.path[this.path.length - 1]
          : ROOT;
    const item = {
      id: String(this.nextId),
      buffer,
      name: `Take ${this.nextId} - ${name}`,
      peaks,
      duration,
      folderId: parent != null ? String(parent) : null,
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
    this.selectedId = item.id;
    this.selectedIds = [item.id];
    this.selectionAnchorId = item.id;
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
      folderId: item.folderId,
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
      folderId: item.folderId,
      wav: new Uint8Array(encodeWav(item.buffer)),
    });
  },

  persistFolders() {
    window.daw?.library?.saveFolders({
      folders: this.folders,
      nextFolderId: this.nextFolderId,
    });
  },

  persistItemMeta(item) {
    window.daw?.library?.saveMeta({
      id: item.id,
      map: item.map,
      folderId: item.folderId,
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
        Pack.importTake(item.id, item.map, item.buffer);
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

  highlight(id) {
    if (!this.items.some((entry) => entry.id === String(id))) {
      return;
    }
    const takeId = String(id);
    this.selectedId = takeId;
    this.selectedIds = [takeId];
    this.selectionAnchorId = takeId;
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
    const selected = new Set(this.selectedIds.map(String));
    if (this.selectedId != null) {
      selected.add(String(this.selectedId));
    }
    audioColumns.querySelectorAll(".audio-item").forEach((row) => {
      row.classList.toggle(
        "is-selected",
        selected.has(String(row.dataset.takeId))
      );
    });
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

  selectItem(item, columnIndex, { shiftKey = false } = {}) {
    const takeId = String(item.id);
    const nextPath = this.path.slice(0, columnIndex);
    const pathChanged = !this.pathEquals(nextPath);
    this.path = nextPath;
    const list = this.itemsForColumn(columnIndex);
    const inColumn = (id) =>
      list.some((entry) => String(entry.id) === String(id));

    if (shiftKey) {
      // Hold shift and click takes in the same column to build a multi-select.
      let next = this.selectedIds.map(String).filter(inColumn);
      if (next.length === 0 && this.selectedId && inColumn(this.selectedId)) {
        next = [String(this.selectedId)];
      }
      if (next.includes(takeId)) {
        if (next.length > 1) {
          next = next.filter((id) => id !== takeId);
        }
      } else {
        next.push(takeId);
      }
      if (next.length === 0) {
        next = [takeId];
      }
      this.selectedIds = next;
      this.selectedId = takeId;
      if (!this.selectionAnchorId || !inColumn(this.selectionAnchorId)) {
        this.selectionAnchorId = next[0];
      }
      if (pathChanged) {
        this.render();
      } else {
        this.paintSelection();
      }
      return;
    }

    this.selectedId = takeId;
    this.selectedIds = [takeId];
    this.selectionAnchorId = takeId;
    if (pathChanged) {
      this.render();
    } else {
      this.paintSelection();
    }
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
    this.selectedId = item.id;
    this.selectedIds = [item.id];
    this.selectionAnchorId = item.id;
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
      const packs = await Pack.packsUsingTake(take.id);
      if (packs.length > 0) {
        const list =
          packs.length === 1
            ? packs[0]
            : packs.length === 2
              ? `${packs[0]} and ${packs[1]}`
              : `${packs.slice(0, -1).join(", ")}, and ${packs[packs.length - 1]}`;
        document.getElementById("clipLockedMessage").textContent =
          `Can't delete ${folder.name}. ${take.name} is used by ${list}. Delete the pack first.`;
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
          : `Delete folder "${folder.name}" and all ${count} takes inside?`;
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
      Pack.dropTake(takeId);
      if (Sampler.playBinding?.takeId === String(takeId)) {
        Sampler.stopPlayback();
      }
      this.forget(takeId);
      this.selectedIds = this.selectedIds.filter((entry) => entry !== takeId);
      if (this.selectionAnchorId === takeId) {
        this.selectionAnchorId = null;
      }
      if (this.selectedId === takeId || Sampler.buffer === removed.buffer) {
        clearedSelection = true;
        this.selectedId = null;
      }
    });

    this.folders = this.folders.filter((entry) => !doomed.has(entry.id));
    this.path = this.path.filter((entry) => !doomed.has(entry));
    this.persistFolders();

    if (clearedSelection) {
      const next = this.items[0];
      if (next) {
        this.select(next.id);
        return;
      }
      Sampler.clear("Drop an audio file");
    }
    this.render();
  },

  moveToFolder(takeId, folderId) {
    const item = this.items.find((entry) => entry.id === String(takeId));
    if (!item) {
      return;
    }
    const next = folderId == null || folderId === "" ? null : String(folderId);
    if (item.folderId === next) {
      return;
    }
    item.folderId = next;
    this.persistItemMeta(item);
    this.render();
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
      const packs = await Pack.packsUsingTake(id);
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
        `Can't remove ${first.name}. It's used by ${list}. Delete the pack first.${extra}`;
      document.getElementById("clipLockedModal").showModal();
      return;
    }

    this.pendingRemoveFolderId = null;
    this.pendingRemoveId = null;
    this.pendingRemoveIds = unique;
    confirmMessage.textContent =
      unique.length === 1
        ? `Remove ${this.items.find((entry) => entry.id === unique[0])?.name || "take"}?`
        : `Remove ${unique.length} takes?`;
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
      Pack.dropTake(id);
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
        return;
      }
      this.selectedId = null;
      this.selectedIds = [];
      this.selectionAnchorId = null;
      Sampler.clear("Drop an audio file");
    } else if (this.selectedId && !this.selectedIds.includes(this.selectedId)) {
      this.selectedIds = this.selectedId ? [this.selectedId] : [];
    }
    this.render();
  },

  remove(id) {
    this.removeMany([id]);
  },

  makeFolderRow(folder, columnIndex, selected) {
    const row = document.createElement("li");
    row.className = `audio-folder-row${selected ? " is-selected" : ""}`;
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
    row.addEventListener("click", () =>
      this.openFolder(folder.id, columnIndex)
    );
    return row;
  },

  makeItemRow(item, columnIndex = 0) {
    const row = document.createElement("li");
    row.className = "audio-item";
    row.draggable = true;
    row.dataset.takeId = item.id;
    if (
      this.selectedIds.map(String).includes(String(item.id)) ||
      String(item.id) === String(this.selectedId)
    ) {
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

    // Mac/Electron: HTML5 drag eats shift-clicks. Select on mousedown with
    // preventDefault when Shift or Cmd is held; ignore the following click.
    let ignoreClick = false;
    row.addEventListener("mousedown", (event) => {
      if (event.button !== 0 || event.target.closest("button")) {
        return;
      }
      const additive = event.shiftKey || event.metaKey;
      if (additive) {
        event.preventDefault();
        ignoreClick = true;
        this.selectItem(item, columnIndex, { shiftKey: true });
      }
    });
    row.addEventListener("click", (event) => {
      if (event.target.closest("button")) {
        return;
      }
      if (ignoreClick || event.shiftKey || event.metaKey) {
        ignoreClick = false;
        event.preventDefault();
        return;
      }
      this.selectItem(item, columnIndex, { shiftKey: false });
    });
    row.addEventListener("dblclick", (event) => {
      if (event.target.closest("button")) {
        return;
      }
      this.openInSampler(item.id);
    });
    row.addEventListener("dragstart", (event) => {
      if (event.shiftKey || event.metaKey || event.ctrlKey || ignoreClick) {
        event.preventDefault();
        return;
      }
      this.dragTakeId = item.id;
      row.classList.add("is-dragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", item.id);
    });
    row.addEventListener("dragend", () => {
      this.dragTakeId = null;
      ignoreClick = false;
      row.classList.remove("is-dragging");
      audioColumns
        ?.querySelectorAll(".audio-column.is-drop")
        .forEach((el) => el.classList.remove("is-drop"));
    });
    return row;
  },

  bindColumnDrop(column, folderId) {
    column.addEventListener("dragover", (event) => {
      if (!this.dragTakeId) {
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
      const takeId =
        event.dataTransfer.getData("text/plain") || this.dragTakeId;
      if (takeId) {
        this.moveToFolder(takeId, folderId);
      }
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
    name.textContent = parent ? parent.name : "Library";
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
      parent ? `New folder in ${parent.name}` : "New folder in Library"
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
    Library.pendingRemoveIds = null;
    Library.pendingRemoveFolderId = null;
  });
  audioSearch?.addEventListener("input", () => {
    Library.setQuery(audioSearch.value);
  });
  document.getElementById("folderCancel")?.addEventListener("click", () => {
    Library.createTargetParent = undefined;
    folderModal.close();
  });
  folderModal?.addEventListener("cancel", () => {
    Library.createTargetParent = undefined;
  });
  document.getElementById("folderOk")?.addEventListener("click", () => {
    Library.createFolder();
  });
  folderNameInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      Library.createFolder();
    }
  });
}
