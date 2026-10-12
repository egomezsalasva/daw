import { Sampler } from "../../../sampler/editor/core.js";

export function mergePcmChunks(chunks, sampleRate) {
  let total = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    total += chunks[i].length;
  }
  if (total < 1) {
    return null;
  }
  const buffer = Sampler.context().createBuffer(1, total, sampleRate);
  const data = buffer.getChannelData(0);
  let offset = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    data.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return buffer;
}

/** Subtract [cutStart, cutEnd) from a list of beat ranges. */
export function subtractRanges(ranges, cutStart, cutEnd) {
  const next = [];
  ranges.forEach((range) => {
    if (cutEnd <= range.start || cutStart >= range.end) {
      next.push(range);
      return;
    }
    if (cutStart > range.start) {
      next.push({ start: range.start, end: cutStart });
    }
    if (cutEnd < range.end) {
      next.push({ start: cutEnd, end: range.end });
    }
  });
  return next.filter((range) => range.end - range.start > 1e-6);
}
