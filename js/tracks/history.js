import { Transport } from "../transport.js";

const MAX_DEPTH = 50;

export const historyApi = {
  undoStack: [],
  redoStack: [],
  pending: null,
  restoring: false,

  snapshotArrangement() {
    const buffers = new Map();
    const clips = {};
    this.ids.forEach((id) => {
      clips[id] = (this.clips[id] || []).map((clip) => {
        buffers.set(clip.id, clip.buffer);
        return {
          id: clip.id,
          startBeat: clip.startBeat,
          offset: clip.offset,
          duration: clip.duration,
          rate: clip.rate || 1,
          z: clip.z || 0,
          warps: (clip.warps || []).map((warp) => ({ ...warp })),
          transientStep: clip.transientStep == null ? 1 : clip.transientStep,
        };
      });
    });
    return {
      clips,
      buffers,
      nextClip: this.nextClip,
      muted: { ...this.muted },
      volumeDb: { ...this.volumeDb },
      selected: this.selected
        ? { trackId: this.selected.trackId, clipId: this.selected.clipId }
        : null,
      selectedClipIds: this.selectedClipIds.slice(),
    };
  },

  beginHistory() {
    if (this.restoring) {
      return;
    }
    this.pending = this.snapshotArrangement();
  },

  commitHistory() {
    if (this.restoring || !this.pending) {
      this.pending = null;
      return;
    }
    this.undoStack.push(this.pending);
    if (this.undoStack.length > MAX_DEPTH) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.pending = null;
  },

  cancelHistory() {
    this.pending = null;
  },

  /** Find a clip entry inside a snapshot. */
  clipEntryInSnap(snap, clipId) {
    if (!snap) {
      return null;
    }
    const id = String(clipId);
    for (const trackId of Object.keys(snap.clips || {})) {
      const entry = (snap.clips[trackId] || []).find(
        (clip) => String(clip.id) === id
      );
      if (entry) {
        return { trackId: String(trackId), entry };
      }
    }
    return null;
  },

  findClipTrackId(clipId) {
    const id = String(clipId);
    return (
      this.ids.find((trackId) =>
        (this.clips[trackId] || []).some((clip) => String(clip.id) === id)
      ) || null
    );
  },

  /**
   * Revert one clip to the pending snapshot without remounting the arrangement
   * (used when a drag didn't count as a move).
   */
  revertPendingClip(clipId) {
    const snap = this.pending;
    this.pending = null;
    if (!snap) {
      return;
    }
    const found = this.clipEntryInSnap(snap, clipId);
    if (!found) {
      return;
    }
    const { trackId: originTrack, entry } = found;
    let currentTrack = this.findClipTrackId(clipId);
    let clip = (currentTrack && this.findClip(currentTrack, clipId)) || null;
    if (!clip) {
      return;
    }
    if (currentTrack !== originTrack) {
      const list = this.clips[currentTrack];
      const index = list.findIndex((item) => item.id === clipId);
      if (index !== -1) {
        const [moved] = list.splice(index, 1);
        this.clips[originTrack].push(moved);
        const el = this.clipEl(currentTrack, clipId);
        if (el) {
          this.els(originTrack).lane?.append(el);
        }
        clip = moved;
        currentTrack = originTrack;
      }
    }
    clip.startBeat = entry.startBeat;
    clip.offset = entry.offset;
    clip.duration = entry.duration;
    clip.rate = entry.rate || 1;
    clip.z = entry.z || 0;
    clip.warps = (entry.warps || []).map((warp) => ({ ...warp }));
    clip.transientStep = entry.transientStep == null ? 1 : entry.transientStep;
    this.layoutClips();
    this.redrawClip(originTrack, clipId);
  },

  pushHistory() {
    if (this.restoring) {
      return;
    }
    this.beginHistory();
    this.commitHistory();
  },

  clearClipDom() {
    this.ids.forEach((id) => {
      const { lane } = this.els(id);
      lane?.querySelectorAll(".track-clip").forEach((el) => el.remove());
      this.clips[id] = [];
    });
  },

  restoreArrangement(snap) {
    this.restoring = true;
    try {
      this.stopPlayback?.();
      this.clearClipDom();
      this.nextClip = snap.nextClip;
      this.muted = { ...snap.muted };
      this.volumeDb = {};
      this.ids.forEach((id) => {
        if (Number.isFinite(snap.volumeDb?.[id])) {
          this.volumeDb[id] = this.clampVolumeDb(snap.volumeDb[id]);
        } else if (Number.isFinite(snap.volume?.[id])) {
          // Legacy linear gain (0…1.5) → dB
          const gain = snap.volume[id];
          this.volumeDb[id] =
            gain <= 0 ? -12 : this.clampVolumeDb(20 * Math.log10(gain));
        } else {
          this.volumeDb[id] = 0;
        }
        this.syncMuteUi?.(id);
        this.syncVolumeUi?.(id);
      });

      Object.entries(snap.clips).forEach(([trackId, list]) => {
        if (!this.ids.includes(String(trackId))) {
          return;
        }
        const laneId = String(trackId);
        list.forEach((entry) => {
          const buffer = snap.buffers.get(entry.id);
          if (!buffer) {
            return;
          }
          const clip = {
            id: entry.id,
            buffer,
            startBeat: entry.startBeat,
            offset: entry.offset,
            duration: entry.duration,
            rate: entry.rate || 1,
            z: entry.z || 0,
            // Exact warp beats from the snapshot — do not regenerate here.
            warps: (entry.warps || []).map((warp) => ({ ...warp })),
            transientStep:
              entry.transientStep == null ? 1 : entry.transientStep,
            transientCandidates: null,
          };
          this.clips[laneId].push(clip);
          this.mountClipEl(laneId, clip);
        });
      });

      this.layoutClips();
      this.ids.forEach((id) => {
        (this.clips[id] || []).forEach((clip) => {
          this.redrawClip(id, clip.id);
        });
      });

      if (
        snap.selected &&
        this.findClip(snap.selected.trackId, snap.selected.clipId)
      ) {
        this.selectClip(snap.selected.trackId, snap.selected.clipId);
        const ids = (snap.selectedClipIds || [snap.selected.clipId])
          .map(String)
          .filter((id) => this.findClip(snap.selected.trackId, id));
        if (ids.length > 0) {
          this.selectedClipIds = ids;
          this.syncClipSelectionUi();
        }
      } else {
        this.selectClip(null);
      }
      if (Transport.state === "playing") {
        this.startPlayback();
      }
    } finally {
      this.restoring = false;
    }
  },

  undo() {
    if (this.undoStack.length === 0 || this.restoring) {
      return false;
    }
    this.redoStack.push(this.snapshotArrangement());
    const snap = this.undoStack.pop();
    this.restoreArrangement(snap);
    return true;
  },

  redo() {
    if (this.redoStack.length === 0 || this.restoring) {
      return false;
    }
    this.undoStack.push(this.snapshotArrangement());
    const snap = this.redoStack.pop();
    this.restoreArrangement(snap);
    return true;
  },
};
