import { syncPlayhead, timelineEl } from "../../timeline.js";
import { Transport } from "../../transport.js";

export const clipsInteractApi = {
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
};
