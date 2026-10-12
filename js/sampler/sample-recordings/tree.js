import { Sampler } from "../editor/core.js";
import { SlicePack } from "../slice-pack/index.js";
import {
  audioColumns,
  confirmModal,
  confirmMessage,
  folderModal,
  folderNameInput,
} from "./dom.js";
import { ROOT } from "./util.js";

export const treeApi = {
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
    const sampleRecordings = this.itemsInFolderTree(folder.id);
    for (const sampleRecording of sampleRecordings) {
      const packs = await SlicePack.slicePacksUsingSampleRecording(
        sampleRecording.id
      );
      if (packs.length > 0) {
        const list =
          packs.length === 1
            ? packs[0]
            : packs.length === 2
              ? `${packs[0]} and ${packs[1]}`
              : `${packs.slice(0, -1).join(", ")}, and ${packs[packs.length - 1]}`;
        document.getElementById("clipLockedMessage").textContent =
          `Can't delete ${folder.name}. ${sampleRecording.name} is used by ${list}. Delete the slice pack first.`;
        document.getElementById("clipLockedModal").showModal();
        return;
      }
    }
    this.pendingRemoveId = null;
    this.pendingRemoveIds = null;
    this.pendingRemoveFolderId = folder.id;
    const count = sampleRecordings.length;
    confirmMessage.textContent =
      count === 0
        ? `Delete folder "${folder.name}"?`
        : count === 1
          ? `Delete folder "${folder.name}" and the sample recording inside?`
          : `Delete folder "${folder.name}" and all ${count} sample recordings inside?`;
    confirmModal.showModal();
  },

  deleteFolder(folderId) {
    const id = String(folderId);
    const folder = this.folderById(id);
    if (!folder) {
      return;
    }
    const doomed = this.descendantFolderIds(id);
    const sampleRecordingIds = this.itemsInFolderTree(id).map(
      (item) => item.id
    );
    let clearedSelection = false;

    sampleRecordingIds.forEach((sampleRecordingId) => {
      const index = this.items.findIndex(
        (entry) => entry.id === sampleRecordingId
      );
      if (index === -1) {
        return;
      }
      const [removed] = this.items.splice(index, 1);
      SlicePack.dropSampleRecording(sampleRecordingId);
      if (
        Sampler.playBinding?.sampleRecordingId === String(sampleRecordingId)
      ) {
        Sampler.stopPlayback();
      }
      this.forget(sampleRecordingId);
      this.selectedIds = this.selectedIds.filter(
        (entry) => entry !== sampleRecordingId
      );
      if (
        this.selectionAnchor?.kind === "audioRecording" &&
        this.selectionAnchor.id === sampleRecordingId
      ) {
        this.selectionAnchor = null;
      }
      if (
        this.selectedId === sampleRecordingId ||
        Sampler.buffer === removed.buffer
      ) {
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

  /** Visual order in a column: folders first, then sample recordings. */
  entriesForColumn(columnIndex) {
    return [
      ...this.foldersForColumn(columnIndex).map((folder) => ({
        kind: "folder",
        id: String(folder.id),
      })),
      ...this.itemsForColumn(columnIndex).map((item) => ({
        kind: "audioRecording",
        id: String(item.id),
      })),
    ];
  },

  entryKey(entry) {
    return `${entry.kind}:${entry.id}`;
  },
};
