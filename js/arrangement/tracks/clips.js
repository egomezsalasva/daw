import {
  findTransientCandidates,
  mixMono,
  resolveTransients,
} from "../../shared/audio.js";
import {
  detectKey,
  formatKeyResult,
  semitonesFromRate,
  transposeKeyResult,
} from "../../shared/key-detect.js";
import { Sampler } from "../../sampler/editor/core.js";
import { syncPlayhead, timelineEl } from "../timeline.js";
import { Transport } from "../transport.js";

export const clipsApi = {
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
  selectedClip() {
    if (!this.selected) {
      return null;
    }
    return this.findClip(this.selected.trackId, this.selected.clipId);
  },
  beatAtClientX(clientX) {
    const rect = timelineEl.getBoundingClientRect();
    return (timelineEl.scrollLeft + (clientX - rect.left)) / this.beatWidth();
  },
  snapBeat(beat) {
    const value = Number(beat);
    if (!Number.isFinite(value)) {
      return 0;
    }
    if (!this.snapEnabled) {
      return value;
    }
    const grid = Number(this.snapGrid);
    const step = Number.isFinite(grid) && grid > 0 ? grid : 0.5;
    return Math.round(value / step) * step;
  },

  toggleSnap() {
    this.snapEnabled = !this.snapEnabled;
    const button = document.getElementById("snapToggle");
    if (button) {
      button.classList.toggle("is-active", this.snapEnabled);
      button.setAttribute("aria-pressed", this.snapEnabled ? "true" : "false");
    }
    this.syncSnapUi();
  },

  setSnapGrid(value) {
    const next = Number(value);
    if (!Number.isFinite(next) || next <= 0) {
      return;
    }
    this.snapGrid = next;
    this.syncSnapUi();
  },

  syncSnapUi() {
    const button = document.getElementById("snapToggle");
    const select = document.getElementById("snapGrid");
    if (button) {
      button.classList.toggle("is-active", this.snapEnabled);
      button.setAttribute("aria-pressed", this.snapEnabled ? "true" : "false");
    }
    if (select) {
      const value = String(this.snapGrid);
      if (select.value !== value) {
        select.value = value;
      }
      // Grid size is always available; snap toggle only affects magnetizing.
      select.disabled = false;
    }
    // Refresh lane grid lines for the selected subdivision.
    syncPlayhead();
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
  mountClipEl(trackId, clip) {
    const { lane, header } = this.els(trackId);
    if (!lane) {
      return null;
    }
    if (header?.classList.contains("is-folded")) {
      this.toggleFold(trackId);
    }
    const id = clip.id;
    const el = document.createElement("div");
    el.className = "track-clip";
    el.dataset.clip = id;
    const canvas = document.createElement("canvas");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "track-clip-remove";
    remove.setAttribute("aria-label", "Delete clip");
    remove.textContent = "×";
    remove.addEventListener("click", (event) => {
      event.stopPropagation();
      const current = el.closest(".track-lane")?.dataset.track;
      if (!current) {
        return;
      }
      const inMulti =
        this.selected?.trackId === String(current) &&
        this.selectedClipIds.map(String).includes(String(id));
      if (!inMulti) {
        this.selectClip(current, id);
      }
      this.removeSelected();
    });
    const left = document.createElement("span");
    left.className = "track-clip-trim is-left";
    const right = document.createElement("span");
    right.className = "track-clip-trim is-right";
    el.append(canvas, left, right, remove);
    el.addEventListener("pointerdown", (event) => {
      const current = el.closest(".track-lane")?.dataset.track;
      if (current) {
        this.startClipDrag(event, current, id);
      }
    });
    el.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const current = el.closest(".track-lane")?.dataset.track;
      if (current) {
        this.showClipMenu(event, current, id);
      }
    });
    el.addEventListener("dblclick", (event) => {
      if (event.target.closest(".track-clip-remove, .track-clip-trim")) {
        return;
      }
      const current = el.closest(".track-lane")?.dataset.track;
      const currentClip = current ? this.findClip(current, id) : null;
      if (!currentClip) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.addClipTransient(
        currentClip,
        this.clipSampleAtX(currentClip, el, event.clientX)
      );
      this.redrawClip(current, id);
    });
    el.addEventListener("pointermove", (event) => {
      if (this.clipDrag || this.transientDrag) {
        return;
      }
      const current = el.closest(".track-lane")?.dataset.track;
      const currentClip = current ? this.findClip(current, id) : null;
      el.classList.toggle(
        "is-over-marker",
        Boolean(
          currentClip &&
          this.hitClipTransient(currentClip, el, event.clientX) !== null
        )
      );
    });
    el.addEventListener("pointerleave", () => {
      if (!this.transientDrag) {
        el.classList.remove("is-over-marker");
      }
    });
    lane.append(el);
    return el;
  },
  ensureClipMenu() {
    if (this.clipMenu) {
      return this.clipMenu;
    }
    const menu = document.createElement("div");
    menu.className = "track-clip-menu";
    menu.hidden = true;
    menu.setAttribute("role", "menu");
    const front = document.createElement("button");
    front.type = "button";
    front.setAttribute("role", "menuitem");
    front.dataset.action = "front";
    front.textContent = "Bring to front";
    const back = document.createElement("button");
    back.type = "button";
    back.setAttribute("role", "menuitem");
    back.dataset.action = "back";
    back.textContent = "Send to back";
    const keyBtn = document.createElement("button");
    keyBtn.type = "button";
    keyBtn.setAttribute("role", "menuitem");
    keyBtn.dataset.action = "detect-key";
    keyBtn.textContent = "Detect key";
    menu.append(front, back, keyBtn);
    menu.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) {
        return;
      }
      const trackId = menu.dataset.track;
      const clipId = menu.dataset.clip;
      if (!trackId || !clipId) {
        this.hideClipMenu();
        return;
      }
      if (button.dataset.action === "detect-key") {
        this.detectClipKey(trackId, clipId);
        return;
      }
      this.hideClipMenu();
      if (button.dataset.action === "front") {
        this.bringClipToFront(trackId, clipId);
      } else if (button.dataset.action === "back") {
        this.sendClipToBack(trackId, clipId);
      }
    });
    document.body.append(menu);
    this.clipMenu = menu;
    if (!this.clipMenuBound) {
      this.clipMenuBound = true;
      window.addEventListener(
        "pointerdown",
        (event) => {
          if (!this.clipMenu || this.clipMenu.hidden) {
            return;
          }
          if (event.target.closest(".track-clip-menu")) {
            return;
          }
          this.hideClipMenu();
        },
        true
      );
      window.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          this.hideClipMenu();
        }
      });
      window.addEventListener("scroll", () => this.hideClipMenu(), true);
      window.addEventListener("blur", () => this.hideClipMenu());
    }
    return menu;
  },
  showClipMenu(event, trackId, clipId) {
    this.selectClip(trackId, clipId);
    const menu = this.ensureClipMenu();
    menu.dataset.track = String(trackId);
    menu.dataset.clip = String(clipId);
    const keyButton = menu.querySelector('[data-action="detect-key"]');
    if (keyButton) {
      const clip = this.findClip(trackId, clipId);
      const cached = clip?.detectedKey || null;
      keyButton.disabled = false;
      keyButton.textContent = cached ? `Key: ${cached}` : "Detect key";
      keyButton.title = clip?.detectedKeyDetail || "";
    }
    menu.hidden = false;
    menu.style.left = "0px";
    menu.style.top = "0px";
    const pad = 8;
    const rect = menu.getBoundingClientRect();
    const x = Math.min(event.clientX, window.innerWidth - rect.width - pad);
    const y = Math.min(event.clientY, window.innerHeight - rect.height - pad);
    menu.style.left = `${Math.max(pad, x)}px`;
    menu.style.top = `${Math.max(pad, y)}px`;
  },
  hideClipMenu() {
    if (this.clipMenu) {
      this.clipMenu.hidden = true;
    }
  },
  /** Average playback rate of the clip as heard on the timeline. */
  clipPlaybackRate(clip) {
    if (!clip?.buffer) {
      return 1;
    }
    const srcSec = Math.max(0.001, Number(clip.duration) || 0);
    const beats = Math.max(0.001, this.clipBeats(clip));
    const destSec = beats * (60 / Math.max(1, Transport.bpm));
    const rate = srcSec / destSec;
    return Number.isFinite(rate) && rate > 0 ? rate : clip.rate || 1;
  },

  detectClipKey(trackId, clipId) {
    const clip = this.findClip(trackId, clipId);
    const menu = this.clipMenu;
    const keyButton = menu?.querySelector('[data-action="detect-key"]');
    if (!clip?.buffer) {
      if (keyButton) {
        keyButton.textContent = "No audio";
      }
      window.setTimeout(() => this.hideClipMenu(), 700);
      return;
    }
    if (keyButton) {
      keyButton.textContent = "Detecting…";
      keyButton.disabled = true;
    }
    window.setTimeout(() => {
      const sampleRate = clip.buffer.sampleRate;
      const start = Math.max(
        0,
        Math.floor((Number(clip.offset) || 0) * sampleRate)
      );
      const end = Math.min(
        clip.buffer.length,
        Math.ceil(
          (Number(clip.offset) || 0) * sampleRate +
            Math.max(0, Number(clip.duration) || 0) * sampleRate
        )
      );
      const source = detectKey(clip.buffer, start, end);
      const playRate = this.clipPlaybackRate(clip);
      const shift = semitonesFromRate(playRate);
      const result = transposeKeyResult(source, shift);
      let detail = formatKeyResult(result);
      if (result?.sourceLabel && shift) {
        detail = `${result.label} · from ${result.sourceLabel} @ ×${playRate.toFixed(2)}`;
      }
      if (result?.label) {
        clip.detectedKey = result.label;
        clip.detectedKeyDetail = detail;
      }
      if (keyButton) {
        keyButton.disabled = false;
        keyButton.textContent = result?.label
          ? `Key: ${result.label}`
          : "Detect key";
        keyButton.title = detail;
      }
      const el = this.clipEl(trackId, clipId);
      if (el && result?.label) {
        el.title = detail;
      }
      window.setTimeout(() => this.hideClipMenu(), result?.label ? 1000 : 0);
    }, 0);
  },
  nextClipZ(trackId) {
    let max = 0;
    (this.clips[trackId] || []).forEach((clip) => {
      max = Math.max(max, clip.z || 0);
    });
    return max + 1;
  },
  lowestClipZ(trackId) {
    const list = this.clips[trackId] || [];
    if (list.length === 0) {
      return 0;
    }
    let min = Infinity;
    list.forEach((clip) => {
      min = Math.min(min, clip.z || 0);
    });
    return min;
  },
  bringClipToFront(trackId, clipId) {
    const clip = this.findClip(trackId, clipId);
    if (!clip) {
      return;
    }
    const next = this.nextClipZ(trackId);
    if ((clip.z || 0) >= next - 1 && next > 1) {
      this.selectClip(trackId, clipId);
      return;
    }
    this.pushHistory();
    clip.z = next;
    this.layoutClips();
    this.selectClip(trackId, clipId);
    if (Transport.state === "playing") {
      this.startPlayback();
    }
  },
  sendClipToBack(trackId, clipId) {
    const clip = this.findClip(trackId, clipId);
    if (!clip) {
      return;
    }
    const lowest = this.lowestClipZ(trackId);
    if ((clip.z || 0) <= lowest) {
      this.selectClip(trackId, clipId);
      return;
    }
    this.pushHistory();
    clip.z = lowest - 1;
    this.layoutClips();
    this.selectClip(trackId, clipId);
    if (Transport.state === "playing") {
      this.startPlayback();
    }
  },
  addClip(trackId, buffer, startBeat, options = {}) {
    if (!options.skipHistory) {
      this.pushHistory();
    }
    const id = `c${this.nextClip}`;
    this.nextClip += 1;
    const offset = Number.isFinite(options.offset)
      ? Math.max(0, options.offset)
      : 0;
    const duration = Number.isFinite(options.duration)
      ? Math.min(buffer.duration, Math.max(0.05, options.duration))
      : buffer.duration;
    const rate =
      Number.isFinite(options.rate) && options.rate > 0 ? options.rate : 1;
    const z = Number.isFinite(options.z) ? options.z : this.nextClipZ(trackId);
    const clip = {
      id,
      buffer,
      startBeat,
      offset,
      duration,
      rate,
      z,
      warps: [],
    };
    this.prepareClipTransients(clip);
    this.clips[trackId].push(clip);
    this.mountClipEl(trackId, clip);
    this.layoutClips();
    this.selectClip(trackId, id);
    requestAnimationFrame(() => this.redrawClip(trackId, id));
  },
  clipsOnTrackSorted(trackId) {
    return [...(this.clips[String(trackId)] || [])].sort((a, b) => {
      const beat = (Number(a.startBeat) || 0) - (Number(b.startBeat) || 0);
      if (beat !== 0) {
        return beat;
      }
      return String(a.id).localeCompare(String(b.id));
    });
  },

  selectClip(trackId, clipId, { additive = false } = {}) {
    if (!trackId || !clipId) {
      this.selected = null;
      this.selectedClipIds = [];
      this.selectionAnchorId = null;
      this.syncClipSelectionUi();
      return;
    }
    const tid = String(trackId);
    const cid = String(clipId);

    if (additive && this.selected && this.selected.trackId === tid) {
      const set = new Set(this.selectedClipIds.map(String));
      if (set.has(cid)) {
        if (set.size > 1) {
          set.delete(cid);
        }
      } else {
        set.add(cid);
      }
      this.selectedClipIds = [...set];
      this.selected = { trackId: tid, clipId: cid };
      // Keep existing range anchor so Shift can still extend from it.
      if (!this.selectionAnchorId) {
        this.selectionAnchorId = cid;
      }
    } else {
      this.selected = { trackId: tid, clipId: cid };
      this.selectedClipIds = [cid];
      this.selectionAnchorId = cid;
    }

    this.setActive(this.selected.trackId);
    this.syncClipSelectionUi();
    this.syncTransientSlider();
  },

  /**
   * Shift-click: select contiguous clips between the range anchor and target
   * (works left→right or right→left).
   */
  selectClipRange(trackId, clipId) {
    const tid = String(trackId);
    const cid = String(clipId);
    const ordered = this.clipsOnTrackSorted(tid);
    if (!ordered.length || !ordered.some((clip) => String(clip.id) === cid)) {
      return;
    }
    let anchor = this.selectionAnchorId;
    if (
      !anchor ||
      this.selected?.trackId !== tid ||
      !ordered.some((clip) => String(clip.id) === String(anchor))
    ) {
      anchor = this.selected?.trackId === tid ? this.selected.clipId : cid;
      this.selectionAnchorId = String(anchor);
    }
    const a = ordered.findIndex((clip) => String(clip.id) === String(anchor));
    const b = ordered.findIndex((clip) => String(clip.id) === cid);
    if (a < 0 || b < 0) {
      this.selectClip(tid, cid);
      return;
    }
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    this.selectedClipIds = ordered
      .slice(from, to + 1)
      .map((clip) => String(clip.id));
    this.selected = { trackId: tid, clipId: cid };
    // Anchor stays so further Shift-clicks still range from the original click.
    this.setActive(tid);
    this.syncClipSelectionUi();
    this.syncTransientSlider();
  },

  /** Select every clip on a track, ordered left → right by start beat. */
  selectAllClipsOnTrack(trackId, primaryClipId = null) {
    const tid = String(trackId);
    const clips = this.clipsOnTrackSorted(tid);
    if (!clips.length) {
      this.selectClip(null);
      this.setActive(tid);
      return;
    }
    const ids = clips.map((clip) => String(clip.id));
    const primary =
      primaryClipId != null && ids.includes(String(primaryClipId))
        ? String(primaryClipId)
        : ids[0];
    this.selected = { trackId: tid, clipId: primary };
    this.selectedClipIds = ids;
    this.selectionAnchorId = ids[0];
    this.setActive(tid);
    this.syncClipSelectionUi();
    this.syncTransientSlider();
  },

  syncClipSelectionUi() {
    const trackId = this.selected?.trackId;
    const ids = new Set(this.selectedClipIds.map(String));
    document.querySelectorAll(".track-clip").forEach((el) => {
      const laneTrack = el.closest(".track-lane")?.dataset.track;
      el.classList.toggle(
        "is-selected",
        Boolean(trackId && laneTrack === trackId && ids.has(el.dataset.clip))
      );
    });
  },

  removeSelected() {
    if (!this.selected || this.selectedClipIds.length === 0) {
      return;
    }
    this.pushHistory();
    const trackId = this.selected.trackId;
    const ids = new Set(this.selectedClipIds.map(String));
    this.clips[trackId] = (this.clips[trackId] || []).filter(
      (clip) => !ids.has(String(clip.id))
    );
    const { lane } = this.els(trackId);
    ids.forEach((clipId) => {
      lane?.querySelector(`.track-clip[data-clip="${clipId}"]`)?.remove();
    });
    this.selected = null;
    this.selectedClipIds = [];
    this.selectionAnchorId = null;
    this.syncTransientSlider();
    if (Transport.state === "playing") {
      this.startPlayback();
    }
  },
};
