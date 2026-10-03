import { Nts } from "./nts.js";
import { Sampler } from "./sampler/core.js";
import { formatSeconds } from "./util.js";

const sampletteAudio = document.getElementById("sampletteAudio");
const sampletteRandom = document.getElementById("sampletteRandom");
const sampletteRecord = document.getElementById("sampletteRecord");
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
const sampletteThumb = document.getElementById("sampletteThumb");
const sampletteFrame = document.getElementById("sampletteFrame");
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
  filtersOpen: false,
  filterCategory: "genre",
  recorder: null,
  chunks: [],
  recordStartedAt: 0,
  recordTimer: null,
  waveRaf: null,
  recentIds: [],
  history: [],
  lovs: null,
  ytCurrentTime: 0,
  ytOrigin: "https://www.youtube-nocookie.com",
  ytTimePoll: null,
  recordStartAt: 0,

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
          ${sub ? `<span class="samplette-history-item-sub">${sub}</span>` : ""}
        </button>`;
      })
      .join("");
    sampletteHistory.innerHTML = `<div class="samplette-history-title">History</div>${items}`;
  },

  async openHistory(id) {
    const entry = this.history.find((row) => String(row.id) === String(id));
    if (!entry?.youtubeId || this.loading || this.recording) {
      return;
    }
    if (this.sample?.id === entry.id) {
      return;
    }
    await this.stopRecord();
    sampletteAudio.pause();
    sampletteAudio.removeAttribute("src");
    sampletteAudio.dataset.videoId = "";
    this.stopWave();
    this.stopYtTimePoll();
    Nts.stopRadio();
    this.filtersOpen = false;
    this.sample = entry;
    this.ytCurrentTime = 0;
    this.playing = true;
    if (sampletteFrame) {
      sampletteFrame.dataset.videoId = "";
    }
    this.setStatus(this.sampleLabel());
    this.syncUi();
  },

  syncMonitor() {
    const label = this.sampleLabel();
    if (sampletteIdle) {
      sampletteIdle.textContent = this.loading
        ? "Loading…"
        : this.sample
          ? label
          : "Pick filters, then Random";
    }
    if (sampletteName) {
      sampletteName.textContent = label;
    }
    const live = this.playing || this.recording;
    sampletteStage?.classList.toggle("is-live", live || Boolean(this.sample));
    sampletteStage?.classList.toggle("is-recording", this.recording);
    sampletteStage?.classList.toggle(
      "has-video",
      Boolean(this.sample?.youtubeId)
    );

    if (sampletteThumb) {
      if (this.sample?.thumb) {
        sampletteThumb.src = this.sample.thumb;
        sampletteThumb.hidden = false;
      } else {
        sampletteThumb.removeAttribute("src");
        sampletteThumb.hidden = true;
      }
    }
    if (sampletteFrame) {
      if (this.sample?.youtubeId) {
        if (sampletteFrame.dataset.videoId !== this.sample.youtubeId) {
          this.ytCurrentTime = 0;
          this.playing = true;
          this.loadYt(this.sample.youtubeId, {
            autoplay: true,
            mute: false,
          });
        }
        sampletteFrame.hidden = false;
      } else {
        sampletteFrame.removeAttribute("src");
        sampletteFrame.dataset.videoId = "";
        sampletteFrame.hidden = true;
        this.playing = false;
      }
    }
    if (!live && sampletteWaveCtx && sampletteWaveform) {
      sampletteWaveCtx.clearRect(
        0,
        0,
        sampletteWaveform.width,
        sampletteWaveform.height
      );
    }
    this.syncMeta();
  },

  syncUi() {
    sampletteRecord?.classList.toggle("is-recording", this.recording);
    sampletteRecord?.setAttribute(
      "aria-pressed",
      this.recording ? "true" : "false"
    );
    sampletteRecord &&
      (sampletteRecord.disabled = !this.sample || this.loading);
    sampletteRandom &&
      (sampletteRandom.disabled = this.loading || this.recording);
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

  ytEmbedUrl(videoId, { start = 0, autoplay = false, mute = false } = {}) {
    const params = new URLSearchParams({
      rel: "0",
      modestbranding: "1",
      controls: "1",
      enablejsapi: "1",
      playsinline: "1",
      origin: "https://samplette.io",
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
    const next = this.ytEmbedUrl(videoId, options);
    sampletteFrame.src = next;
    sampletteFrame.dataset.videoId = videoId;
    sampletteFrame.hidden = false;
  },

  freezeYtAt(seconds) {
    if (!this.sample?.youtubeId) {
      return;
    }
    const start = Math.max(0, Math.floor(Number(seconds) || 0));
    this.ytCurrentTime = start;
    // Reload paused + muted so YouTube audio cannot keep playing under fetch.
    this.loadYt(this.sample.youtubeId, {
      start,
      autoplay: false,
      mute: true,
    });
  },

  ytCommand(func, args = []) {
    if (!sampletteFrame?.contentWindow || !this.sample?.youtubeId) {
      return;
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
  },

  startYtTimePoll() {
    this.stopYtTimePoll();
    this.ytTimePoll = setInterval(() => {
      if (this.recording || !this.sample?.youtubeId) {
        return;
      }
      this.ytCommand("getCurrentTime");
    }, 250);
  },

  stopYtTimePoll() {
    if (this.ytTimePoll != null) {
      clearInterval(this.ytTimePoll);
      this.ytTimePoll = null;
    }
  },

  async captureYtTime() {
    this.ytCommand("getCurrentTime");
    await new Promise((resolve) => setTimeout(resolve, 120));
    return Math.max(0, Number(this.ytCurrentTime) || 0);
  },

  async seekAudioTo(time) {
    const target = Math.max(0, Number(time) || 0);
    if (target <= 0) {
      return;
    }
    if (sampletteAudio.readyState < 1) {
      await new Promise((resolve) => {
        sampletteAudio.addEventListener("loadedmetadata", resolve, {
          once: true,
        });
        setTimeout(resolve, 1000);
      });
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
      setTimeout(finish, 1000);
    });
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
    if (!data || typeof data !== "object") {
      return;
    }
    if (data.event === "onReady" || data.event === "initialDelivery") {
      this.ytListen();
      this.startYtTimePoll();
      return;
    }
    if (data.event === "infoDelivery" && data.info) {
      if (typeof data.info.currentTime === "number") {
        this.ytCurrentTime = data.info.currentTime;
      }
      if (typeof data.info.playerState === "number" && !this.recording) {
        this.playing = data.info.playerState === 1;
      }
      return;
    }
    if (data.event === "onVideoProgress" && typeof data.info === "number") {
      this.ytCurrentTime = data.info;
      return;
    }
    if (data.event === "onStateChange" && !this.recording) {
      const state =
        typeof data.info === "number" ? data.info : data.info?.playerState;
      this.playing = state === 1;
    }
  },

  async resolveAudioSrc(sample) {
    return window.daw.samplette.audioUrl(sample.youtubeId);
  },

  async play() {
    if (!this.sample?.youtubeId || this.recording) {
      return;
    }
    Nts.stopRadio();
    this.ytCommand("playVideo");
    this.playing = true;
  },

  stopPlayback() {
    if (this.recording) {
      sampletteAudio.pause();
      this.stopWave();
    } else {
      this.ytCommand("pauseVideo");
    }
    this.playing = false;
  },

  async pause() {
    if (this.recording) {
      await this.stopRecord();
    }
    this.stopPlayback();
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
      sampletteAudio.pause();
      this.stopWave();
      this.ytCurrentTime = resumeAt;
      this.playing = true;
      this.loadYt(this.sample.youtubeId, {
        start: resumeAt,
        autoplay: true,
        mute: false,
      });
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

    // Use last polled time, then freeze YouTube immediately so nothing keeps playing.
    const startAt = Math.max(0, Number(this.ytCurrentTime) || 0);
    this.freezeYtAt(startAt);
    this.playing = false;

    this.loading = true;
    this.setStatus(
      startAt > 0
        ? `Fetching audio from ${formatSeconds(startAt)}…`
        : "Fetching audio…"
    );
    this.syncUi();
    try {
      const src = await this.resolveAudioSrc(this.sample);
      sampletteAudio.src = src;
      sampletteAudio.dataset.videoId = this.sample.youtubeId;
      await new Promise((resolve, reject) => {
        const onReady = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error("Samplette audio failed"));
        };
        const cleanup = () => {
          sampletteAudio.removeEventListener("canplay", onReady);
          sampletteAudio.removeEventListener("error", onError);
        };
        sampletteAudio.addEventListener("canplay", onReady, { once: true });
        sampletteAudio.addEventListener("error", onError, { once: true });
        sampletteAudio.load();
      });
      await this.seekAudioTo(startAt);

      // Start capture and playback together once audio is ready at the right spot.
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
      this.loading = false;
      this.recording = false;
      this.stopWave();
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.stop();
      }
      this.recorder = null;
      this.loadYt(this.sample.youtubeId, {
        start: startAt,
        autoplay: true,
        mute: false,
      });
      this.playing = true;
      this.setStatus(error.message || "Could not start recording");
      this.syncUi();
      return;
    }

    this.loading = false;
    this.recording = true;
    this.playing = true;
    this.recordStartedAt = performance.now();
    this.recordStartAt = startAt;
    this.ytCurrentTime = startAt;
    this.startRecordClock();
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
    const type = this.recorder?.mimeType || "audio/webm";
    const blob = new Blob(this.chunks, { type });
    this.chunks = [];
    this.recorder = null;

    if (blob.size === 0) {
      return;
    }

    const bytes = await blob.arrayBuffer();
    const elapsed = (performance.now() - this.recordStartedAt) / 1000;
    await Sampler.loadBytes(bytes, this.sampleLabel(), elapsed);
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
    sampletteAudio.pause();
    sampletteAudio.removeAttribute("src");
    sampletteAudio.dataset.videoId = "";
    this.stopWave();
    this.stopYtTimePoll();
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
      this.playing = true;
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
  sampletteAudio?.addEventListener("ended", () => {
    if (!Samplette.recording) {
      return;
    }
    Samplette.playing = false;
    Samplette.stopWave();
    Samplette.syncUi();
  });
  sampletteFrame?.addEventListener("load", () => {
    Samplette.ytListen();
    Samplette.startYtTimePoll();
  });
  sampletteHistory?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-history-id]");
    if (!button) {
      return;
    }
    Samplette.openHistory(button.dataset.historyId);
  });
  window.addEventListener("message", (event) => Samplette.onYtMessage(event));
  Samplette.syncUi();
  Samplette.loadLovs();
}
