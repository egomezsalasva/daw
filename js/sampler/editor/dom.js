export const samplerDrop = document.getElementById("samplerDrop");
export const samplerHint = document.getElementById("samplerHint");
export const samplerName = document.getElementById("samplerName");
export const samplerTime = document.getElementById("samplerTime");
export const samplerRecDot = document.getElementById("samplerRecDot");
export const waveformCanvas = document.getElementById("waveform");
export const waveformCtx = waveformCanvas?.getContext?.("2d") ?? null;

export const waveUi = {
  clickTimer: null,
  pinch: null,
  ignoreClick: false,
};

export function waveRatio(clientX) {
  if (!waveformCanvas) {
    return 0;
  }
  const rect = waveformCanvas.getBoundingClientRect();
  if (rect.width <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
}
