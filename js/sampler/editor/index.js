import { Sampler } from "./core.js";
import { batchApi } from "./batch.js";
import { contextApi } from "./context.js";
import { drawApi } from "./draw.js";
import { filterApi } from "./filter.js";
import { keysApi } from "./keys/index.js";
import { loadApi } from "./load.js";
import { mapApi } from "./map.js";
import { playbackApi } from "./playback.js";
import { reverbApi } from "./reverb.js";
import { searchApi } from "./search.js";
import { tagsApi } from "./tags.js";
import { transientsApi } from "./transients.js";
import { viewApi } from "./view.js";

Object.assign(
  Sampler,
  contextApi,
  filterApi,
  loadApi,
  mapApi,
  viewApi,
  transientsApi,
  drawApi,
  keysApi,
  batchApi,
  playbackApi,
  reverbApi,
  tagsApi,
  searchApi
);

export { Sampler } from "./core.js";
export {
  samplerDrop,
  samplerHint,
  samplerName,
  samplerRecDot,
  samplerTime,
} from "./dom.js";
export { bindSampler, buildPitchKeys } from "./bind.js";
