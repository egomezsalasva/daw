import { SlicePack } from "../slice-pack/index.js";
import { audioColumns } from "./dom.js";

export const dragApi = {
  moveToFolder(sampleRecordingId, folderId, { silent = false } = {}) {
    const item = this.items.find(
      (entry) => entry.id === String(sampleRecordingId)
    );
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
    if (!this.dragSampleRecordingIds.length && !this.dragFolderIds.length) {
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
    const sampleRecordingIds = this.dragSampleRecordingIds.length
      ? this.dragSampleRecordingIds.slice()
      : this.dragSampleRecordingId
        ? [this.dragSampleRecordingId]
        : [];
    const folderIds = this.dragFolderIds.length
      ? this.dragFolderIds.slice()
      : this.dragFolderId
        ? [this.dragFolderId]
        : [];
    if (!sampleRecordingIds.length && !folderIds.length) {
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
    sampleRecordingIds.forEach((id) => {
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
    this.dragSampleRecordingId = null;
    this.dragFolderId = null;
    this.dragSampleRecordingIds = [];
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
    return (
      this.dragSampleRecordingIds.length > 0 || this.dragFolderIds.length > 0
    );
  },

  beginDragFromSampleRecording(sampleRecordingId) {
    const id = String(sampleRecordingId);
    if (!this.isSampleRecordingSelected(id)) {
      this.setSampleRecordingSelection([id], id);
      this.paintSelection();
    }
    this.dragSampleRecordingId = id;
    this.dragFolderId = null;
    this.dragSampleRecordingIds = this.selectedIds.map(String);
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
    this.dragSampleRecordingId = null;
    this.dragSampleRecordingIds = this.selectedIds.map(String);
    this.dragFolderIds = this.selectedFolderIds.map(String);
  },

  markDraggingRows() {
    const sampleRecordings = new Set(this.dragSampleRecordingIds);
    const folders = new Set(this.dragFolderIds);
    audioColumns?.querySelectorAll(".audio-item").forEach((row) => {
      row.classList.toggle(
        "is-dragging",
        sampleRecordings.has(String(row.dataset.sampleRecordingId))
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
