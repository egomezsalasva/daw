import { Nts } from "./nts.js";
import { Sampler } from "./sampler/core.js";
import { formatSeconds } from "./util.js";

const sampletteAudio = document.getElementById("sampletteAudio");
const sampletteRandom = document.getElementById("sampletteRandom");
const samplettePlay = document.getElementById("samplettePlay");
const sampletteFetch = document.getElementById("sampletteFetch");
const sampletteRecord = document.getElementById("sampletteRecord");
const sampletteFetchBar = document.getElementById("sampletteFetchBar");
const sampletteFetchFill = document.getElementById("sampletteFetchFill");
const sampletteFiltersBtn = document.getElementById("sampletteFiltersBtn");
const sampletteStatus = document.getElementById("sampletteStatus");
const sampletteMonitor = document.getElementById("sampletteMonitor");
const sampletteStage = document.getElementById("sampletteStage");
const sampletteIdle = document.getElementById("sampletteIdle");
const sampletteName = document.getElementById("sampletteName");
const sampletteTime = document.getElementById("sampletteTime");
const sampletteRecDot = document.getElementById("sampletteRecDot");
const sampletteWaveform = document.getElementById("sampletteWaveform");
const sampletteWaveCtx = sampletteWaveform?.getContext("2d");
const sampletteFrame = document.getElementById("sampletteFrame");
const sampletteTransport = document.getElementById("sampletteTransport");
const sampletteScrub = document.getElementById("sampletteScrub");
const sampletteScrubAvailable = document.getElementById(
  "sampletteScrubAvailable"
);
const samplettePos = document.getElementById("samplettePos");
const sampletteVolume = document.getElementById("sampletteVolume");
const sampletteFilterPanel = document.getElementById("sampletteFilterPanel");
const sampletteMeta = document.getElementById("sampletteMeta");
const sampletteHistory = document.getElementById("sampletteHistory");
const sampletteGenre = document.getElementById("sampletteGenre");
const sampletteGenreSelected = document.getElementById(
  "sampletteGenreSelected"
);
const sampletteGenreSearch = document.getElementById("sampletteGenreSearch");
const sampletteStrictGenre = document.getElementById("sampletteStrictGenre");
const sampletteExcludeGenre = document.getElementById("sampletteExcludeGenre");
const sampletteStyle = document.getElementById("sampletteStyle");
const sampletteStyleSelected = document.getElementById(
  "sampletteStyleSelected"
);
const sampletteStyleSearch = document.getElementById("sampletteStyleSearch");
const sampletteStrictStyle = document.getElementById("sampletteStrictStyle");
const sampletteExcludeStyle = document.getElementById("sampletteExcludeStyle");
const sampletteCountry = document.getElementById("sampletteCountry");
const sampletteCountrySelected = document.getElementById(
  "sampletteCountrySelected"
);
const sampletteCountrySearch = document.getElementById(
  "sampletteCountrySearch"
);
const sampletteExcludeCountry = document.getElementById(
  "sampletteExcludeCountry"
);
const sampletteKey = document.getElementById("sampletteKey");
const sampletteKeySelected = document.getElementById("sampletteKeySelected");
const sampletteKeySearch = document.getElementById("sampletteKeySearch");
const sampletteExcludeKey = document.getElementById("sampletteExcludeKey");
const sampletteMinBpm = document.getElementById("sampletteMinBpm");
const sampletteMaxBpm = document.getElementById("sampletteMaxBpm");
const sampletteMinYear = document.getElementById("sampletteMinYear");
const sampletteMaxYear = document.getElementById("sampletteMaxYear");
const sampletteMinViews = document.getElementById("sampletteMinViews");
const sampletteMaxViews = document.getElementById("sampletteMaxViews");
const sampletteResetFilters = document.getElementById("sampletteResetFilters");

function selectedOptions(select) {
  if (!select) {
    return [];
  }
  return [...select.selectedOptions]
    .map((option) => option.value)
    .filter(Boolean);
}

function selectedChecks(list) {
  if (!list) {
    return [];
  }
  return [...list.querySelectorAll('input[type="checkbox"]:checked')]
    .map((input) => input.value)
    .filter(Boolean);
}

function fillSelect(select, values, { valueKey = null, labelKey = null } = {}) {
  if (!select) {
    return;
  }
  const previous = new Set(selectedOptions(select));
  select.innerHTML = "";
  for (const entry of values) {
    const option = document.createElement("option");
    if (valueKey) {
      option.value = entry[valueKey];
      option.textContent = entry[labelKey] || entry[valueKey];
    } else {
      option.value = entry;
      option.textContent = entry;
    }
    if (previous.has(option.value)) {
      option.selected = true;
    }
    select.appendChild(option);
  }
}

function fillCheckList(list, values, onChange) {
  if (!list) {
    return;
  }
  const previous = new Set(selectedChecks(list));
  list.innerHTML = "";
  for (const entry of values) {
    const value =
      entry && typeof entry === "object"
        ? String(entry.id ?? entry.value ?? "")
        : String(entry);
    const labelText =
      entry && typeof entry === "object"
        ? String(entry.label ?? entry.id ?? entry.value ?? "")
        : String(entry);
    if (!value) {
      continue;
    }
    const label = document.createElement("label");
    label.className = "samplette-check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.checked = previous.has(value);
    input.addEventListener("change", () => {
      onChange?.();
      Samplette.syncUi?.();
    });
    const text = document.createElement("span");
    text.textContent = labelText;
    label.append(input, text);
    list.appendChild(label);
  }
}

function parseOptionalNumber(input) {
  if (!input || input.value.trim() === "") {
    return null;
  }
  const value = Number(input.value);
  return Number.isFinite(value) ? value : null;
}

export const Samplette = {
  sample: null,
  playing: false,
  recording: false,
  loading: false,
  fetching: false,
  /** 0–1 byte download progress while fetching; 1 when complete. */
  downloadRatio: 1,
  /** @type {AbortController | null} */
  downloadAbort: null,
  /** Generation token so stale fetch callbacks ignore after abort/random. */
  downloadToken: 0,
  /** @type {null | "preview" | "loaded"} */
  audioMode: null,
  streamUrl: null,
  blobUrl: null,
  /** Full blob waiting to replace an early partial while recording. */
  pendingFullBlob: null,
  scrubbing: false,
  filtersOpen: false,
  filterCategory: "genre",
  recorder: null,
  chunks: [],
  recordStartedAt: 0,
  recordTimer: null,
  /** Song meta captured when recording starts */
  pendingTakeMeta: null,
  waveRaf: null,
  transportRaf: null,
  recentIds: [],
  history: [],
  lovs: null,
  recordStartAt: 0,
  ytCurrentTime: 0,
  ytDuration: 0,
  ytPendingGetter: null,
  ytOrigin: "https://www.youtube-nocookie.com",
  ytTimePoll: null,

  currentFilters() {
    return {
      genres: selectedChecks(sampletteGenre),
      styles: selectedChecks(sampletteStyle),
      countries: selectedChecks(sampletteCountry),
      keys: selectedChecks(sampletteKey),
      "min-bpm": parseOptionalNumber(sampletteMinBpm),
      "max-bpm": parseOptionalNumber(sampletteMaxBpm),
      "min-year": parseOptionalNumber(sampletteMinYear),
      "max-year": parseOptionalNumber(sampletteMaxYear),
      "min-views": parseOptionalNumber(sampletteMinViews),
      "max-views": parseOptionalNumber(sampletteMaxViews),
      "strict-genre": Boolean(sampletteStrictGenre?.checked),
      "exclude-genre": Boolean(sampletteExcludeGenre?.checked),
      "strict-style": Boolean(sampletteStrictStyle?.checked),
      "exclude-style": Boolean(sampletteExcludeStyle?.checked),
      "strict-keywords": false,
      "exclude-keywords": false,
      "exclude-country": Boolean(sampletteExcludeCountry?.checked),
      "exclude-key": Boolean(sampletteExcludeKey?.checked),
      topic: false,
      keywords: [],
    };
  },

  filterSummary(filters) {
    const parts = [];
    if (filters.genres?.length) {
      parts.push(
        `${filters["exclude-genre"] ? "not " : ""}${filters.genres.join(", ")}`
      );
    }
    if (filters.styles?.length) {
      parts.push(
        `${filters["exclude-style"] ? "not " : ""}${filters.styles.join(", ")}`
      );
    }
    if (filters.countries?.length) {
      parts.push(
        `${filters["exclude-country"] ? "not " : ""}${filters.countries.join(", ")}`
      );
    }
    if (filters.keys?.length) {
      const keyLabels = filters.keys.map((id) => {
        const entry = this.lovs?.keys?.find((row) => row.id === id);
        return entry?.label || id;
      });
      parts.push(
        `${filters["exclude-key"] ? "not " : ""}${keyLabels.join(", ")}`
      );
    }
    if (filters["min-bpm"] != null || filters["max-bpm"] != null) {
      parts.push(
        `${filters["min-bpm"] ?? "…"}–${filters["max-bpm"] ?? "…"} BPM`
      );
    }
    if (filters["min-year"] != null || filters["max-year"] != null) {
      parts.push(`${filters["min-year"] ?? "…"}–${filters["max-year"] ?? "…"}`);
    }
    if (filters["min-views"] != null || filters["max-views"] != null) {
      parts.push(
        `${filters["min-views"] ?? "…"}–${filters["max-views"] ?? "…"} views`
      );
    }
    return parts.join(" · ");
  },

  syncCheckSelected(list, selectedEl) {
    if (!selectedEl) {
      return;
    }
    const selected = [
      ...(list?.querySelectorAll('input[type="checkbox"]:checked') || []),
    ];
    selectedEl.innerHTML = "";
    if (selected.length === 0) {
      const empty = document.createElement("p");
      empty.className = "samplette-selected-empty";
      empty.textContent = "None selected";
      selectedEl.appendChild(empty);
      return;
    }
    for (const input of selected) {
      const value = input.value;
      const labelText =
        input.parentElement?.querySelector("span")?.textContent || value;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "samplette-selected-chip";
      chip.title = `Remove ${labelText}`;
      chip.innerHTML = `<span>${labelText}</span><span aria-hidden="true">×</span>`;
      chip.addEventListener("click", () => {
        input.checked = false;
        this.syncCheckSelected(list, selectedEl);
        this.syncUi();
      });
      selectedEl.appendChild(chip);
    }
  },

  syncGenreSelected() {
    this.syncCheckSelected(sampletteGenre, sampletteGenreSelected);
  },

  syncStyleSelected() {
    this.syncCheckSelected(sampletteStyle, sampletteStyleSelected);
  },

  syncCountrySelected() {
    this.syncCheckSelected(sampletteCountry, sampletteCountrySelected);
  },

  syncKeySelected() {
    this.syncCheckSelected(sampletteKey, sampletteKeySelected);
  },

  sampleLabel() {
    if (!this.sample) {
      return "Samplette";
    }
    return this.sample.title || "Samplette";
  },

  /** Plain take metadata from the current Samplette song. */
  takeMetaFromSample(sample = this.sample) {
    if (!sample) {
      return { source: "samplette" };
    }
    const artist =
      sample.artist ||
      (Array.isArray(sample.artists)
        ? sample.artists.filter(Boolean).join(", ")
        : "") ||
      null;
    return {
      id: sample.id ?? null,
      sampletteId: sample.id ?? null,
      title: sample.title || null,
      artist,
      release: sample.release || null,
      year: sample.year ?? null,
      key: sample.key || null,
      tempo: sample.tempo ?? sample.bpm ?? null,
      genres: sample.genres || null,
      styles: sample.styles || null,
      country: sample.country || null,
      label: sample.label || sample.labels || null,
      channel: sample.channel || null,
      coverImage: sample.coverImage || sample.thumb || null,
      thumb: sample.thumb || sample.coverImage || null,
      youtubeId: sample.youtubeId || null,
      discogsUri: sample.discogsUri || null,
      duration: Number(sample.duration) || 0,
      url: sample.url || null,
      source: "samplette",
    };
  },

  /** Rebuild a Samplette sample entry from persisted take meta. */
  sampleFromTakeMeta(meta) {
    if (!meta?.youtubeId) {
      return null;
    }
    const id = meta.sampletteId || meta.id || meta.youtubeId;
    return {
      id,
      title: meta.title || "Samplette",
      artist: meta.artist || null,
      release: meta.release || null,
      year: meta.year ?? null,
      key: meta.key || null,
      tempo: meta.bpm ?? meta.tempo ?? null,
      genres: meta.genres || null,
      styles: meta.styles || null,
      country: meta.country || null,
      label: meta.label || null,
      channel: meta.channel || "",
      coverImage: meta.cover || meta.coverImage || null,
      thumb:
        meta.thumb ||
        meta.cover ||
        `https://i.ytimg.com/vi/${meta.youtubeId}/hqdefault.jpg`,
      youtubeId: meta.youtubeId,
      discogsUri: meta.discogsUri || null,
      duration: Number(meta.duration) || 0,
      url: meta.url || `https://www.youtube.com/watch?v=${meta.youtubeId}`,
    };
  },

  setStatus(text) {
    if (sampletteStatus) {
      sampletteStatus.textContent = text;
    }
  },

  formatViews(views) {
    if (views == null || views === "") {
      return null;
    }
    const n = Number(views);
    if (!Number.isFinite(n)) {
      return String(views);
    }
    return n.toLocaleString();
  },

  escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  metaRow(label, value, { href = null, title = null } = {}) {
    if (value == null || value === "") {
      return "";
    }
    const text = Array.isArray(value)
      ? value.filter(Boolean).join(", ")
      : value;
    if (!text && text !== 0) {
      return "";
    }
    const display = this.escapeHtml(text);
    const safeTitle = this.escapeHtml(title || text);
    const content = href
      ? `<a class="samplette-meta-link" href="${this.escapeHtml(href)}" target="_blank" rel="noreferrer noopener">${display}</a>`
      : display;
    return `<div class="samplette-meta-row" title="${safeTitle}">
      <span class="samplette-meta-label">${label}</span>
      <span class="samplette-meta-value">${content}</span>
    </div>`;
  },

  syncMeta() {
    if (!sampletteMeta) {
      return;
    }
    const show = Boolean(this.sample) && !this.filtersOpen;
    sampletteMeta.toggleAttribute("hidden", !show);
    if (!show || !this.sample) {
      sampletteMeta.innerHTML = "";
      this.syncHistory();
      return;
    }
    const s = this.sample;
    const cover = s.coverImage || s.thumb;
    let coverHtml = "";
    if (cover) {
      const img = `<img class="samplette-meta-cover" src="${this.escapeHtml(cover)}" alt="" />`;
      coverHtml = s.discogsUri
        ? `<a class="samplette-meta-cover-link" href="${this.escapeHtml(s.discogsUri)}" target="_blank" rel="noreferrer noopener">${img}</a>`
        : `<div class="samplette-meta-cover-link">${img}</div>`;
    }
    const bodyHtml = [
      `<div class="samplette-meta-title" title="${this.escapeHtml(s.title || "")}">${this.escapeHtml(s.title || "")}</div>`,
      this.metaRow("Artist", s.artist),
      this.metaRow("Release", s.release),
      this.metaRow("Year", s.year),
      this.metaRow("Channel", s.channel, { href: s.channelUrl }),
      this.metaRow("Views", this.formatViews(s.views)),
      this.metaRow("Key", s.key),
      this.metaRow("Tempo", s.tempo != null ? `${s.tempo} BPM` : null),
      this.metaRow("Genre", s.genres),
      this.metaRow("Style", s.styles),
      this.metaRow("Region", s.country),
      this.metaRow("Label", s.label || s.labels),
      this.metaRow("Copyright", s.copyright),
    ]
      .filter(Boolean)
      .join("");
    sampletteMeta.innerHTML = `${coverHtml}<div class="samplette-meta-body">${bodyHtml}</div>`;
    this.syncHistory();
  },

  syncHistory() {
    if (!sampletteHistory) {
      return;
    }
    const show = !this.filtersOpen && this.history.length > 0;
    sampletteHistory.toggleAttribute("hidden", !show);
    if (!show) {
      sampletteHistory.innerHTML = "";
      return;
    }
    const currentId = this.sample?.id;
    const items = this.history
      .map((entry) => {
        const title = this.escapeHtml(entry.title || "Untitled");
        const sub = this.escapeHtml(
          entry.artist || entry.channel || entry.release || ""
        );
        const current = entry.id === currentId ? " is-current" : "";
        return `<button type="button" class="samplette-history-item${current}" data-history-id="${this.escapeHtml(String(entry.id))}" title="${title}">
          <span class="samplette-history-item-title">${title}</span>
          ${sub ? `<span class="samplette-history-item-sub"><span class="samplette-history-item-sub-text">${sub}</span></span>` : ""}
        </button>`;
      })
      .join("");
    sampletteHistory.innerHTML = `<div class="samplette-history-title">History</div><div class="samplette-history-list">${items}</div>`;
    sampletteHistory
      .querySelectorAll(".samplette-history-item")
      .forEach((item) => {
        const sub = item.querySelector(".samplette-history-item-sub");
        const text = sub?.querySelector(".samplette-history-item-sub-text");
        if (!sub || !text) {
          return;
        }
        item.addEventListener("mouseenter", () => {
          text.style.maxWidth = "none";
          const overflow = text.scrollWidth - sub.clientWidth;
          text.style.maxWidth = "";
          if (overflow > 1) {
            sub.style.setProperty("--slide", `-${overflow}px`);
            sub.classList.add("is-sliding");
          }
        });
        item.addEventListener("mouseleave", () => {
          sub.classList.remove("is-sliding");
          sub.style.removeProperty("--slide");
        });
      });
  },

  async openHistory(id) {
    const entry = this.history.find((row) => String(row.id) === String(id));
    if (!entry) {
      return;
    }
    await this.openSample(entry);
  },

  /** Open a song in Samplette preview (history item or library take meta). */
  async openSample(entry, { bumpHistory = false } = {}) {
    if (!entry?.youtubeId || this.loading || this.fetching || this.recording) {
      return false;
    }
    if (this.sample?.id === entry.id && this.audioMode === "preview") {
      this.syncUi();
      return true;
    }
    await this.stopRecord();
    this.clearAudio();
    Nts.stopRadio();
    this.filtersOpen = false;
    this.sample = entry;
    // History clicks keep list order; only Random / new sources bump to top.
    if (bumpHistory) {
      this.rememberSample(entry);
    } else if (entry.id != null) {
      this.recentIds = [
        entry.id,
        ...this.recentIds.filter((id) => id !== entry.id),
      ].slice(0, 64);
    }
    this.ytCurrentTime = 0;
    this.ytDuration = Number(entry.duration) || 0;
    this.playing = true;
    this.audioMode = "preview";
    this.setStatus(this.sampleLabel());
    this.syncUi();
    return true;
  },

  async openFromTakeMeta(meta) {
    const entry = this.sampleFromTakeMeta(meta);
    if (!entry) {
      return false;
    }
    const known = this.history.some(
      (row) => String(row.id) === String(entry.id)
    );
    // Only prepend when it’s not already in the list — never reshuffle.
    return this.openSample(entry, { bumpHistory: !known });
  },

  isLoaded() {
    return (
      this.audioMode === "loaded" &&
      this.sample?.youtubeId &&
      sampletteAudio?.dataset.videoId === this.sample.youtubeId
    );
  },

  trackDuration() {
    return (
      this.currentPlayback().duration ||
      this.normalizeDuration(this.sample?.duration) ||
      0
    );
  },

  /** End of the playable/downloaded region in seconds. */
  bufferedEnd() {
    if (!this.isLoaded()) {
      return 0;
    }
    const duration = this.trackDuration();
    // While bytes are still arriving, prefer download progress for the scrub.
    if (this.downloadRatio < 0.995 && duration > 0) {
      return duration * this.downloadRatio;
    }
    if (!sampletteAudio) {
      return 0;
    }
    const ranges = sampletteAudio.buffered;
    if (!ranges || ranges.length === 0) {
      return sampletteAudio.readyState >= 2
        ? Math.max(
            Number(sampletteAudio.currentTime) || 0,
            Number(sampletteAudio.duration) || 0
          )
        : 0;
    }
    const playhead = Number(sampletteAudio.currentTime) || 0;
    let fromStart = 0;
    let aroundPlayhead = 0;
    for (let i = 0; i < ranges.length; i += 1) {
      const start = ranges.start(i);
      const end = ranges.end(i);
      if (start <= 0.35) {
        fromStart = Math.max(fromStart, end);
      }
      if (start <= playhead + 0.05 && playhead <= end + 0.05) {
        aroundPlayhead = Math.max(aroundPlayhead, end);
      }
    }
    return Math.max(fromStart, aroundPlayhead);
  },

  bufferedRatio() {
    if (!this.isLoaded()) {
      return this.audioMode === "preview" ? 1 : 0;
    }
    if (this.downloadRatio < 0.995) {
      return Math.max(0, Math.min(1, this.downloadRatio));
    }
    const duration = this.trackDuration();
    if (!(duration > 0)) {
      return sampletteAudio?.readyState >= 4 ? 1 : 0;
    }
    return Math.max(0, Math.min(1, this.bufferedEnd() / duration));
  },

  /** True once fetched audio can play (even if download still running). */
  canUseLoadedAudio() {
    return (
      this.isLoaded() &&
      Boolean(sampletteAudio) &&
      sampletteAudio.readyState >= 2
    );
  },

  syncBufferedUi() {
    const ratio = this.bufferedRatio();
    const pct = `${(ratio * 100).toFixed(2)}%`;
    if (sampletteScrubAvailable) {
      sampletteScrubAvailable.style.width = pct;
    }
    sampletteScrub?.style.setProperty("--buffered", pct);
    const downloading =
      this.downloadRatio < 0.995 && (this.fetching || this.isLoaded());
    sampletteScrub?.classList.toggle("is-partial", downloading);
    if (this.fetching && !this.isLoaded()) {
      this.setFetchProgress(this.downloadRatio > 0 ? this.downloadRatio : -1);
    } else if (downloading) {
      this.setFetchProgress(Math.max(0, this.downloadRatio));
      if (!this.recording && sampletteStatus) {
        sampletteStatus.textContent = `Downloading · ${Math.round(this.downloadRatio * 100)}% · ${this.sampleLabel()}`;
      }
    } else if (this.isLoaded()) {
      const wasDownloading = sampletteFetchBar && !sampletteFetchBar.hidden;
      this.setFetchProgress(null);
      if (wasDownloading && !this.recording) {
        this.setStatus(`Ready · ${this.sampleLabel()}`);
      }
    }
  },

  /** Cancel an in-flight Samplette audio download (e.g. on Random). */
  abortDownload() {
    this.downloadToken += 1;
    if (this.downloadAbort) {
      try {
        this.downloadAbort.abort();
      } catch {
        // Already aborted.
      }
      this.downloadAbort = null;
    }
    this.fetching = false;
    this.downloadRatio = 1;
    this.pendingFullBlob = null;
    this.setFetchProgress(null);
  },

  clearAudio() {
    this.abortDownload();
    sampletteAudio?.pause();
    this.stopWave();
    this.stopTransportTick();
    this.stopYtTimePoll();
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
    this.pendingFullBlob = null;
    if (sampletteAudio) {
      sampletteAudio.removeAttribute("src");
      sampletteAudio.dataset.videoId = "";
      sampletteAudio.load?.();
    }
    if (sampletteFrame) {
      sampletteFrame.removeAttribute("src");
      sampletteFrame.dataset.videoId = "";
      sampletteFrame.hidden = true;
    }
    this.streamUrl = null;
    this.audioMode = null;
    this.playing = false;
    this.scrubbing = false;
    this.downloadRatio = 1;
    this.ytCurrentTime = 0;
    this.ytDuration = 0;
    this.setFetchProgress(null);
    this.syncBufferedUi();
  },

  setFetchProgress(ratio) {
    if (!sampletteFetchBar || !sampletteFetchFill) {
      return;
    }
    if (ratio == null) {
      sampletteFetchBar.hidden = true;
      sampletteFetchBar.classList.remove("is-indeterminate");
      sampletteFetchFill.style.width = "0%";
      return;
    }
    sampletteFetchBar.hidden = false;
    if (ratio < 0) {
      sampletteFetchBar.classList.add("is-indeterminate");
      sampletteFetchFill.style.width = "40%";
      return;
    }
    sampletteFetchBar.classList.remove("is-indeterminate");
    sampletteFetchFill.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
  },

  syncMonitor() {
    const label = this.sampleLabel();
    if (sampletteIdle) {
      const buffered = this.bufferedRatio();
      sampletteIdle.textContent =
        this.fetching && !this.isLoaded()
          ? "Fetching audio…"
          : this.loading
            ? "Loading…"
            : this.isLoaded() && buffered < 0.995
              ? `Buffering ${Math.round(buffered * 100)}%…`
              : this.sample
                ? label
                : "Pick filters, then Random";
    }
    if (sampletteName) {
      sampletteName.textContent = label;
    }
    const loaded = this.isLoaded();
    const preview = Boolean(this.sample?.youtubeId) && !loaded;
    sampletteStage?.classList.toggle(
      "is-live",
      this.playing || this.recording || Boolean(this.sample)
    );
    sampletteStage?.classList.toggle("is-recording", this.recording);
    sampletteStage?.classList.toggle("has-preview", preview || this.fetching);
    sampletteStage?.classList.toggle("is-loaded", loaded);

    if (sampletteFrame) {
      if (preview && this.sample?.youtubeId) {
        if (sampletteFrame.dataset.videoId !== this.sample.youtubeId) {
          this.ytCurrentTime = 0;
          this.ytDuration = Number(this.sample.duration) || 0;
          this.playing = true;
          this.audioMode = "preview";
          this.loadYt(this.sample.youtubeId, {
            autoplay: true,
            mute: false,
          });
        }
        sampletteFrame.hidden = false;
      } else if (!this.fetching) {
        if (loaded) {
          sampletteFrame.hidden = true;
        } else {
          sampletteFrame.removeAttribute("src");
          sampletteFrame.dataset.videoId = "";
          sampletteFrame.hidden = true;
        }
      }
    }

    const showTransport =
      ((preview || loaded) && !this.filtersOpen) ||
      (this.fetching && Boolean(this.sample));
    if (sampletteTransport) {
      sampletteTransport.hidden = !showTransport;
    }
    if (sampletteScrub) {
      // Enable scrub as soon as the stream can play (loaded), even while
      // later parts are still buffering.
      sampletteScrub.disabled = !loaded && (this.fetching || !preview);
    }

    if (!loaded && !this.recording && sampletteWaveCtx && sampletteWaveform) {
      sampletteWaveCtx.clearRect(
        0,
        0,
        sampletteWaveform.width,
        sampletteWaveform.height
      );
    }
    this.syncTransportUi();
    this.syncMeta();
  },

  normalizeDuration(value) {
    let seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return 0;
    }
    // Samplette sometimes returns milliseconds.
    if (seconds > 10000) {
      seconds /= 1000;
    }
    return seconds;
  },

  currentPlayback() {
    if (this.isLoaded() && sampletteAudio) {
      const duration = Number(sampletteAudio.duration);
      const current = Number(sampletteAudio.currentTime) || 0;
      return {
        current,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      };
    }
    const duration =
      this.normalizeDuration(this.ytDuration) ||
      this.normalizeDuration(this.sample?.duration);
    return {
      current: Math.max(0, Number(this.ytCurrentTime) || 0),
      duration,
    };
  },

  syncTransportUi() {
    if (
      this.filtersOpen ||
      (!this.isLoaded() && this.audioMode !== "preview")
    ) {
      return;
    }
    const { current, duration } = this.currentPlayback();
    const known = duration > 0;
    if (sampletteScrub && !this.scrubbing) {
      sampletteScrub.value = known
        ? String(Math.round((current / duration) * 1000))
        : "0";
    }
    if (samplettePos) {
      samplettePos.textContent = known
        ? `${formatSeconds(current)} / ${formatSeconds(duration)}`
        : formatSeconds(current);
    }
    if (sampletteTime && !this.recording) {
      sampletteTime.textContent =
        known || current > 0 ? formatSeconds(current) : "";
    }
    this.syncBufferedUi();
  },

  syncUi() {
    const busy = this.loading || this.fetching || this.recording;
    const hasSample = Boolean(this.sample?.youtubeId);
    const loaded = this.isLoaded();
    const canPlay = loaded || this.audioMode === "preview";

    samplettePlay?.classList.toggle(
      "is-active",
      this.playing && !this.recording
    );
    samplettePlay?.setAttribute(
      "aria-pressed",
      this.playing && !this.recording ? "true" : "false"
    );
    const streamReady = this.canUseLoadedAudio();
    if (samplettePlay) {
      samplettePlay.disabled =
        this.recording ||
        (!streamReady && !canPlay) ||
        (this.fetching && !streamReady && !loaded);
    }

    if (sampletteFetch) {
      const downloading =
        this.downloadRatio < 0.995 && (this.fetching || loaded);
      sampletteFetch.disabled = !hasSample || busy || loaded;
      sampletteFetch.classList.toggle("is-ready", loaded && !downloading);
      sampletteFetch.textContent = loaded
        ? downloading
          ? "Fetching…"
          : "Fetched"
        : this.fetching
          ? "Fetching…"
          : "Fetch";
    }

    sampletteRecord?.classList.toggle("is-recording", this.recording);
    sampletteRecord?.setAttribute(
      "aria-pressed",
      this.recording ? "true" : "false"
    );
    if (sampletteRecord) {
      sampletteRecord.disabled =
        this.loading ||
        (!streamReady && !this.recording) ||
        (this.fetching && !streamReady && !this.recording);
    }

    if (sampletteRandom) {
      sampletteRandom.disabled =
        this.loading || this.fetching || this.recording;
    }

    sampletteFiltersBtn?.classList.toggle("is-active", this.filtersOpen);
    sampletteFiltersBtn?.setAttribute(
      "aria-pressed",
      this.filtersOpen ? "true" : "false"
    );
    if (sampletteFiltersBtn) {
      const filters = this.currentFilters();
      const count =
        (filters.genres?.length || 0) +
        (filters.styles?.length || 0) +
        (filters.countries?.length || 0) +
        (filters.keys?.length || 0) +
        (filters["min-bpm"] != null || filters["max-bpm"] != null ? 1 : 0) +
        (filters["min-year"] != null || filters["max-year"] != null ? 1 : 0) +
        (filters["min-views"] != null || filters["max-views"] != null ? 1 : 0);
      sampletteFiltersBtn.textContent =
        count > 0 ? `Filters (${count})` : "Filters";
    }
    sampletteFilterPanel?.toggleAttribute("hidden", !this.filtersOpen);
    this.syncMonitor();
  },

  toggleFilters() {
    this.filtersOpen = !this.filtersOpen;
    this.syncUi();
  },

  setFilterCategory(category) {
    if (!category) {
      return;
    }
    this.filterCategory = category;
    document.querySelectorAll(".samplette-filter-cat").forEach((button) => {
      const selected = button.dataset.filterCat === category;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", selected ? "true" : "false");
    });
    document.querySelectorAll(".samplette-filter-pane").forEach((pane) => {
      const open = pane.dataset.filterPane === category;
      pane.classList.toggle("is-open", open);
      pane.toggleAttribute("hidden", !open);
    });
  },

  resetFilters() {
    for (const list of [
      sampletteGenre,
      sampletteStyle,
      sampletteCountry,
      sampletteKey,
    ]) {
      list?.querySelectorAll('input[type="checkbox"]').forEach((input) => {
        input.checked = false;
      });
    }
    this.syncGenreSelected();
    this.syncStyleSelected();
    this.syncCountrySelected();
    this.syncKeySelected();
    for (const input of [
      sampletteMinBpm,
      sampletteMaxBpm,
      sampletteMinYear,
      sampletteMaxYear,
      sampletteMinViews,
      sampletteMaxViews,
      sampletteStyleSearch,
      sampletteGenreSearch,
      sampletteCountrySearch,
      sampletteKeySearch,
    ]) {
      if (input) {
        input.value = "";
      }
    }
    for (const toggle of [
      sampletteStrictGenre,
      sampletteExcludeGenre,
      sampletteStrictStyle,
      sampletteExcludeStyle,
      sampletteExcludeCountry,
      sampletteExcludeKey,
    ]) {
      if (toggle) {
        toggle.checked = false;
      }
    }
    this.filterChecks(sampletteGenre, "");
    this.filterChecks(sampletteStyle, "");
    this.filterChecks(sampletteCountry, "");
    this.filterChecks(sampletteKey, "");
    this.setStatus("Filters cleared");
  },

  filterChecks(list, query) {
    if (!list) {
      return;
    }
    const needle = query.trim().toLowerCase();
    list.querySelectorAll(".samplette-check").forEach((row) => {
      const label = row.textContent?.toLowerCase() || "";
      row.hidden = Boolean(needle) && !label.includes(needle);
    });
  },

  filterGenres(query) {
    this.filterChecks(sampletteGenre, query);
  },

  filterStyles(query) {
    this.filterChecks(sampletteStyle, query);
  },

  filterCountries(query) {
    this.filterChecks(sampletteCountry, query);
  },

  filterKeys(query) {
    this.filterChecks(sampletteKey, query);
  },

  async loadLovs() {
    if (this.lovs || !window.daw?.samplette?.lovs) {
      return;
    }
    try {
      this.lovs = await window.daw.samplette.lovs();
      fillCheckList(sampletteGenre, this.lovs.genres || [], () =>
        this.syncGenreSelected()
      );
      this.syncGenreSelected();
      fillCheckList(sampletteStyle, this.lovs.styles || [], () =>
        this.syncStyleSelected()
      );
      this.syncStyleSelected();
      fillCheckList(sampletteCountry, this.lovs.countries || [], () =>
        this.syncCountrySelected()
      );
      this.syncCountrySelected();
      fillCheckList(sampletteKey, this.lovs.keys || [], () =>
        this.syncKeySelected()
      );
      this.syncKeySelected();
    } catch (error) {
      this.setStatus(error.message || "Could not load filters");
    }
  },

  sizeWaveCanvas() {
    if (!sampletteWaveform || !sampletteWaveCtx) {
      return { width: 0, height: 0 };
    }
    const dpr = window.devicePixelRatio || 1;
    const rect = sampletteWaveform.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (
      sampletteWaveform.width !== width ||
      sampletteWaveform.height !== height
    ) {
      sampletteWaveform.width = width;
      sampletteWaveform.height = height;
    }
    return { width, height };
  },

  startWave() {
    if (!sampletteAudio) {
      return;
    }
    Sampler.connectElement(sampletteAudio);
    this.syncMonitor();
    if (!this.waveRaf) {
      this.drawWave();
    }
  },

  stopWave() {
    if (this.waveRaf !== null) {
      cancelAnimationFrame(this.waveRaf);
      this.waveRaf = null;
    }
    this.syncMonitor();
  },

  drawWave() {
    const analyser = Sampler.analyser;
    const liveData = Sampler.liveData;
    if (!analyser || !liveData || !sampletteWaveCtx) {
      this.waveRaf = null;
      return;
    }

    const { width, height } = this.sizeWaveCanvas();
    analyser.getFloatTimeDomainData(liveData);
    const data = liveData;

    if (Sampler.previewSamples) {
      let min = 1;
      let max = -1;
      for (let i = 0; i < data.length; i += 1) {
        const value = data[i];
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
        if (i % 64 === 0) {
          Sampler.previewSamples.push(value);
        }
      }
      if (Sampler.previewPeaks) {
        Sampler.previewPeaks.push({ min, max });
      }
    }

    sampletteWaveCtx.clearRect(0, 0, width, height);
    sampletteWaveCtx.fillStyle = "#c45a4c";
    const mid = height / 2;
    const step = data.length / width;
    for (let x = 0; x < width; x += 1) {
      const start = Math.floor(x * step);
      const end = Math.max(start + 1, Math.floor((x + 1) * step));
      let min = 1;
      let max = -1;
      for (let i = start; i < end; i += 1) {
        const value = data[i];
        if (value < min) {
          min = value;
        }
        if (value > max) {
          max = value;
        }
      }
      const top = mid + min * mid;
      const bottom = mid + max * mid;
      sampletteWaveCtx.fillRect(x, top, 1, Math.max(1, bottom - top));
    }

    this.waveRaf = requestAnimationFrame(() => this.drawWave());
  },

  recordMimeType() {
    if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
      return "audio/webm;codecs=opus";
    }
    if (MediaRecorder.isTypeSupported("audio/webm")) {
      return "audio/webm";
    }
    return "";
  },

  async resolveAudioSrc(sample) {
    return window.daw.samplette.audioUrl(sample.youtubeId);
  },

  waitForAudioEvent(type, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (fn) => (event) => {
        if (done) {
          return;
        }
        done = true;
        sampletteAudio.removeEventListener(type, onOk);
        sampletteAudio.removeEventListener("error", onErr);
        clearTimeout(timer);
        fn(event);
      };
      const onOk = finish(() => resolve());
      const onErr = finish(() => reject(new Error("Samplette audio failed")));
      const timer = setTimeout(
        finish(() => reject(new Error("Samplette audio timed out"))),
        timeoutMs
      );
      sampletteAudio.addEventListener(type, onOk);
      sampletteAudio.addEventListener("error", onErr);
    });
  },

  async seekAudioTo(time) {
    const target = Math.max(0, Number(time) || 0);
    if (!sampletteAudio) {
      return;
    }
    if (sampletteAudio.readyState < 1) {
      await Promise.race([
        this.waitForAudioEvent("loadedmetadata", 8000).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]);
    }
    if (Math.abs((sampletteAudio.currentTime || 0) - target) < 0.05) {
      return;
    }
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) {
          return;
        }
        done = true;
        sampletteAudio.removeEventListener("seeked", finish);
        resolve();
      };
      sampletteAudio.addEventListener("seeked", finish);
      try {
        sampletteAudio.currentTime = target;
      } catch {
        finish();
        return;
      }
      setTimeout(finish, 1200);
    });
    this.syncTransportUi();
  },

  startTransportTick() {
    this.stopTransportTick();
    const tick = () => {
      if (
        !this.scrubbing &&
        (this.isLoaded() || this.audioMode === "preview")
      ) {
        this.syncTransportUi();
      } else if (this.isLoaded()) {
        this.syncBufferedUi();
      }
      this.transportRaf = requestAnimationFrame(tick);
    };
    this.transportRaf = requestAnimationFrame(tick);
  },

  stopTransportTick() {
    if (this.transportRaf != null) {
      cancelAnimationFrame(this.transportRaf);
      this.transportRaf = null;
    }
  },

  ytEmbedUrl(videoId, { start = 0, autoplay = false, mute = false } = {}) {
    const origin =
      window.location.origin && window.location.origin !== "null"
        ? window.location.origin
        : "https://samplette.io";
    const params = new URLSearchParams({
      rel: "0",
      modestbranding: "1",
      controls: "0",
      enablejsapi: "1",
      playsinline: "1",
      origin,
      autoplay: autoplay ? "1" : "0",
      mute: mute ? "1" : "0",
    });
    if (start > 0) {
      params.set("start", String(Math.floor(start)));
    }
    return `https://www.youtube-nocookie.com/embed/${videoId}?${params}`;
  },

  loadYt(videoId, options = {}) {
    if (!sampletteFrame || !videoId) {
      return;
    }
    this.ytDuration =
      this.normalizeDuration(this.sample?.duration) ||
      this.normalizeDuration(this.ytDuration);
    sampletteFrame.src = this.ytEmbedUrl(videoId, options);
    sampletteFrame.dataset.videoId = videoId;
    sampletteFrame.hidden = false;
    this.startTransportTick();
  },

  ytCommand(func, args = []) {
    if (!sampletteFrame?.contentWindow || !this.sample?.youtubeId) {
      return;
    }
    if (func === "getDuration" || func === "getCurrentTime") {
      this.ytPendingGetter = func;
    }
    sampletteFrame.contentWindow.postMessage(
      JSON.stringify({ event: "command", func, args }),
      this.ytOrigin
    );
  },

  ytListen() {
    if (!sampletteFrame?.contentWindow) {
      return;
    }
    sampletteFrame.contentWindow.postMessage(
      JSON.stringify({ event: "listening", id: "samplette" }),
      this.ytOrigin
    );
    this.ytCommand("addEventListener", ["onStateChange"]);
    this.ytCommand("addEventListener", ["onVideoProgress"]);
    this.ytCommand("getDuration");
    this.applyPreviewVolume();
  },

  startYtTimePoll() {
    this.stopYtTimePoll();
    this.ytTimePoll = setInterval(() => {
      if (this.recording || this.isLoaded() || !this.sample?.youtubeId) {
        return;
      }
      this.ytCommand("getCurrentTime");
      if (!(this.ytDuration > 0)) {
        this.ytCommand("getDuration");
      }
    }, 250);
  },

  stopYtTimePoll() {
    if (this.ytTimePoll != null) {
      clearInterval(this.ytTimePoll);
      this.ytTimePoll = null;
    }
  },

  applyPreviewVolume() {
    if (this.isLoaded() || !sampletteVolume) {
      return;
    }
    const volume = Math.round((Number(sampletteVolume.value) || 0) * 100);
    this.ytCommand("setVolume", [volume]);
    if (volume <= 0) {
      this.ytCommand("mute");
    } else {
      this.ytCommand("unMute");
    }
  },

  onYtMessage(event) {
    if (
      event.origin !== "https://www.youtube-nocookie.com" &&
      event.origin !== "https://www.youtube.com"
    ) {
      return;
    }
    let data = event.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    if (!data || typeof data !== "object" || this.isLoaded()) {
      return;
    }
    if (data.event === "onReady" || data.event === "initialDelivery") {
      this.ytListen();
      this.startYtTimePoll();
      return;
    }
    if (data.event === "infoDelivery" && data.info != null) {
      if (typeof data.info === "number") {
        if (this.ytPendingGetter === "getDuration") {
          this.ytDuration = data.info;
          this.ytPendingGetter = null;
        } else {
          this.ytCurrentTime = data.info;
          if (this.ytPendingGetter === "getCurrentTime") {
            this.ytPendingGetter = null;
          }
        }
        if (!this.scrubbing) {
          this.syncTransportUi();
        }
        return;
      }
      if (typeof data.info.currentTime === "number") {
        this.ytCurrentTime = data.info.currentTime;
        if (!this.scrubbing) {
          this.syncTransportUi();
        }
      }
      if (typeof data.info.duration === "number" && data.info.duration > 0) {
        this.ytDuration = data.info.duration;
        this.syncTransportUi();
      }
      if (typeof data.info.playerState === "number" && !this.recording) {
        this.playing = data.info.playerState === 1;
        samplettePlay?.classList.toggle("is-active", this.playing);
      }
      return;
    }
    if (data.event === "onVideoProgress" && typeof data.info === "number") {
      this.ytCurrentTime = data.info;
      if (!this.scrubbing) {
        this.syncTransportUi();
      }
      return;
    }
    if (data.event === "onStateChange" && !this.recording) {
      const state =
        typeof data.info === "number" ? data.info : data.info?.playerState;
      this.playing = state === 1;
      samplettePlay?.classList.toggle("is-active", this.playing);
      if (!(this.ytDuration > 0)) {
        this.ytCommand("getDuration");
      }
    }
  },

  async attachStream(src, { videoId, mode, autoplay = false } = {}) {
    sampletteAudio.src = src;
    sampletteAudio.dataset.videoId = videoId || "";
    sampletteAudio.load();
    await this.waitForAudioEvent("canplay");
    this.audioMode = mode;
    this.startTransportTick();
    this.syncBufferedUi();
    this.syncUi();
    if (autoplay) {
      await this.play();
    }
  },

  async fetchBlobProgressive(url, { onProgress, onEarlyBlob, signal } = {}) {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new Error(`Fetch failed (${response.status})`);
    }
    const total = Number(response.headers.get("content-length")) || 0;
    const mime = response.headers.get("content-type") || "audio/mpeg";
    if (!response.body) {
      onProgress?.(-1);
      const blob = await response.blob();
      onProgress?.(1);
      await onEarlyBlob?.(blob);
      return blob;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    let earlySent = false;
    // ~384KB is usually enough for canplay on the opening section.
    const earlyBytes = 384 * 1024;
    while (true) {
      if (signal?.aborted) {
        try {
          await reader.cancel();
        } catch {
          // Ignore.
        }
        throw new DOMException("Download aborted", "AbortError");
      }
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      chunks.push(value);
      received += value.byteLength;
      const ratio = total > 0 ? received / total : -1;
      onProgress?.(ratio);
      if (!earlySent && received >= earlyBytes) {
        earlySent = true;
        try {
          await onEarlyBlob?.(new Blob(chunks, { type: mime }));
        } catch {
          earlySent = false;
        }
      }
    }
    const blob = new Blob(chunks, { type: mime });
    onProgress?.(1);
    return blob;
  },

  async fetchAudio() {
    if (!this.sample?.youtubeId || this.recording) {
      return;
    }
    if (this.isLoaded() && this.downloadRatio >= 0.995) {
      return;
    }
    // Restart if a previous download is still running.
    this.abortDownload();
    const resumeAt = Math.max(0, Number(this.ytCurrentTime) || 0);
    const wasPlaying = this.playing;
    const videoId = this.sample.youtubeId;
    const token = this.downloadToken;
    const controller = new AbortController();
    this.downloadAbort = controller;
    this.fetching = true;
    this.downloadRatio = 0;
    this.playing = false;
    this.ytCommand("pauseVideo");
    this.stopYtTimePoll();
    sampletteAudio?.pause();
    this.stopWave();
    this.setFetchProgress(-1);
    this.setStatus(`Fetching · ${this.sampleLabel()}`);
    this.syncUi();
    try {
      Nts.stopRadio();
      const streamUrl = await this.resolveAudioSrc(this.sample);
      if (token !== this.downloadToken || controller.signal.aborted) {
        return;
      }
      this.streamUrl = streamUrl;
      if (sampletteFrame) {
        sampletteFrame.removeAttribute("src");
        sampletteFrame.dataset.videoId = "";
        sampletteFrame.hidden = true;
      }
      this.stopYtTimePoll();

      let earlyReady = false;
      const blob = await this.fetchBlobProgressive(streamUrl, {
        signal: controller.signal,
        onProgress: (ratio) => {
          if (token !== this.downloadToken) {
            return;
          }
          this.downloadRatio = ratio < 0 ? this.downloadRatio : ratio;
          this.setFetchProgress(ratio);
          this.syncBufferedUi();
        },
        onEarlyBlob: async (partial) => {
          if (token !== this.downloadToken || earlyReady || this.recording) {
            return;
          }
          if (this.blobUrl) {
            URL.revokeObjectURL(this.blobUrl);
          }
          this.blobUrl = URL.createObjectURL(partial);
          await this.attachStream(this.blobUrl, {
            videoId,
            mode: "loaded",
            autoplay: false,
          });
          if (token !== this.downloadToken) {
            return;
          }
          earlyReady = true;
          // Unlock play/record as soon as the start can play.
          this.fetching = false;
          const maxSeek = this.bufferedEnd();
          const seekTo =
            maxSeek > 0.5 ? Math.min(resumeAt, Math.max(0, maxSeek - 0.2)) : 0;
          if (seekTo > 0) {
            await this.seekAudioTo(seekTo);
          }
          this.setStatus(`Ready · ${this.sampleLabel()}`);
          this.syncBufferedUi();
          this.syncUi();
          if (wasPlaying) {
            await this.play();
          }
        },
      });

      if (token !== this.downloadToken || controller.signal.aborted) {
        return;
      }

      // Swap to the complete file when download finishes (not mid-record).
      this.downloadRatio = 1;
      this.fetching = false;
      this.setFetchProgress(null);
      this.downloadAbort = null;
      if (this.recording) {
        this.pendingFullBlob = blob;
        this.syncBufferedUi();
        this.syncUi();
        return;
      }
      await this.applyFullBlob(blob, {
        videoId,
        resumeAt: Number(sampletteAudio?.currentTime) || resumeAt || 0,
        resumePlaying: this.playing || wasPlaying,
      });
    } catch (error) {
      const aborted =
        error?.name === "AbortError" || token !== this.downloadToken;
      if (this.downloadAbort === controller) {
        this.downloadAbort = null;
      }
      this.fetching = false;
      if (aborted) {
        this.setFetchProgress(null);
        this.syncUi();
        return;
      }
      this.downloadRatio = 1;
      this.setFetchProgress(null);
      if (!this.isLoaded()) {
        this.audioMode = "preview";
      }
      this.setStatus(error.message || "Fetch failed");
      this.syncUi();
      if (!this.isLoaded() && this.sample?.youtubeId) {
        this.loadYt(this.sample.youtubeId, {
          start: resumeAt,
          autoplay: false,
          mute: false,
        });
      }
    }
  },

  async applyFullBlob(
    blob,
    { videoId, resumeAt = 0, resumePlaying = false } = {}
  ) {
    if (!blob) {
      return;
    }
    this.pendingFullBlob = null;
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
    }
    this.blobUrl = URL.createObjectURL(blob);
    this.downloadRatio = 1;
    await this.attachStream(this.blobUrl, {
      videoId: videoId || this.sample?.youtubeId,
      mode: "loaded",
      autoplay: false,
    });
    if (resumeAt > 0) {
      await this.seekAudioTo(resumeAt);
    }
    this.setFetchProgress(null);
    this.setStatus(`Ready · ${this.sampleLabel()}`);
    this.syncBufferedUi();
    this.syncUi();
    if (resumePlaying) {
      await this.play();
    }
  },

  async play() {
    if (this.recording) {
      return;
    }
    if (!this.canUseLoadedAudio() && this.audioMode !== "preview") {
      return;
    }
    Nts.stopRadio();
    if (this.canUseLoadedAudio() || this.isLoaded()) {
      try {
        await Sampler.context().resume();
        Sampler.connectElement(sampletteAudio);
        await sampletteAudio.play();
        this.playing = true;
        this.startWave();
        this.startTransportTick();
        this.syncUi();
      } catch (error) {
        this.playing = false;
        this.setStatus(error.message || "Playback failed");
        this.syncUi();
      }
      return;
    }
    if (this.audioMode === "preview" && this.sample?.youtubeId) {
      this.ytCommand("playVideo");
      this.playing = true;
      this.syncUi();
    }
  },

  stopPlayback() {
    if (this.isLoaded()) {
      sampletteAudio?.pause();
      this.stopWave();
      this.syncTransportUi();
    } else {
      this.ytCommand("pauseVideo");
    }
    this.playing = false;
    this.syncUi();
  },

  async togglePlay() {
    if (this.recording) {
      await this.toggleRecord();
      return;
    }
    if (this.playing) {
      this.stopPlayback();
      return;
    }
    await this.play();
  },

  async pause() {
    if (this.recording) {
      await this.stopRecord();
    }
    this.stopPlayback();
  },

  scrubToRatio(ratio) {
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    let { duration } = this.currentPlayback();
    if (!(duration > 0) && this.audioMode === "preview") {
      this.ytCommand("getDuration");
      duration =
        this.normalizeDuration(this.ytDuration) ||
        this.normalizeDuration(this.sample?.duration);
    }
    if (!(duration > 0)) {
      return;
    }
    let next = clamped * duration;
    if (this.isLoaded() && sampletteAudio) {
      // Keep the playhead inside audio that's already available.
      const available = this.bufferedEnd();
      if (available > 0.25 && next > available - 0.12) {
        next = Math.max(0, available - 0.12);
        if (sampletteScrub) {
          sampletteScrub.value = String(Math.round((next / duration) * 1000));
        }
      }
      try {
        sampletteAudio.currentTime = next;
      } catch {
        // Ignore seek errors while buffering.
      }
    } else if (this.audioMode === "preview") {
      this.ytCurrentTime = next;
      // YouTube iframe API: seekTo(seconds, allowSeekAhead)
      this.ytCommand("seekTo", [next, true]);
      if (this.playing) {
        this.ytCommand("playVideo");
      }
    }
    if (samplettePos) {
      samplettePos.textContent = `${formatSeconds(next)} / ${formatSeconds(duration)}`;
    }
    if (sampletteTime && !this.recording) {
      sampletteTime.textContent = formatSeconds(next);
    }
    this.syncBufferedUi();
  },

  waitUntilPlaying() {
    if (!sampletteAudio.paused && sampletteAudio.readyState >= 2) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const onPlaying = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Samplette audio failed"));
      };
      const cleanup = () => {
        sampletteAudio.removeEventListener("playing", onPlaying);
        sampletteAudio.removeEventListener("error", onError);
      };
      sampletteAudio.addEventListener("playing", onPlaying);
      sampletteAudio.addEventListener("error", onError);
    });
  },

  async toggleRecord() {
    if (this.recording) {
      const elapsed = (performance.now() - this.recordStartedAt) / 1000;
      const resumeAt = Math.max(0, (this.recordStartAt || 0) + elapsed);
      await this.stopRecord();
      if (this.pendingFullBlob) {
        try {
          await this.applyFullBlob(this.pendingFullBlob, {
            videoId: this.sample?.youtubeId,
            resumeAt,
            resumePlaying: false,
          });
        } catch {
          // Keep the early blob if swap fails.
        }
      } else {
        try {
          await this.seekAudioTo(resumeAt);
        } catch {
          // Keep going.
        }
      }
      this.playing = false;
      this.syncUi();
      return;
    }
    await this.startRecord();
  },

  async startRecord() {
    if (!sampletteAudio.captureStream) {
      this.setStatus("Recording is not supported here");
      return;
    }
    if (!this.sample) {
      this.setStatus("Random a track first");
      return;
    }
    if (!this.canUseLoadedAudio() && !this.isLoaded()) {
      this.setStatus("Fetch the track before recording");
      return;
    }
    if (sampletteAudio.readyState < 2) {
      this.setStatus("Still buffering the start…");
      return;
    }
    const available = this.bufferedEnd();

    let startAt = Math.max(0, Number(sampletteAudio.currentTime) || 0);
    if (available > 0.35 && startAt > available - 0.2) {
      startAt = Math.max(0, available - 0.2);
    }
    this.playing = false;
    sampletteAudio.pause();
    this.setStatus(
      startAt > 0 ? `Recording from ${formatSeconds(startAt)}…` : "Recording…"
    );
    this.syncUi();
    try {
      await this.seekAudioTo(startAt);
      Sampler.beginCapture();
      this.startWave();
      const stream = sampletteAudio.captureStream();
      const mimeType = this.recordMimeType();
      this.chunks = [];
      this.recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      this.recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) {
          this.chunks.push(event.data);
        }
      });
      this.recorder.addEventListener(
        "stop",
        () => {
          this.finishRecord();
        },
        { once: true }
      );
      this.recorder.start(250);
      await sampletteAudio.play();
      await this.waitUntilPlaying();
    } catch (error) {
      this.recording = false;
      this.playing = false;
      this.stopWave();
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.stop();
      }
      this.recorder = null;
      this.setStatus(error.message || "Could not start recording");
      this.syncUi();
      return;
    }

    this.recording = true;
    this.playing = true;
    this.recordStartedAt = performance.now();
    this.recordStartAt = startAt;
    this.pendingTakeMeta = this.takeMetaFromSample(this.sample);
    this.startRecordClock();
    this.startTransportTick();
    this.setStatus(`Recording · ${this.sampleLabel()}`);
    this.syncUi();
  },

  startRecordClock() {
    this.stopRecordClock();
    const tick = () => {
      const elapsed = (performance.now() - this.recordStartedAt) / 1000;
      if (sampletteRecDot) {
        sampletteRecDot.hidden = false;
      }
      if (sampletteTime) {
        sampletteTime.textContent = formatSeconds(elapsed);
      }
      if (sampletteName) {
        sampletteName.textContent = this.sampleLabel();
      }
    };
    tick();
    this.recordTimer = setInterval(tick, 200);
  },

  stopRecordClock() {
    if (this.recordTimer !== null) {
      clearInterval(this.recordTimer);
      this.recordTimer = null;
    }
    if (sampletteRecDot) {
      sampletteRecDot.hidden = true;
    }
    if (sampletteTime && !this.recording) {
      sampletteTime.textContent = "";
    }
  },

  stopRecord() {
    this.stopRecordClock();
    sampletteAudio.pause();
    this.stopWave();
    if (!this.recorder || this.recorder.state === "inactive") {
      this.recording = false;
      this.syncUi();
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.recorder.addEventListener("stop", () => resolve(), { once: true });
      this.recorder.stop();
      this.recording = false;
      this.syncUi();
    });
  },
  async finishRecord() {
    // Snapshot before any await — sample/recorder can change while decoding.
    const label = this.sampleLabel();
    const meta = this.pendingTakeMeta || this.takeMetaFromSample(this.sample);
    this.pendingTakeMeta = null;
    const recordedAt = Date.now();
    const startedAt = this.recordStartedAt;
    const type = this.recorder?.mimeType || "audio/webm";
    const chunks = this.chunks.slice();
    this.chunks = [];
    this.recorder = null;

    if (!chunks.length) {
      return;
    }

    const blob = new Blob(chunks, { type });
    if (blob.size === 0) {
      return;
    }

    const bytes = await blob.arrayBuffer();
    const elapsed = (performance.now() - startedAt) / 1000;
    const item = await Sampler.loadBytes(
      bytes,
      label,
      elapsed,
      meta,
      recordedAt
    );
    if (item?.id) {
      const { Library } = await import("./library.js");
      Library.attachTakeMeta(item.id, meta, recordedAt);
    }
    if (sampletteTime) {
      sampletteTime.textContent = "";
    }
  },

  rememberSample(sample) {
    if (!sample?.id) {
      return;
    }
    this.recentIds = [
      sample.id,
      ...this.recentIds.filter((id) => id !== sample.id),
    ].slice(0, 64);
    this.history = [
      sample,
      ...this.history.filter((entry) => entry.id !== sample.id),
    ].slice(0, 40);
  },

  async random() {
    if (!window.daw?.samplette?.random) {
      this.setStatus("Samplette is unavailable");
      return;
    }
    const filters = this.currentFilters();
    const summary = this.filterSummary(filters);
    await this.stopRecord();
    this.clearAudio();
    Nts.stopRadio();
    this.filtersOpen = false;
    this.loading = true;
    this.playing = false;
    this.setStatus(summary ? `Filtering: ${summary}` : "Finding a track…");
    this.syncUi();
    try {
      const sample = await window.daw.samplette.random({
        filters,
        exclude: this.recentIds,
        previousIds: this.recentIds.slice(0, 16),
      });
      this.sample = sample;
      this.rememberSample(sample);
      this.loading = false;
      this.filtersOpen = false;
      this.audioMode = "preview";
      this.playing = true;
      this.ytCurrentTime = 0;
      this.ytDuration = Number(sample.duration) || 0;
      this.setStatus(
        summary ? `${this.sampleLabel()} · ${summary}` : this.sampleLabel()
      );
      this.syncUi();
    } catch (error) {
      this.loading = false;
      this.playing = false;
      this.setStatus(error.message || "Random failed");
      this.syncUi();
    }
  },
};

export function bindSamplette() {
  sampletteRandom?.addEventListener("click", () => Samplette.random());
  samplettePlay?.addEventListener("click", () => Samplette.togglePlay());
  sampletteFetch?.addEventListener("click", () => Samplette.fetchAudio());
  sampletteRecord?.addEventListener("click", () => Samplette.toggleRecord());
  sampletteFiltersBtn?.addEventListener("click", () =>
    Samplette.toggleFilters()
  );
  document.querySelectorAll(".samplette-filter-cat").forEach((button) => {
    button.addEventListener("click", () =>
      Samplette.setFilterCategory(button.dataset.filterCat)
    );
  });
  sampletteResetFilters?.addEventListener("click", () =>
    Samplette.resetFilters()
  );
  sampletteGenreSearch?.addEventListener("input", (event) => {
    Samplette.filterGenres(event.target.value);
  });
  sampletteStyleSearch?.addEventListener("input", (event) => {
    Samplette.filterStyles(event.target.value);
  });
  sampletteCountrySearch?.addEventListener("input", (event) => {
    Samplette.filterCountries(event.target.value);
  });
  sampletteKeySearch?.addEventListener("input", (event) => {
    Samplette.filterKeys(event.target.value);
  });
  for (const input of [
    sampletteMinBpm,
    sampletteMaxBpm,
    sampletteMinYear,
    sampletteMaxYear,
    sampletteMinViews,
    sampletteMaxViews,
    sampletteStrictGenre,
    sampletteExcludeGenre,
    sampletteStrictStyle,
    sampletteExcludeStyle,
    sampletteExcludeCountry,
    sampletteExcludeKey,
  ]) {
    input?.addEventListener("change", () => Samplette.syncUi());
    input?.addEventListener("input", () => Samplette.syncUi());
  }

  sampletteScrub?.addEventListener("pointerdown", () => {
    Samplette.scrubbing = true;
    if (
      Samplette.audioMode === "preview" &&
      !(Samplette.currentPlayback().duration > 0)
    ) {
      Samplette.ytCommand("getDuration");
    }
  });
  sampletteScrub?.addEventListener("input", () => {
    Samplette.scrubbing = true;
    const ratio = Number(sampletteScrub.value) / 1000;
    Samplette.scrubToRatio(ratio);
  });
  const endScrub = () => {
    if (!Samplette.scrubbing) {
      return;
    }
    const ratio = Number(sampletteScrub.value) / 1000;
    Samplette.scrubToRatio(ratio);
    Samplette.scrubbing = false;
    Samplette.syncTransportUi();
  };
  sampletteScrub?.addEventListener("pointerup", endScrub);
  sampletteScrub?.addEventListener("pointercancel", endScrub);
  sampletteScrub?.addEventListener("change", endScrub);
  window.addEventListener("pointerup", () => {
    if (Samplette.scrubbing) {
      endScrub();
    }
  });

  sampletteVolume?.addEventListener("input", () => {
    const value = Number(sampletteVolume.value) || 0;
    if (sampletteAudio) {
      sampletteAudio.volume = value;
    }
    Samplette.applyPreviewVolume();
  });
  if (sampletteAudio && sampletteVolume) {
    sampletteAudio.volume = Number(sampletteVolume.value) || 1;
  }

  sampletteAudio?.addEventListener("ended", () => {
    if (Samplette.recording) {
      Samplette.stopRecord();
      return;
    }
    Samplette.playing = false;
    Samplette.stopWave();
    Samplette.syncUi();
  });
  sampletteAudio?.addEventListener("play", () => {
    if (!Samplette.recording) {
      Samplette.playing = true;
      Samplette.syncUi();
    }
  });
  sampletteAudio?.addEventListener("pause", () => {
    if (!Samplette.recording && !Samplette.scrubbing) {
      Samplette.playing = false;
      Samplette.stopWave();
      Samplette.syncUi();
    }
  });
  for (const eventName of [
    "progress",
    "loadeddata",
    "canplay",
    "canplaythrough",
    "durationchange",
  ]) {
    sampletteAudio?.addEventListener(eventName, () => {
      Samplette.syncBufferedUi();
    });
  }
  sampletteHistory?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-history-id]");
    if (!button) {
      return;
    }
    Samplette.openHistory(button.dataset.historyId);
  });
  sampletteFrame?.addEventListener("load", () => {
    Samplette.ytListen();
    Samplette.startYtTimePoll();
  });
  window.addEventListener("message", (event) => Samplette.onYtMessage(event));
  Samplette.syncUi();
  Samplette.loadLovs();
}
