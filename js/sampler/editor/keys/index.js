import { keysRangesApi } from "./ranges.js";
import { keysLookupApi } from "./lookup.js";
import { keysHandleApi } from "./handle.js";
import { keysClearApi } from "./clear.js";
import { keysSyncApi } from "./sync.js";

export const keysApi = Object.assign(
  {},
  keysRangesApi,
  keysLookupApi,
  keysHandleApi,
  keysClearApi,
  keysSyncApi
);
