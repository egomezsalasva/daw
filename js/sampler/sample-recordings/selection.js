import { audioColumns } from "./dom.js";

export const selectionApi = {
  setSampleRecordingSelection(sampleRecordingIds, focusId = null) {
    const ids = [...new Set(sampleRecordingIds.map(String))];
    this.selectedIds = ids;
    this.selectedFolderIds = [];
    this.selectedId = focusId != null ? String(focusId) : ids[0] || null;
    this.selectionAnchor = this.selectedId
      ? { kind: "audioRecording", id: this.selectedId }
      : null;
  },

  highlight(id) {
    if (!this.items.some((entry) => entry.id === String(id))) {
      return;
    }
    this.setSampleRecordingSelection([id], id);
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
    const sampleRecordings = new Set(this.selectedIds.map(String));
    if (this.selectedId != null) {
      sampleRecordings.add(String(this.selectedId));
    }
    const folders = new Set(this.selectedFolderIds.map(String));
    audioColumns.querySelectorAll(".audio-item").forEach((row) => {
      row.classList.toggle(
        "is-selected",
        sampleRecordings.has(String(row.dataset.sampleRecordingId))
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

  selectEntry(
    kind,
    id,
    columnIndex,
    {
      shiftKey = false,
      altKey = false,
      cmdKey = false,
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
        !cmdKey &&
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
        .filter((row) => row.kind === "audioRecording")
        .map((row) => row.id);
      this.selectedFolderIds = rows
        .filter((row) => row.kind === "folder")
        .map((row) => row.id);
      this.selectedId =
        focus.kind === "audioRecording"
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

    if (altKey || cmdKey || ctrlKey) {
      const selected = [
        ...this.selectedFolderIds.map((folderId) => ({
          kind: "folder",
          id: String(folderId),
        })),
        ...this.selectedIds.map((sampleRecordingId) => ({
          kind: "audioRecording",
          id: String(sampleRecordingId),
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
    this.selectEntry("audioRecording", item.id, columnIndex, modifiers);
  },

  selectFolder(folder, columnIndex, modifiers = {}) {
    this.selectEntry("folder", folder.id, columnIndex, {
      ...modifiers,
      openFolder: true,
    });
  },

  isSampleRecordingSelected(id) {
    const sampleRecordingId = String(id);
    return (
      this.selectedIds.map(String).includes(sampleRecordingId) ||
      String(this.selectedId) === sampleRecordingId
    );
  },

  isFolderSelected(id) {
    return this.selectedFolderIds.map(String).includes(String(id));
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
};
