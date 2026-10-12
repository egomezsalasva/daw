import { Sampler } from "../editor/core.js";
import { splitSampleRecording } from "../stems.js";
import { formatSeconds } from "../../shared/util.js";
import { audioColumns, audioEmpty } from "./dom.js";
import {
  ROOT,
  FOLDER_ICON,
  AUDIO_ICON,
  rowIcon,
  binButton,
  pointerModifiers,
} from "./util.js";

export const renderApi = {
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
      const mods = pointerModifiers(event);
      const modified =
        mods.shiftKey || mods.altKey || mods.cmdKey || mods.ctrlKey;
      if (modified) {
        event.preventDefault();
        ignoreClick = true;
        this.selectFolder(folder, columnIndex, mods);
      }
    });
    row.addEventListener("click", (event) => {
      if (event.target.closest("button, input")) {
        return;
      }
      const mods = pointerModifiers(event);
      if (
        ignoreClick ||
        mods.shiftKey ||
        mods.altKey ||
        mods.cmdKey ||
        mods.ctrlKey
      ) {
        ignoreClick = false;
        event.preventDefault();
        return;
      }
      this.selectFolder(folder, columnIndex);
    });
    row.addEventListener("dragstart", (event) => {
      const mods = pointerModifiers(event);
      if (
        event.target.closest("button, input") ||
        mods.shiftKey ||
        mods.altKey ||
        mods.cmdKey ||
        mods.ctrlKey ||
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
    row.dataset.sampleRecordingId = item.id;
    if (this.isSampleRecordingSelected(item.id)) {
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
      splitSampleRecording(item);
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
      const mods = pointerModifiers(event);
      const modified =
        mods.shiftKey || mods.altKey || mods.cmdKey || mods.ctrlKey;
      if (modified) {
        event.preventDefault();
        ignoreClick = true;
        this.selectItem(item, columnIndex, mods);
      }
    });
    row.addEventListener("click", (event) => {
      if (event.target.closest("button")) {
        return;
      }
      const mods = pointerModifiers(event);
      if (
        ignoreClick ||
        mods.shiftKey ||
        mods.altKey ||
        mods.cmdKey ||
        mods.ctrlKey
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
      const mods = pointerModifiers(event);
      if (
        mods.shiftKey ||
        mods.altKey ||
        mods.cmdKey ||
        mods.ctrlKey ||
        ignoreClick
      ) {
        event.preventDefault();
        return;
      }
      this.beginDragFromSampleRecording(item.id);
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
