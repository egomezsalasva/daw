import { lanesHeightApi } from "./height.js";
import { lanesControlsApi } from "./controls.js";
import { lanesReorderApi } from "./reorder.js";
import { lanesDomApi } from "./dom.js";
import { lanesLoadApi } from "./load.js";

export const lanesApi = Object.assign(
  {},
  lanesHeightApi,
  lanesControlsApi,
  lanesReorderApi,
  lanesDomApi,
  lanesLoadApi
);
