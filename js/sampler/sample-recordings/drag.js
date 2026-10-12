import { SlicePack } from "../slice-pack/index.js";
import { audioColumns } from "./dom.js";

export const dragApi = {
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
};
