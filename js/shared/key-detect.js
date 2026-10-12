/** Lightweight chroma + Krumhansl–Kessler key detection for AudioBuffer slices. */

const NOTE_NAMES = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];

// Krumhansl–Kessler key profiles (rotated per tonic).
const MAJOR_PROFILE = [
  6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];
const MINOR_PROFILE = [
  6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17,
];

function hann(n, i) {
  return 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1 || 1)));
}

/** In-place radix-2 Cooley–Tukey FFT (real + imag arrays). */
function fft(re, im) {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * wRe - im[i + k + len / 2] * wIm;
        const vIm = re[i + k + len / 2] * wIm + im[i + k + len / 2] * wRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

function mixMono(buffer, start, end) {
  const channels = buffer.numberOfChannels;
  const length = Math.max(0, end - start);
  const out = new Float32Array(length);
  if (!length || channels < 1) {
    return out;
  }
  const scale = 1 / channels;
  for (let ch = 0; ch < channels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      out[i] += data[start + i] * scale;
    }
  }
  return out;
}

function chromaFromMono(samples, sampleRate) {
  const chroma = new Float64Array(12);
  const size = 4096;
  const hop = 2048;
  if (samples.length < size / 4) {
    return chroma;
  }
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const maxFrames = 80;
  let frames = 0;
  const step = Math.max(
    hop,
    Math.floor(
      Math.max(0, samples.length - size) / Math.max(1, maxFrames - 1)
    ) || hop
  );

  for (
    let pos = 0;
    pos + size <= samples.length && frames < maxFrames;
    pos += step
  ) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < size; i += 1) {
      re[i] = samples[pos + i] * hann(size, i);
    }
    fft(re, im);
    const binHz = sampleRate / size;
    for (let bin = 1; bin < size / 2; bin += 1) {
      const freq = bin * binHz;
      if (freq < 50 || freq > 5000) {
        continue;
      }
      const mag = Math.sqrt(re[bin] * re[bin] + im[bin] * im[bin]);
      if (!(mag > 0)) {
        continue;
      }
      const midi = 69 + 12 * Math.log2(freq / 440);
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      // Weight midrange a bit more.
      const weight = freq < 200 ? 0.6 : freq > 2000 ? 0.7 : 1;
      chroma[pc] += mag * weight;
    }
    frames += 1;
  }

  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += chroma[i];
  }
  if (sum > 0) {
    for (let i = 0; i < 12; i += 1) {
      chroma[i] /= sum;
    }
  }
  return chroma;
}

function correlate(chroma, profile, rotate) {
  let score = 0;
  let meanC = 0;
  let meanP = 0;
  for (let i = 0; i < 12; i += 1) {
    meanC += chroma[i];
    meanP += profile[i];
  }
  meanC /= 12;
  meanP /= 12;
  let num = 0;
  let denC = 0;
  let denP = 0;
  for (let i = 0; i < 12; i += 1) {
    const c = chroma[i] - meanC;
    const p = profile[(i - rotate + 12) % 12] - meanP;
    num += c * p;
    denC += c * c;
    denP += p * p;
  }
  const den = Math.sqrt(denC * denP);
  return den > 0 ? num / den : 0;
}

/**
 * @param {AudioBuffer} buffer
 * @param {number} startSample
 * @param {number} endSample
 * @returns {{ label: string, pc: number, major: boolean, score: number, confidence: number, seconds: number } | null}
 */
export function detectKey(buffer, startSample, endSample) {
  if (!buffer) {
    return null;
  }
  const start = Math.max(0, Math.floor(Number(startSample) || 0));
  const end = Math.min(
    buffer.length,
    Math.ceil(Number(endSample) || buffer.length)
  );
  const seconds = (end - start) / buffer.sampleRate;
  if (!(end > start) || seconds < 0.15) {
    return null;
  }

  const mono = mixMono(buffer, start, end);
  // Light peak normalize so quiet slices still analyze.
  let peak = 0;
  for (let i = 0; i < mono.length; i += 1) {
    peak = Math.max(peak, Math.abs(mono[i]));
  }
  if (peak > 1e-6) {
    const g = 0.9 / peak;
    for (let i = 0; i < mono.length; i += 1) {
      mono[i] *= g;
    }
  }

  const chroma = chromaFromMono(mono, buffer.sampleRate);
  let best = null;
  const scores = [];
  for (let pc = 0; pc < 12; pc += 1) {
    const majorScore = correlate(chroma, MAJOR_PROFILE, pc);
    const minorScore = correlate(chroma, MINOR_PROFILE, pc);
    scores.push(majorScore, minorScore);
    if (!best || majorScore > best.score) {
      best = { pc, major: true, score: majorScore };
    }
    if (!best || minorScore > best.score) {
      best = { pc, major: false, score: minorScore };
    }
  }
  scores.sort((a, b) => b - a);
  const confidence = Math.max(
    0,
    Math.min(1, (scores[0] - (scores[1] || 0)) * 2.2)
  );
  return {
    label: `${NOTE_NAMES[best.pc]} ${best.major ? "Major" : "Minor"}`,
    pc: best.pc,
    major: best.major,
    score: best.score,
    confidence,
    seconds,
  };
}

export function formatKeyResult(result) {
  if (!result) {
    return "Could not detect key";
  }
  const pct = Math.round(result.confidence * 100);
  if (result.seconds < 0.5) {
    return `${result.label} · short slice (~${pct}%)`;
  }
  return `${result.label} · ~${pct}%`;
}

/** Shift a detected key by whole semitones (e.g. after playback rate). */
export function transposeKeyResult(result, semitones) {
  if (!result) {
    return null;
  }
  const shift = Math.round(Number(semitones) || 0);
  if (!shift) {
    return { ...result };
  }
  const pc = (((result.pc + shift) % 12) + 12) % 12;
  return {
    ...result,
    pc,
    label: `${NOTE_NAMES[pc]} ${result.major ? "Major" : "Minor"}`,
    sourceLabel: result.label,
    semitones: shift,
  };
}

/** Semitone shift implied by a playback rate (1 = no change). */
export function semitonesFromRate(rate) {
  const value = Number(rate);
  if (!(value > 0) || !Number.isFinite(value)) {
    return 0;
  }
  return Math.round(12 * Math.log2(value));
}
