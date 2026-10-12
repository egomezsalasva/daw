const FREQ_MIN = 20;
const FREQ_MAX = 20000;
const FREQ_SPAN = Math.log(FREQ_MAX / FREQ_MIN);
const FREQ_STEPS = 1000;
/** Minimum separation between the two cutoffs (Hz). */
const FREQ_GAP = 100;

export function clampHz(hz) {
  return Math.max(FREQ_MIN, Math.min(FREQ_MAX, Number(hz) || FREQ_MIN));
}

export function hzToPos(hz) {
  return Math.log(clampHz(hz) / FREQ_MIN) / FREQ_SPAN;
}

export function posToHz(pos) {
  const t = Math.max(0, Math.min(1, pos));
  return clampHz(FREQ_MIN * Math.exp(t * FREQ_SPAN));
}

export function stepToHz(step) {
  return posToHz(Number(step) / FREQ_STEPS);
}

export function hzToStep(hz) {
  return Math.round(hzToPos(hz) * FREQ_STEPS);
}

export function formatHz(hz) {
  const value = clampHz(hz);
  if (value >= 1000) {
    const k = value / 1000;
    return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10} kHz`;
  }
  return `${Math.round(value)} Hz`;
}

export function normalizeFilter(low, high) {
  let nextLow = clampHz(low == null ? FREQ_MIN : low);
  let nextHigh = clampHz(high == null ? FREQ_MAX : high);
  if (nextHigh < nextLow + FREQ_GAP) {
    nextHigh = Math.min(FREQ_MAX, nextLow + FREQ_GAP);
  }
  if (nextLow > nextHigh - FREQ_GAP) {
    nextLow = Math.max(FREQ_MIN, nextHigh - FREQ_GAP);
  }
  return { low: nextLow, high: nextHigh };
}

export function isDefaultFilter(low, high) {
  const filter = normalizeFilter(low, high);
  return filter.low <= FREQ_MIN && filter.high >= FREQ_MAX;
}

export function readFilterMap(raw) {
  const next = {};
  if (!raw || typeof raw !== "object") {
    return next;
  }
  Object.entries(raw).forEach(([start, entry]) => {
    if (!entry || typeof entry !== "object") {
      return;
    }
    const filter = normalizeFilter(entry.low, entry.high);
    if (!isDefaultFilter(filter.low, filter.high)) {
      next[Number(start)] = filter;
    }
  });
  return next;
}

export { FREQ_MIN, FREQ_MAX, FREQ_STEPS, FREQ_GAP };
