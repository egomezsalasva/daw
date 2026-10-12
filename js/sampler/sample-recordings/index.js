import { SampleRecordings } from "./core.js";
import { persistApi } from "./persist.js";
import { bpmApi } from "./bpm.js";
import { selectionApi } from "./selection.js";
import { treeApi } from "./tree.js";
import { dragApi } from "./drag.js";
import { removeApi } from "./remove.js";
import { metaPanelApi } from "./meta-panel.js";
import { renderApi } from "./render.js";
import { samplerApi } from "./sampler.js";

Object.assign(
  SampleRecordings,
  persistApi,
  bpmApi,
  selectionApi,
  treeApi,
  dragApi,
  removeApi,
  metaPanelApi,
  renderApi,
  samplerApi
);

export { SampleRecordings } from "./core.js";
export { normalizeSampleRecordingMeta } from "./util.js";
export { bindSampleRecordings } from "./bind.js";
