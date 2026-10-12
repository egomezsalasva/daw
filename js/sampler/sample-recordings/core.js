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
};
