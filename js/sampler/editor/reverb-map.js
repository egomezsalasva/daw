export function clampReverb(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return 0;
  }
  return Math.min(1, Math.max(0, amount));
}

export function readReverbMap(raw) {
  const next = {};
  if (!raw || typeof raw !== "object") {
    return next;
  }
  Object.entries(raw).forEach(([start, amount]) => {
    const value = clampReverb(amount);
    if (value > 0) {
      next[Number(start)] = value;
    }
  });
  return next;
}
