import {
  findTransientCandidates,
  mixMono,
  resolveTransients,
} from "../../../shared/audio.js";
import { Sampler } from "../../../sampler/editor/core.js";
import { Transport } from "../../transport.js";

export const clipsWaveApi = {
  findClip(trackId, clipId) {
    return (
      (this.clips[trackId] || []).find((clip) => clip.id === clipId) || null
    );
  },

  farthestBeat() {
    let maxBeat = Math.max(Transport.position, Transport.loopEnd);
    this.ids.forEach((id) => {
      (this.clips[id] || []).forEach((clip) => {
        maxBeat = Math.max(maxBeat, clip.startBeat + this.clipBeats(clip));
      });
    });
    return maxBeat;
  },

  clipEl(trackId, clipId) {
    const { lane } = this.els(trackId);
    return lane?.querySelector(`.track-clip[data-clip="${clipId}"]`) || null;
  },

  layoutClips() {
    const beatWidth = this.beatWidth();
    this.ids.forEach((id) => {
      const { lane } = this.els(id);
      if (!lane) {
        return;
      }
      lane.querySelectorAll(".track-clip").forEach((el) => {
        const clip = this.findClip(id, el.dataset.clip);
        if (!clip) {
          return;
        }
        el.style.left = `${clip.startBeat * beatWidth}px`;
        el.style.width = `${Math.max(16, this.clipBeats(clip) * beatWidth)}px`;
        el.style.zIndex = String(clip.z || 0);
      });
    });
  },

  redrawClip(trackId, clipId) {
    const clip = this.findClip(trackId, clipId);
    const el = this.clipEl(trackId, clipId);
    const canvas = el?.querySelector("canvas");
    if (clip && canvas) {
      this.drawClipWave(canvas, clip);
    }
  },

  drawClipWave(canvas, clip) {
    // Keep exact warp beats while restoring undo/redo snapshots.
    if (!this.restoring) {
      this.prepareClipTransients(clip);
    }
    const buffer = clip.buffer;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "rgba(232, 93, 76, 0.55)";
    const data = mixMono(buffer);
    const points = this.clipWarpPoints(clip);
    const startBeat = points[0].beat;
    const totalBeats = Math.max(
      0.0001,
      points[points.length - 1].beat - startBeat
    );
    const mid = height / 2;
    for (let x = 0; x < width; x += 1) {
      const fromBeat = startBeat + (x / width) * totalBeats;
      const toBeat = startBeat + ((x + 1) / width) * totalBeats;
      const start = Math.floor(this.sampleAtBeat(clip, fromBeat, points));
      const end = Math.max(
        start + 1,
        Math.floor(this.sampleAtBeat(clip, toBeat, points))
      );
      let max = 0;
      for (let i = start; i < end && i < data.length; i += 1) {
        const value = Math.abs(data[i]);
        if (value > max) {
          max = value;
        }
      }
      const amp = Math.max(1, max * mid);
      ctx.fillRect(x, mid - amp, 1, amp * 2);
    }
    this.drawClipTransients(ctx, clip, width, height, points);
  },

  prepareClipTransients(clip) {
    if (!clip.warps) {
      clip.warps = [];
    }
    if (!clip.buffer) {
      return;
    }
    if (!clip.transientCandidates) {
      clip.transientCandidates = findTransientCandidates(clip.buffer);
    }
    if (clip.transientStep == null) {
      clip.transientStep = 1;
    }
    const auto = resolveTransients(
      clip.transientCandidates,
      clip.transientStep,
      [],
      []
    );
    const rate = clip.buffer.sampleRate;
    const minGap = Math.max(1, Math.floor(rate * 0.01));
    const from = clip.offset * rate;
    const to = (clip.offset + clip.duration) * rate;
    clip.warps = clip.warps.filter((warp) => !warp.auto);
    auto.forEach((sample) => {
      if (sample <= from + minGap || sample >= to - minGap) {
        return;
      }
      if (clip.warps.some((warp) => Math.abs(warp.sample - sample) < minGap)) {
        return;
      }
      clip.warps.push({
        sample,
        beat: this.beatOfSample(clip, sample),
        auto: true,
      });
    });
    clip.warps.sort((left, right) => left.sample - right.sample);
  },

  drawClipTransients(ctx, clip, width, height, points) {
    const warps = clip.warps || [];
    if (warps.length === 0) {
      return;
    }
    const startBeat = points[0].beat;
    const totalBeats = Math.max(
      0.0001,
      points[points.length - 1].beat - startBeat
    );
    const mark = Math.max(2, Math.round(width / 700));
    warps.forEach((warp) => {
      const x = Math.floor(((warp.beat - startBeat) / totalBeats) * width);
      if (x < 0 || x > width) {
        return;
      }
      const dragging =
        this.transientDrag &&
        this.transientDrag.clipId === clip.id &&
        warp.sample === this.transientDrag.sample;
      ctx.fillStyle = dragging ? "#f2e6a8" : "rgba(232, 210, 120, 0.9)";
      ctx.fillRect(x, 0, dragging ? mark + 1 : mark, height);
    });
  },

  clipSampleAtX(clip, el, clientX) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) {
      return 0;
    }
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const points = this.clipWarpPoints(clip);
    const beat =
      points[0].beat +
      ratio * (points[points.length - 1].beat - points[0].beat);
    return Math.round(this.sampleAtBeat(clip, beat, points));
  },

  hitClipTransient(clip, el, clientX) {
    this.prepareClipTransients(clip);
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) {
      return null;
    }
    const points = this.clipWarpPoints(clip);
    const totalBeats = Math.max(
      0.0001,
      points[points.length - 1].beat - points[0].beat
    );
    const x = clientX - rect.left;
    const threshold = 8;
    let best = null;
    let bestDist = threshold;
    (clip.warps || []).forEach((warp) => {
      const markerX = ((warp.beat - points[0].beat) / totalBeats) * rect.width;
      const dist = Math.abs(markerX - x);
      if (dist <= bestDist) {
        best = warp.sample;
        bestDist = dist;
      }
    });
    return best;
  },

  addClipTransient(clip, sample) {
    this.prepareClipTransients(clip);
    const rate = clip.buffer.sampleRate;
    const minGap = Math.max(1, Math.floor(rate * 0.01));
    const from = clip.offset * rate + minGap;
    const to = (clip.offset + clip.duration) * rate - minGap;
    if (sample <= from || sample >= to) {
      return;
    }
    if (
      (clip.warps || []).some((warp) => Math.abs(warp.sample - sample) < minGap)
    ) {
      return;
    }
    this.pushHistory();
    clip.warps.push({
      sample,
      beat: this.beatOfSample(clip, sample),
    });
    clip.warps.sort((left, right) => left.sample - right.sample);
  },

  setSelectedTransientStep(step) {
    const clip = this.selectedClip();
    if (!clip) {
      return false;
    }
    this.prepareClipTransients(clip);
    const next = Math.min(3, Math.max(1, Number(step) || 1));
    if (clip.transientStep === next) {
      return true;
    }
    this.pushHistory();
    clip.transientStep = next;
    this.prepareClipTransients(clip);
    this.redrawClip(this.selected.trackId, this.selected.clipId);
    return true;
  },

  syncTransientSlider() {
    const slider = document.getElementById("sliceSensitivity");
    if (!slider) {
      return;
    }
    const clip = this.selectedClip();
    if (clip) {
      if (!this.restoring) {
        this.prepareClipTransients(clip);
      }
      slider.disabled = false;
      slider.value = String(
        clip.transientStep == null ? 1 : clip.transientStep
      );
      return;
    }
    Sampler.syncSlices();
  },
};
