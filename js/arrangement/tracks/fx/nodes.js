import { SCALE_INTERVALS } from "./types.js";

export function makeDistortionCurve(drive) {
  const amount = Math.max(0.01, Math.min(1, Number(drive) || 0.45));
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 2 + amount * 48;
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

export function buildImpulse(ctx) {
  const seconds = 1.6;
  const decay = 2.6;
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay;
    }
  }
  return impulse;
}

export function detectPitchHz(samples, sampleRate) {
  const size = samples.length;
  let energy = 0;
  for (let i = 0; i < size; i += 1) {
    energy += samples[i] * samples[i];
  }
  if (Math.sqrt(energy / size) < 0.012) {
    return 0;
  }
  const minLag = Math.max(2, Math.floor(sampleRate / 700));
  const maxLag = Math.min(size - 2, Math.floor(sampleRate / 75));
  let bestCorr = 0;
  let bestLag = 0;
  let norm = 0;
  for (let i = 0; i < size; i += 1) {
    norm += samples[i] * samples[i];
  }
  if (norm < 1e-8) {
    return 0;
  }
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let corr = 0;
    for (let i = 0; i < size - lag; i += 1) {
      corr += samples[i] * samples[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }
  if (bestLag < 1 || bestCorr / norm < 0.35) {
    return 0;
  }
  return sampleRate / bestLag;
}

export function snapMidi(midi, keyRoot, scaleName) {
  const intervals = SCALE_INTERVALS[scaleName] || SCALE_INTERVALS.major;
  const root = ((Number(keyRoot) % 12) + 12) % 12;
  let best = midi;
  let bestDist = Infinity;
  const base = Math.round(midi);
  for (let delta = -24; delta <= 24; delta += 1) {
    const candidate = base + delta;
    const pc = ((candidate % 12) + 12) % 12;
    const rel = (pc - root + 12) % 12;
    if (!intervals.includes(rel)) {
      continue;
    }
    const dist = Math.abs(candidate - midi);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

/** Realtime pitch snap (delay-line shifter). Reads live params from module. */
export function createAutotuneNode(ctx, module) {
  const block = 1024;
  const node = ctx.createScriptProcessor(block, 1, 1);
  const delaySize = 8192;
  const delay = new Float32Array(delaySize);
  const lag = 2048;
  let writePos = 0;
  let readPos = delaySize - lag;
  let ratio = 1;
  let latchedPitch = 0;

  const readSample = (pos) => {
    let p = pos % delaySize;
    if (p < 0) {
      p += delaySize;
    }
    const i0 = Math.floor(p) % delaySize;
    const i1 = (i0 + 1) % delaySize;
    const frac = p - Math.floor(p);
    return delay[i0] * (1 - frac) + delay[i1] * frac;
  };

  node.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    const output = event.outputBuffer.getChannelData(0);
    const params = module.params || {};
    const amount = Math.max(0, Math.min(1, Number(params.amount) || 0));
    const speed = Math.max(0.05, Math.min(1, Number(params.speed) || 0.85));
    const key = Number(params.key) || 0;
    const scale = params.scale || "major";
    const sampleRate = ctx.sampleRate;

    for (let i = 0; i < input.length; i += 1) {
      delay[writePos] = input[i];
      writePos = (writePos + 1) % delaySize;
    }

    const pitch = detectPitchHz(input, sampleRate);
    if (pitch > 0) {
      latchedPitch = pitch;
      const midi = 69 + 12 * Math.log2(pitch / 440);
      const targetMidi = snapMidi(midi, key, scale);
      const targetHz = 440 * 2 ** ((targetMidi - 69) / 12);
      const targetRatio = Math.max(0.5, Math.min(2, targetHz / pitch));
      const slew = 0.12 + speed * 0.88;
      ratio += (targetRatio - ratio) * slew;
    } else {
      ratio += (1 - ratio) * 0.1;
      if (Math.abs(ratio - 1) < 0.01) {
        latchedPitch = 0;
      }
    }

    const period = Math.max(
      32,
      Math.min(
        delaySize >> 2,
        Math.floor(sampleRate / Math.max(latchedPitch || 160, 80))
      )
    );

    for (let i = 0; i < output.length; i += 1) {
      const dry = input[i];
      if (amount < 0.001) {
        output[i] = dry;
        continue;
      }
      readPos += ratio;
      while (readPos >= delaySize) {
        readPos -= delaySize;
      }
      while (readPos < 0) {
        readPos += delaySize;
      }
      // Keep the read head near writePos - lag so the buffer stays filled.
      const targetRead = (writePos - lag + delaySize) % delaySize;
      let drift = readPos - targetRead;
      if (drift > delaySize / 2) {
        drift -= delaySize;
      }
      if (drift < -delaySize / 2) {
        drift += delaySize;
      }
      if (Math.abs(drift) > lag) {
        readPos = targetRead;
      }
      const wet =
        readSample(readPos) * (1 - (readPos % period) / period) +
        readSample(readPos - period) * ((readPos % period) / period);
      output[i] = dry * (1 - amount) + wet * amount;
    }
  };

  return node;
}
