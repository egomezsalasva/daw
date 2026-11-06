/** Map MIDI velocity (0–127) through a sensitivity knob (0–1) to linear gain. */
export function clampVelocitySens(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return 0;
  }
  return Math.max(0, Math.min(1, n));
}

/**
 * sensitivity 0 → always 1 (ignore velocity)
 * sensitivity 1 → gain = velocity/127
 */
export function velocityToGain(velocity, sensitivity = 0) {
  const sens = clampVelocitySens(sensitivity);
  const vel = Math.max(0, Math.min(127, Number(velocity) || 0));
  const amount = vel / 127;
  return 1 - sens + sens * amount;
}
