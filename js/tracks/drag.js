import { syncPlayhead } from "../timeline.js";
import { Transport } from "../transport.js";

export const dragApi = {
  laneAt(clientY) {
    return (
      this.ids.find((id) => {
        const { lane } = this.els(id);
        if (!lane) {
          return false;
        }
        const rect = lane.getBoundingClientRect();
        return clientY >= rect.top && clientY <= rect.bottom;
      }) || null
    );
  },
  startClipDrag(event, trackId, clipId) {
    if (
      event.button !== 0 ||
      event.target.closest(".track-clip-remove, .track-clip-front")
    ) {
      return;
    }
    const clip = this.findClip(trackId, clipId);
    if (!clip) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.selectClip(trackId, clipId);
    const el = this.clipEl(trackId, clipId);
    const marker = el ? this.hitClipTransient(clip, el, event.clientX) : null;
    if (marker !== null && !event.target.closest(".track-clip-trim")) {
      this.beginHistory();
      el.setPointerCapture(event.pointerId);
      el.classList.add("is-dragging");
      document.body.classList.add("is-dragging-clip-marker");
      const warp = (clip.warps || []).find((entry) => entry.sample === marker);
      const points = this.clipWarpPoints(clip);
      const index = points.findIndex((point) => point.sample === marker);
      this.transientDrag = {
        trackId,
        clipId,
        pointerId: event.pointerId,
        sample: marker,
        minBeat: (index > 0 ? points[index - 1].beat : clip.startBeat) + 0.125,
        startBeat: warp ? warp.beat : this.beatOfSample(clip, marker),
        moved: false,
      };
      return;
    }
    const edge = event.target.closest(".track-clip-trim");
    const type = edge
      ? edge.classList.contains("is-left")
        ? "left"
        : "right"
      : "move";
    this.beginHistory();
    el?.setPointerCapture(event.pointerId);
    el?.classList.add("is-dragging");
    document.body.classList.add("is-dragging-clip");
    this.clipDrag = {
      type,
      stretch: event.shiftKey && type !== "move",
      trackId,
      clipId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startBeat: clip.startBeat,
      offset: clip.offset,
      duration: clip.duration,
      rate: clip.rate || 1,
      outBeats: this.clipBeats(clip),
      warps: (clip.warps || []).map((warp) => ({ ...warp })),
      moved: false,
    };
  },
  moveClipDrag(event) {
    if (
      this.transientDrag &&
      event.pointerId === this.transientDrag.pointerId
    ) {
      const drag = this.transientDrag;
      const clip = this.findClip(drag.trackId, drag.clipId);
      if (!clip) {
        return;
      }
      const warp = (clip.warps || []).find(
        (entry) => entry.sample === drag.sample
      );
      if (!warp) {
        return;
      }
      const nextBeat = Math.max(
        drag.minBeat,
        this.snapBeat(this.beatAtClientX(event.clientX))
      );
      const delta = nextBeat - warp.beat;
      if (Math.abs(delta) < 0.0001) {
        return;
      }
      drag.moved = true;
      warp.auto = false;
      (clip.warps || []).forEach((entry) => {
        if (entry.sample >= warp.sample) {
          entry.beat += delta;
        }
      });
      this.layoutClips();
      this.redrawClip(drag.trackId, drag.clipId);
      return;
    }
    const drag = this.clipDrag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    const clip = this.findClip(drag.trackId, drag.clipId);
    if (!clip) {
      return;
    }
    const deltaBeats = (event.clientX - drag.startX) / this.beatWidth();
    if (Math.abs(event.clientX - drag.startX) > 2) {
      drag.moved = true;
    }
    const minDur = 0.05;
    const minRate = 0.25;
    const maxRate = 8;
    const bpm = Transport.bpm;
    const deltaSec = deltaBeats * (60 / bpm);
    if (drag.type === "move") {
      const nextStart = Math.max(0, drag.startBeat + deltaBeats);
      if (Math.abs(nextStart - clip.startBeat) > 0.0001) {
        drag.moved = true;
      }
      clip.startBeat = nextStart;
      clip.warps = drag.warps.map((warp) => ({
        ...warp,
        beat: warp.beat + (nextStart - drag.startBeat),
      }));
      const nextTrack = this.laneAt(event.clientY);
      if (nextTrack && nextTrack !== drag.trackId) {
        const list = this.clips[drag.trackId];
        const index = list.findIndex((entry) => entry.id === drag.clipId);
        if (index !== -1) {
          const [moved] = list.splice(index, 1);
          this.clips[nextTrack].push(moved);
          this.els(nextTrack).lane.append(
            this.clipEl(drag.trackId, drag.clipId)
          );
          drag.trackId = nextTrack;
          drag.moved = true;
          this.selectClip(nextTrack, drag.clipId);
        }
      }
    } else if (drag.stretch) {
      const startOut = drag.duration / drag.rate;
      if (drag.type === "right") {
        const nextOut = Math.max(minDur, startOut + deltaSec);
        clip.rate = Math.min(
          maxRate,
          Math.max(minRate, drag.duration / nextOut)
        );
        clip.offset = drag.offset;
        clip.duration = drag.duration;
        clip.startBeat = drag.startBeat;
      } else {
        const rightBeat = drag.startBeat + startOut * (bpm / 60);
        const nextStart = Math.max(0, drag.startBeat + deltaBeats);
        const nextOut = Math.max(minDur, ((rightBeat - nextStart) * 60) / bpm);
        clip.rate = Math.min(
          maxRate,
          Math.max(minRate, drag.duration / nextOut)
        );
        clip.offset = drag.offset;
        clip.duration = drag.duration;
        clip.startBeat = rightBeat - (clip.duration / clip.rate) * (bpm / 60);
      }
    } else if (drag.type === "left") {
      const maxOffset = drag.offset + drag.duration - minDur;
      clip.offset = Math.min(maxOffset, Math.max(0, drag.offset + deltaSec));
      const trimmed = clip.offset - drag.offset;
      clip.duration = drag.duration - trimmed;
      clip.startBeat =
        drag.startBeat + (trimmed / (clip.rate || 1)) * (bpm / 60);
    } else {
      clip.duration = Math.min(
        clip.buffer.duration - clip.offset,
        Math.max(minDur, drag.duration + deltaSec)
      );
    }
    if (drag.stretch) {
      this.remapClipWarps(
        clip,
        drag.startBeat,
        drag.outBeats,
        clip.startBeat,
        this.naturalBeats(clip)
      );
    }
    this.pruneClipWarps(clip);
    this.layoutClips();
    if (drag.type !== "move") {
      this.redrawClip(drag.trackId, drag.clipId);
    }
  },
  endClipDrag(event) {
    if (
      this.transientDrag &&
      event.pointerId === this.transientDrag.pointerId
    ) {
      const drag = this.transientDrag;
      const el = this.clipEl(drag.trackId, drag.clipId);
      if (el?.hasPointerCapture(event.pointerId)) {
        el.releasePointerCapture(event.pointerId);
      }
      el?.classList.remove("is-dragging", "is-over-marker");
      document.body.classList.remove("is-dragging-clip-marker");
      const markerMoved = drag.moved;
      const markerTrack = drag.trackId;
      const markerClip = drag.clipId;
      this.transientDrag = null;
      if (markerMoved) {
        this.commitHistory();
        this.layoutClips();
        this.redrawClip(markerTrack, markerClip);
      } else {
        this.revertPendingClip(markerClip);
      }
      if (markerMoved && Transport.state === "playing") {
        this.startPlayback();
      }
      syncPlayhead();
      return;
    }
    const drag = this.clipDrag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    const el = this.clipEl(drag.trackId, drag.clipId);
    if (el?.hasPointerCapture(event.pointerId)) {
      el.releasePointerCapture(event.pointerId);
    }
    el?.classList.remove("is-dragging");
    document.body.classList.remove("is-dragging-clip");
    const moved = drag.moved;
    const trackId = drag.trackId;
    const clipId = drag.clipId;
    this.clipDrag = null;
    if (moved) {
      this.commitHistory();
      this.layoutClips();
      this.redrawClip(trackId, clipId);
    } else {
      this.revertPendingClip(clipId);
    }
    if (moved && Transport.state === "playing") {
      this.startPlayback();
    }
    syncPlayhead();
  },
};
