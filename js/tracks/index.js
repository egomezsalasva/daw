import { Tracks } from "./core.js";
import { clipsApi } from "./clips.js";
import { dragApi } from "./drag.js";
import { historyApi } from "./history.js";
import { initApi } from "./init.js";
import { lanesApi } from "./lanes.js";
import { recordApi } from "./record.js";
import { warpApi } from "./warp.js";

Object.assign(
  Tracks,
  lanesApi,
  warpApi,
  clipsApi,
  dragApi,
  recordApi,
  historyApi,
  initApi
);

export { Tracks } from "./core.js";
