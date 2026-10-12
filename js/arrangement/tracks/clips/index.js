import { clipsWaveApi } from "./wave.js";
import { clipsInteractApi } from "./interact.js";
import { clipsEditApi } from "./edit.js";

export const clipsApi = Object.assign(
  {},
  clipsWaveApi,
  clipsInteractApi,
  clipsEditApi
);
