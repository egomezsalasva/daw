import { recordInputApi } from "./input.js";
import { recordPlaybackApi } from "./playback.js";
import { recordCaptureApi } from "./capture.js";

export const recordApi = Object.assign(
  {},
  recordInputApi,
  recordPlaybackApi,
  recordCaptureApi
);
