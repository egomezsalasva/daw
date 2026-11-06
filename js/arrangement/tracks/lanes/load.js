import { Sampler } from "../../../sampler/editor/core.js";

export const lanesLoadApi = {
  async loadSong(data) {
    const tracks = data?.tracks;
    if (!tracks || !Array.isArray(tracks.ids) || tracks.ids.length === 0) {
      return;
    }

    if (this.recording) {
      this.stopRecord();
    }
    this.stopPlayback();
    this.selectClip(null);
    this.undoStack = [];
    this.redoStack = [];
    this.pending = null;

    this.clearTracksDom();
    this.ids = [];
    this.clips = {};
    this.heights = {};
    this.muted = {};
    this.volumeDb = {};
    this.inputMode = {};
    this.fxChains = {};
    this.trackGains = {};

    this.nextId = Math.max(1, Number(tracks.nextId) || 1);
    this.nextClip = Math.max(1, Number(tracks.nextClip) || 1);
    this.listWidth = Math.max(
      96,
      Math.min(320, Number(tracks.listWidth) || 180)
    );
    this.applyListWidth?.();

    const clipWavs = data.clipWavs || {};
    const reportedMissing = new Set(
      (Array.isArray(data.missingClipIds) ? data.missingClipIds : []).map(
        String
      )
    );
    const buffers = {};
    const decodeFailed = [];
    const ctx = Sampler.context();
    await ctx.resume();
    for (const [clipId, wav] of Object.entries(clipWavs)) {
      try {
        const bytes = wav.buffer.slice(
          wav.byteOffset,
          wav.byteOffset + wav.byteLength
        );
        buffers[String(clipId)] = await ctx.decodeAudioData(bytes.slice(0));
      } catch {
        decodeFailed.push(String(clipId));
      }
    }

    const ids = tracks.ids.map(String).slice(0, 16);
    ids.forEach((id, index) => {
      this.inputMode[id] =
        tracks.inputMode?.[id] === "audio" ? "audio" : "sampler";
      this.setFxChain?.(id, tracks.fxChains?.[id] || []);
      this.mountTrack(id, `Track ${index + 1}`);
      this.heights[id] = Math.max(40, Number(tracks.heights?.[id]) || 80);
      this.volumeDb[id] = this.clampVolumeDb(
        Number.isFinite(tracks.volumeDb?.[id]) ? tracks.volumeDb[id] : 0
      );
      this.muted[id] = Boolean(tracks.muted?.[id]);
      this.clips[id] = [];
      this.applyHeight(id);
      this.syncMuteUi(id);
      this.syncVolumeUi(id);
    });

    const missingClipIds = [];
    ids.forEach((trackId) => {
      (tracks.clips?.[trackId] || []).forEach((entry) => {
        const clipId = String(entry.id);
        const buffer = buffers[clipId];
        if (!buffer) {
          missingClipIds.push(clipId);
          return;
        }
        const clip = {
          id: clipId,
          buffer,
          startBeat: Math.max(0, Number(entry.startBeat) || 0),
          offset: Math.max(0, Number(entry.offset) || 0),
          duration: Math.max(0.05, Number(entry.duration) || buffer.duration),
          rate: Number(entry.rate) > 0 ? Number(entry.rate) : 1,
          z: Number.isFinite(entry.z) ? Number(entry.z) : 0,
          warps: Array.isArray(entry.warps)
            ? entry.warps.map((warp) => ({ ...warp }))
            : [],
          transientStep:
            entry.transientStep == null ? 1 : Number(entry.transientStep) || 1,
          transientCandidates: null,
        };
        this.prepareClipTransients(clip);
        this.clips[trackId].push(clip);
        this.mountClipEl(trackId, clip);
      });
    });

    const active =
      tracks.activeId && this.ids.includes(String(tracks.activeId))
        ? String(tracks.activeId)
        : this.ids[0];
    this.setActive(active);
    this.layoutClips();
    this.ids.forEach((id) => {
      (this.clips[id] || []).forEach((clip) => {
        this.redrawClip(id, clip.id);
      });
    });

    const allMissing = [
      ...new Set([...reportedMissing, ...decodeFailed, ...missingClipIds]),
    ];
    return { missingClipIds: allMissing };
  },
};
