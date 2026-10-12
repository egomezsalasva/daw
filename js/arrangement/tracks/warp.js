import { view } from "../../shared/constants.js";
import { timelineEl } from "../timeline.js";
import { Transport } from "../transport.js";

export const warpApi = {
  beatWidth() {
    const width = timelineEl.clientWidth;
    return width > 0 ? width / view.beatsVisible : 40;
  },
  naturalBeats(clip) {
    return (clip.duration / (clip.rate || 1)) * (Transport.bpm / 60);
  },
  clipBeats(clip) {
    const points = this.clipWarpPoints(clip);
    return points[points.length - 1].beat - points[0].beat;
  },
  clipWarpPoints(clip) {
    const rate = clip.buffer.sampleRate;
    const startSample = clip.offset * rate;
    const endSample = (clip.offset + clip.duration) * rate;
    const warps = (clip.warps || [])
      .filter(
        (warp) => warp.sample > startSample + 1 && warp.sample < endSample - 1
      )
      .sort((left, right) => left.sample - right.sample);
    const points = [{ sample: startSample, beat: clip.startBeat }];
    warps.forEach((warp) => {
      points.push({ sample: warp.sample, beat: warp.beat });
    });
    const last = points[points.length - 1];
    const tailSec = (endSample - last.sample) / rate;
    const tailBeats = (tailSec / (clip.rate || 1)) * (Transport.bpm / 60);
    points.push({ sample: endSample, beat: last.beat + tailBeats });
    return points;
  },
  sampleAtBeat(clip, beat, points = this.clipWarpPoints(clip)) {
    if (beat <= points[0].beat) {
      return points[0].sample;
    }
    const last = points[points.length - 1];
    if (beat >= last.beat) {
      return last.sample;
    }
    for (let i = 0; i < points.length - 1; i += 1) {
      const from = points[i];
      const to = points[i + 1];
      if (beat <= to.beat) {
        const span = Math.max(0.0001, to.beat - from.beat);
        const t = (beat - from.beat) / span;
        return from.sample + t * (to.sample - from.sample);
      }
    }
    return last.sample;
  },
  beatOfSample(clip, sample, points = this.clipWarpPoints(clip)) {
    if (sample <= points[0].sample) {
      return points[0].beat;
    }
    const last = points[points.length - 1];
    if (sample >= last.sample) {
      return last.beat;
    }
    for (let i = 0; i < points.length - 1; i += 1) {
      const from = points[i];
      const to = points[i + 1];
      if (sample <= to.sample) {
        const span = Math.max(1, to.sample - from.sample);
        const t = (sample - from.sample) / span;
        return from.beat + t * (to.beat - from.beat);
      }
    }
    return last.beat;
  },
  shiftClipWarps(clip, delta) {
    (clip.warps || []).forEach((warp) => {
      warp.beat += delta;
    });
  },
  remapClipWarps(clip, fromStart, fromBeats, toStart, toBeats) {
    const span = Math.max(0.0001, fromBeats);
    (clip.warps || []).forEach((warp) => {
      const t = (warp.beat - fromStart) / span;
      warp.beat = toStart + t * toBeats;
    });
  },
  pruneClipWarps(clip) {
    if (!clip.warps) {
      return;
    }
    const rate = clip.buffer.sampleRate;
    const from = clip.offset * rate;
    const to = (clip.offset + clip.duration) * rate;
    clip.warps = clip.warps.filter(
      (warp) => warp.sample > from + 1 && warp.sample < to - 1
    );
  },
};
