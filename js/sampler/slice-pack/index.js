import { SlicePack, slicePackCoreApi } from "./core.js";
import { slicePackImportApi } from "./import.js";
import { slicePackIoApi } from "./io.js";
import { slicePackPersistUiApi } from "./persist-ui.js";

Object.assign(
  SlicePack,
  slicePackCoreApi,
  slicePackImportApi,
  slicePackIoApi,
  slicePackPersistUiApi
);

export { SlicePack } from "./core.js";
export { bindSlicePack } from "./bind.js";
