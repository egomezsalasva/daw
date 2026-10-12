import { Tracks } from "./core.js";
import { clipsApi } from "./clips/index.js";
import { dragApi } from "./drag.js";
import { fxApi } from "./fx/index.js";
import { historyApi } from "./history.js";
import { initApi } from "./init.js";
import { lanesApi } from "./lanes/index.js";
import { recordApi } from "./record/index.js";
import { warpApi } from "./warp.js";

Object.assign(
  Tracks,
  lanesApi,
  warpApi,
  clipsApi,
  dragApi,
  recordApi,
  fxApi,
  historyApi,
  initApi
);

export { Tracks } from "./core.js";
