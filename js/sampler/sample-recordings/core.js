export const SampleRecordings = {
  items: [],
  folders: [],
  selectedId: null,
  /** @type {string[]} multi-selected sample recordings */
  selectedIds: [],
  /** @type {string[]} multi-selected folders */
  selectedFolderIds: [],
  /** @type {{ kind: "audioRecording" | "folder", id: string } | null} */
  selectionAnchor: null,
  nextId: 1,
  nextFolderId: 1,
  pendingRemoveId: null,
  pendingRemoveIds: null,
  pendingRemoveFolderId: null,
  query: "",
  /** @type {string[]} folder ids drilled into (Miller path) */
  path: [],
  dragSampleRecordingId: null,
  dragFolderId: null,
  /** @type {string[]} */
  dragSampleRecordingIds: [],
  /** @type {string[]} */
  dragFolderIds: [],
  /** Per-column widths keyed by folder id ("" = sample-recordings root, "search" = results). */
  columnWidths: {},
  /** Parent for next folder created via modal; undefined → current path */
  createTargetParent: undefined,
  bpmBusy: false,
};
