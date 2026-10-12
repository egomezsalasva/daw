import { Sampler } from "../../../sampler/editor/core.js";
import { Transport } from "../../transport.js";
import { subtractRanges } from "./util.js";

export const recordPlaybackApi = {
  startPlayback() {
    this.stopPlayback();
    const ctx = Sampler.context();
    // Don't depend on Samplette (or anything else) having unlocked audio first.
    if (ctx.state !== "running") {
      void ctx.resume();
    }
    const bpm = Transport.bpm;
    const beatNow = Transport.position;
    const loopEnd = Transport.loop ? Transport.loopEnd : Infinity;
    const now = ctx.currentTime;
    this.ids.forEach((id) => {
      if (this.muted[id]) {
        return;
      }
      const gain = ctx.createGain();
      gain.gain.value = this.volumeGain(id);
      gain.connect(ctx.destination);
      this.trackGains[id] = gain;
      const fx = this.buildFxGraph?.(id, ctx) || null;
      if (fx) {
        fx.output.connect(gain);
        this.trackFxGraphs[id] = fx;
      }
      const dest = fx ? fx.input : gain;
      const trackClips = this.clips[id] || [];
      trackClips.forEach((clip) => {
        this.scheduleClipPlayback(clip, trackClips, {
          ctx,
          bpm,
          beatNow,
          loopEnd,
          now,
          dest,
        });
      });
    });
  },

  /**
   * Beat ranges where this clip is audible: higher-z (or same-z, later id)
   * clips mute whatever sits under them.
   */
  audibleBeatRanges(clip, trackClips) {
    const z = clip.z || 0;
    let ranges = [
      {
        start: clip.startBeat,
        end: clip.startBeat + this.clipBeats(clip),
      },
    ];
    trackClips.forEach((other) => {
      if (other.id === clip.id) {
        return;
      }
      const otherZ = other.z || 0;
      const covers =
        otherZ > z || (otherZ === z && String(other.id) > String(clip.id));
      if (!covers) {
        return;
      }
      const start = other.startBeat;
      const end = start + this.clipBeats(other);
      ranges = subtractRanges(ranges, start, end);
    });
    return ranges;
  },

  scheduleClipPlayback(
    clip,
    trackClips,
    { ctx, bpm, beatNow, loopEnd, now, dest, collect = true }
  ) {
    const points = this.clipWarpPoints(clip);
    const sr = clip.buffer.sampleRate;
    const audible = this.audibleBeatRanges(clip, trackClips);
    const output = dest || ctx.destination;
    if (audible.length === 0) {
      return;
    }
    for (let i = 0; i < points.length - 1; i += 1) {
      const from = points[i];
      const to = points[i + 1];
      audible.forEach((range) => {
        const start = Math.max(from.beat, range.start);
        const end = Math.min(to.beat, range.end, loopEnd);
        if (end <= start || beatNow >= end || start >= loopEnd) {
          return;
        }
        const sampleStart = this.sampleAtBeat(clip, start, points);
        const sampleEnd = this.sampleAtBeat(clip, end, points);
        const srcStart = sampleStart / sr;
        const srcDur = Math.max(0.001, (sampleEnd - sampleStart) / sr);
        const dstDur = Math.max(0.001, (end - start) * (60 / bpm));
        const playRate = srcDur / dstDur;
        const source = ctx.createBufferSource();
        source.buffer = clip.buffer;
        source.playbackRate.value = playRate;
        source.connect(output);
        if (beatNow <= start) {
          source.start(now + ((start - beatNow) * 60) / bpm, srcStart, srcDur);
        } else {
          const t = (beatNow - start) / Math.max(0.0001, end - start);
          const into = t * srcDur;
          source.start(now, srcStart + into, srcDur - into);
        }
        if (collect) {
          this.playSources.push(source);
        }
      });
    }
  },

  stopPlayback() {
    this.playSources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    });
    this.playSources = [];
    Object.values(this.trackFxGraphs || {}).forEach((graph) => {
      try {
        graph.dispose?.();
      } catch {
        // Already disposed.
      }
    });
    this.trackFxGraphs = {};
    Object.values(this.trackGains).forEach((gain) => {
      try {
        gain.disconnect();
      } catch {
        // Already disconnected.
      }
    });
    this.trackGains = {};
  },
};
