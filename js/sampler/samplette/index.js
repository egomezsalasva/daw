import { Samplette } from "./core.js";
import { filtersApi } from "./filters.js";
import { metaApi } from "./meta.js";
import { historyApi } from "./history.js";
import { monitorApi } from "./monitor.js";
import { youtubeApi } from "./youtube.js";
import { fetchApi } from "./fetch.js";
import { playbackApi } from "./playback.js";
import { recordApi } from "./record.js";
import { randomApi } from "./random.js";

Object.assign(
  Samplette,
  filtersApi,
  metaApi,
  historyApi,
  monitorApi,
  youtubeApi,
  fetchApi,
  playbackApi,
  recordApi,
  randomApi
);

export { Samplette } from "./core.js";
export { bindSamplette } from "./bind.js";
