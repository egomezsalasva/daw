export function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const rate = buffer.sampleRate;
  const frames = buffer.length;
  const blockAlign = channels * 2;
  const dataSize = frames * blockAlign;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  const writeString = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  const channelData = [];
  for (let channel = 0; channel < channels; channel += 1) {
    channelData.push(buffer.getChannelData(channel));
  }
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][i]));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += 2;
    }
  }
  return view.buffer;
}
export function mixMono(buffer) {
  const channels = buffer.numberOfChannels;
  if (channels === 1) {
    return buffer.getChannelData(0);
  }
  const length = buffer.length;
  const mixed = new Float32Array(length);
  for (let channel = 0; channel < channels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      mixed[i] += data[i];
    }
  }
  const scale = 1 / channels;
  for (let i = 0; i < length; i += 1) {
    mixed[i] *= scale;
  }
  return mixed;
}

export function peakVolume(data, start, rate) {
  const end = Math.min(data.length, start + Math.floor(rate * 0.03));
  let peak = 0;
  for (let i = start; i < end; i += 1) {
    const amplitude = Math.abs(data[i]);
    if (amplitude > peak) {
      peak = amplitude;
    }
  }
  return peak;
}

export function findTransientCandidates(buffer) {
  const data = mixMono(buffer);
  const rate = buffer.sampleRate;
  const hop = Math.max(1, Math.floor(rate * 0.005));
  const windowSize = hop * 2;
  const flux = [];
  let previous = 0;
  for (let start = 0; start < data.length; start += hop) {
    const end = Math.min(data.length, start + windowSize);
    let energy = 0;
    let high = 0;
    let last = data[start];
    for (let i = start; i < end; i += 1) {
      const sample = data[i];
      energy += sample * sample;
      const delta = sample - last;
      high += delta * delta;
      last = sample;
    }
    const count = end - start;
    const value =
      Math.sqrt(high / count) * 0.75 + Math.sqrt(energy / count) * 0.25;
    flux.push(Math.max(0, value - previous * 0.6));
    previous = value;
  }

  let peak = 0;
  for (let i = 0; i < flux.length; i += 1) {
    if (flux[i] > peak) {
      peak = flux[i];
    }
  }
  if (peak <= 0) {
    return [];
  }

  const cutoff = peak * 0.15;
  const minGap = Math.ceil((0.08 * rate) / hop);
  const candidates = [];
  let lastHit = -minGap;
  for (let i = 1; i < flux.length; i += 1) {
    const prev = flux[i - 1];
    const next = i + 1 < flux.length ? flux[i + 1] : 0;
    if (
      flux[i] >= cutoff &&
      flux[i] >= prev &&
      flux[i] >= next &&
      i - lastHit >= minGap
    ) {
      const sample = Math.min(data.length - 1, i * hop);
      candidates.push({
        sample,
        volume: peakVolume(data, sample, rate),
      });
      lastHit = i;
    }
  }
  return candidates;
}

export function volumeTiers(candidates) {
  const volumes = candidates.map((entry) => entry.volume).sort((a, b) => b - a);
  const tiers = [];
  for (let i = 0; i < volumes.length; i += 1) {
    const volume = volumes[i];
    const last = tiers[tiers.length - 1];
    if (last === undefined || (last - volume) / last > 0.1) {
      tiers.push(volume);
    }
  }
  return tiers;
}

export function filterTransients(candidates, step) {
  if (step <= 1 || candidates.length === 0) {
    return [0];
  }
  const tiers = volumeTiers(candidates);
  const cutoff = tiers[Math.min(step, tiers.length) - 1];
  const slices = [0];
  for (let i = 0; i < candidates.length; i += 1) {
    if (candidates[i].volume >= cutoff) {
      slices.push(candidates[i].sample);
    }
  }
  return slices;
}

export function resolveTransients(candidates, step, manual, suppressed) {
  const skipped = new Set(suppressed || []);
  const starts = new Set();
  filterTransients(candidates, step).forEach((sample) => {
    if (!skipped.has(sample)) {
      starts.add(sample);
    }
  });
  (manual || []).forEach((sample) => starts.add(sample));
  return [...starts].sort((left, right) => left - right);
}

/**
 * Bake a playback-rate change into a new buffer (tempo retarget).
 * playRate > 1 shortens the clip (higher BPM).
 */
export async function resampleBuffer(buffer, playRate) {
  const rate = Number(playRate);
  if (!buffer || !Number.isFinite(rate) || rate <= 0) {
    return buffer;
  }
  if (Math.abs(rate - 1) < 0.0001) {
    return buffer;
  }
  const clamped = Math.min(4, Math.max(0.25, rate));
  const length = Math.max(1, Math.floor(buffer.length / clamped));
  const offline = new OfflineAudioContext(
    Math.max(1, buffer.numberOfChannels || 1),
    length,
    buffer.sampleRate
  );
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = clamped;
  source.connect(offline.destination);
  source.start(0);
  return offline.startRendering();
}
