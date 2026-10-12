import { Nts } from "../nts.js";
import { Sampler } from "../editor/core.js";
import { Transport } from "../../arrangement/transport.js";
import { formatSeconds } from "../../shared/util.js";

const sampletteAudio = document.getElementById("sampletteAudio");
const sampletteRandom = document.getElementById("sampletteRandom");
const samplettePlay = document.getElementById("samplettePlay");
const sampletteFetch = document.getElementById("sampletteFetch");
const sampletteRecord = document.getElementById("sampletteRecord");
const sampletteFetchBar = document.getElementById("sampletteFetchBar");
const sampletteFetchFill = document.getElementById("sampletteFetchFill");
const sampletteFetchPct = document.getElementById("sampletteFetchPct");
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
const sampletteScrubDownloaded = document.getElementById(
  "sampletteScrubDownloaded"
);
const sampletteScrubAvailable = document.getElementById(
  "sampletteScrubAvailable"
);
const samplettePos = document.getElementById("samplettePos");
const sampletteMatchTempo = document.getElementById("sampletteMatchTempo");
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
const sampletteMatchKey = document.getElementById("sampletteMatchKey");
const sampletteMatchBpm = document.getElementById("sampletteMatchBpm");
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

const SAMPLETTE_NOTE_NAMES = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];

const SAMPLETTE_NOTE_TO_PC = {
  c: 0,
  "c#": 1,
  db: 1,
  d: 2,
  "d#": 3,
  eb: 3,
  e: 4,
  f: 5,
  "f#": 6,
  gb: 6,
  g: 7,
  "g#": 8,
  ab: 8,
  a: 9,
  "a#": 10,
  bb: 10,
  b: 11,
};

function parseSampletteKey(text) {
  if (text == null || text === "") {
    return null;
  }
  const idMatch = String(text).match(/^(\d+)-(0|1)$/);
  if (idMatch) {
    return { pc: Number(idMatch[1]) % 12, major: idMatch[2] === "1" };
  }
  const normalized = String(text)
    .trim()
    .toLowerCase()
    .replace(/♯/g, "#")
    .replace(/♭/g, "b")
    .replace(/\s+/g, " ");
  const match = normalized.match(/^([a-g](?:#|b)?)\s*(major|minor|maj|min)$/);
  if (!match) {
    return null;
  }
  const pc = SAMPLETTE_NOTE_TO_PC[match[1]];
  if (pc == null) {
    return null;
  }
  return { pc, major: match[2].startsWith("maj") };
}

function formatSampletteKey(key) {
  if (!key) {
    return null;
  }
  return `${SAMPLETTE_NOTE_NAMES[((key.pc % 12) + 12) % 12]} ${
    key.major ? "Major" : "Minor"
  }`;
}

export const Samplette = {
  sample: null,
  playing: false,
  recording: false,
  loading: false,
  fetching: false,
  endingRecord: false,
  /** 0–1 byte download progress. 1 = file fully downloaded + attached. */
  downloadRatio: 1,
  /** @type {AbortController | null} */
  downloadAbort: null,
  downloadToken: 0,
  /** Scrub time captured at Fetch (or updated while waiting). */
  playFromAt: 0,
  /** User hit Play while fetch still running / wants continue across chunks. */
  pendingPlay: false,
  /** Bytes in the blob currently on <audio> (playable while fetching). */
  attachedBytes: 0,
  /** Content-Length / estimated total for the in-flight download. */
  downloadTotalBytes: 0,
  /** Newest download snapshot (for grow-when-paused). */
  latestPartial: null,
  attachLock: false,
  /** @type {null | "preview" | "loaded"} */
  audioMode: null,
  streamUrl: null,
  blobUrl: null,
  scrubbing: false,
  filtersOpen: false,
  filterCategory: "genre",
  /** Skip history DOM rebuild when unchanged (syncUi hits this often). */
  historyFingerprint: "",
  /** @type {HTMLElement | null} */
  historyMarqueeItem: null,
  /** @type {{ wrap: HTMLElement, text: HTMLElement, anim: Animation | null }[]} */
  historyMarqueeRows: [],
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
  /** While recording, keep playback at original tempo. */
  auditionRatePaused: false,
  /** User toggled Match BPM audition on the controls button. */
  auditionMatchOn: false,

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
      "match-key": sampletteMatchKey?.value || "",
      "match-bpm": parseOptionalNumber(sampletteMatchBpm),
      topic: false,
      keywords: [],
    };
  },

  /** Target tempo: Match filter BPM, else session transport BPM. */
  matchTargetBpm() {
    const fromFilter = parseOptionalNumber(sampletteMatchBpm);
    if (fromFilter > 0) {
      return fromFilter;
    }
    const session = Number(Transport?.bpm);
    return session > 0 ? session : null;
  },

  sampleSourceBpm() {
    const bpm = Number(this.sample?.tempo ?? this.sample?.bpm);
    return bpm > 0 ? bpm : null;
  },

  /**
   * Rate to hear the sample at target tempo. null if not possible.
   */
  matchPlaybackRate() {
    const target = this.matchTargetBpm();
    const source = this.sampleSourceBpm();
    if (!(target > 0) || !(source > 0)) {
      return null;
    }
    const rate = target / source;
    if (!Number.isFinite(rate) || rate <= 0) {
      return null;
    }
    return Math.min(4, Math.max(0.25, rate));
  },

  matchLandedKeyLabel() {
    const rate = this.matchPlaybackRate();
    const sourceKey = parseSampletteKey(this.sample?.key);
    if (!(rate > 0) || !sourceKey) {
      return null;
    }
    const shift = Math.round(12 * Math.log2(rate));
    return formatSampletteKey({
      pc: (((sourceKey.pc + shift) % 12) + 12) % 12,
      major: sourceKey.major,
    });
  },

  /** Snap to YouTube's discrete playback rates. */
  nearestYtPlaybackRate(rate) {
    const allowed = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    let best = 1;
    let bestDist = Infinity;
    for (const value of allowed) {
      const dist = Math.abs(value - rate);
      if (dist < bestDist) {
        best = value;
        bestDist = dist;
      }
    }
    return best;
  },

  toggleMatchTempo() {
    if (!(this.matchPlaybackRate() > 0)) {
      this.setStatus("Need track tempo to match BPM");
      return;
    }
    this.auditionMatchOn = !this.auditionMatchOn;
    this.applyMatchPlaybackRate();
    this.syncUi();
  },

  applyMatchPlaybackRate({ forceOriginal = false } = {}) {
    const useMatch =
      !forceOriginal &&
      !this.recording &&
      !this.auditionRatePaused &&
      this.auditionMatchOn;
    const rate = useMatch ? (this.matchPlaybackRate() ?? 1) : 1;
    if (sampletteAudio) {
      try {
        sampletteAudio.playbackRate = rate;
        sampletteAudio.defaultPlaybackRate = rate;
      } catch {
        // Ignore.
      }
    }
    if (!this.isLoaded() && this.audioMode === "preview") {
      this.ytCommand("setPlaybackRate", [this.nearestYtPlaybackRate(rate)]);
    }
    this.syncMatchTempoUi();
    return rate;
  },

  syncMatchTempoUi() {
    if (!sampletteMatchTempo) {
      return;
    }
    const target = this.matchTargetBpm();
    const rate = this.matchPlaybackRate();
    const canMatch =
      rate != null && !(this.recording || this.auditionRatePaused);
    const bpmLabel = target > 0 ? Math.round(target) : "—";
    const on = Boolean(this.auditionMatchOn && canMatch);
    sampletteMatchTempo.disabled = !canMatch;
    sampletteMatchTempo.classList.toggle("is-active", on);
    sampletteMatchTempo.setAttribute("aria-pressed", on ? "true" : "false");
    sampletteMatchTempo.textContent = on
      ? `Matching ${bpmLabel} BPM`
      : `Match ${bpmLabel} BPM`;
    const landed = this.matchLandedKeyLabel();
    sampletteMatchTempo.title = canMatch
      ? on
        ? `Playing at ${bpmLabel} BPM (${rate.toFixed(2)}×)${
            landed ? ` · ${landed}` : ""
          }. Click to restore original tempo.`
        : `Speed up or slow down to ${bpmLabel} BPM${
            landed ? ` (${landed})` : ""
          }`
      : "Needs a track with tempo metadata";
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
    if (filters["match-key"] && filters["match-bpm"] != null) {
      const entry = this.lovs?.keys?.find(
        (row) => row.id === filters["match-key"]
      );
      parts.push(
        `match ${(entry?.label || filters["match-key"]).toLowerCase()} @ ${filters["match-bpm"]} BPM`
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
      (() => {
        if (!this.auditionMatchOn) {
          return "";
        }
        const rate = this.matchPlaybackRate();
        const target = this.matchTargetBpm();
        if (!(rate > 0) || !(target > 0) || Math.abs(rate - 1) < 0.005) {
          return "";
        }
        const landed = this.matchLandedKeyLabel();
        const label = landed
          ? `${landed} @ ${Math.round(target)} BPM`
          : `${Math.round(target)} BPM`;
        return this.metaRow("At match", `${label} · ×${rate.toFixed(2)}`);
      })(),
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

  stopHistoryMarquee() {
    for (const row of this.historyMarqueeRows) {
      try {
        row.anim?.cancel();
      } catch {
        // Ignore.
      }
      row.anim = null;
      row.wrap.classList.remove("is-sliding");
      row.text.style.display = "";
      row.text.style.maxWidth = "";
      row.text.style.overflow = "";
      row.text.style.textOverflow = "";
      row.text.style.transform = "";
    }
    this.historyMarqueeRows = [];
    this.historyMarqueeItem = null;
  },

  startHistoryMarquee(item) {
    if (!item || this.historyMarqueeItem === item) {
      return;
    }
    this.stopHistoryMarquee();
    this.historyMarqueeItem = item;
    const rows = [
      {
        wrap: item.querySelector(".samplette-history-item-title"),
        text: item.querySelector(".samplette-history-item-title-text"),
        anim: null,
      },
      {
        wrap: item.querySelector(".samplette-history-item-sub"),
        text: item.querySelector(".samplette-history-item-sub-text"),
        anim: null,
      },
    ].filter((row) => row.wrap && row.text);

    for (const row of rows) {
      row.wrap.classList.add("is-sliding");
      row.text.style.display = "inline-block";
      row.text.style.maxWidth = "none";
      row.text.style.overflow = "visible";
      row.text.style.textOverflow = "clip";
      const overflow = Math.ceil(row.text.scrollWidth - row.wrap.clientWidth);
      if (overflow <= 1) {
        row.wrap.classList.remove("is-sliding");
        row.text.style.display = "";
        row.text.style.maxWidth = "";
        row.text.style.overflow = "";
        row.text.style.textOverflow = "";
        continue;
      }
      const duration = Math.max(2200, Math.min(12000, (overflow / 40) * 1000));
      row.anim = row.text.animate(
        [
          { transform: "translateX(0)" },
          { transform: `translateX(-${overflow}px)` },
        ],
        {
          duration,
          delay: 200,
          easing: "linear",
          direction: "alternate",
          iterations: Infinity,
        }
      );
      this.historyMarqueeRows.push(row);
    }
  },

  syncHistory() {
    if (!sampletteHistory) {
      return;
    }
    const show = !this.filtersOpen && this.history.length > 0;
    const currentId = this.sample?.id;
    const fingerprint = `${show ? 1 : 0}|${currentId ?? ""}|${this.history
      .map(
        (entry) =>
          `${entry.id}\t${entry.title || ""}\t${entry.artist || ""}\t${entry.channel || ""}\t${entry.release || ""}`
      )
      .join("\n")}`;
    if (fingerprint === this.historyFingerprint) {
      sampletteHistory.toggleAttribute("hidden", !show);
      return;
    }
    this.historyFingerprint = fingerprint;
    this.stopHistoryMarquee();
    sampletteHistory.toggleAttribute("hidden", !show);
    if (!show) {
      sampletteHistory.innerHTML = "";
      return;
    }
    const items = this.history
      .map((entry) => {
        const title = this.escapeHtml(entry.title || "Untitled");
        const sub = this.escapeHtml(
          entry.artist || entry.channel || entry.release || ""
        );
        const current = entry.id === currentId ? " is-current" : "";
        return `<button type="button" class="samplette-history-item${current}" data-history-id="${this.escapeHtml(String(entry.id))}" title="${title}">
          <span class="samplette-history-item-title"><span class="samplette-history-item-title-text">${title}</span></span>
          ${sub ? `<span class="samplette-history-item-sub"><span class="samplette-history-item-sub-text">${sub}</span></span>` : ""}
        </button>`;
      })
      .join("");
    sampletteHistory.innerHTML = `<div class="samplette-history-title">History</div><div class="samplette-history-list">${items}</div>`;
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

  bufferedEnd() {
    return this.loadedMediaEnd();
  },

  /** Estimated total bytes for the in-flight download. */
  downloadTotalEstimate() {
    if (this.downloadTotalBytes > 0) {
      return this.downloadTotalBytes;
    }
    if (this.latestPartial?.size > 0 && this.downloadRatio > 0.01) {
      return this.latestPartial.size / this.downloadRatio;
    }
    return 0;
  },

  /**
   * Playable fraction of the file while fetching.
   * Uses attached bytes (what's on <audio>), not download % and not
   * media.duration (partial m4a often reports the full song length).
   */
  bufferedRatio() {
    if (!this.fetching || !(this.attachedBytes > 0)) {
      return 0;
    }
    const total = this.downloadTotalEstimate();
    if (!(total > 0)) {
      return 0;
    }
    return Math.max(0, Math.min(1, this.attachedBytes / total));
  },

  /** Downloaded fraction while fetching (may be ahead of playable). */
  downloadedRatio() {
    if (!this.fetching) {
      return 0;
    }
    if (this.downloadRatio > 0) {
      return Math.max(0, Math.min(1, this.downloadRatio));
    }
    const total = this.downloadTotalEstimate();
    if (total > 0 && this.latestPartial?.size > 0) {
      return Math.max(0, Math.min(1, this.latestPartial.size / total));
    }
    return 0;
  },

  canUseLoadedAudio() {
    // Attached blob is enough — don't wait for readyState>=2 (often only
    // after Play has already started buffering).
    return (
      this.isLoaded() &&
      Boolean(sampletteAudio?.src || sampletteAudio?.currentSrc)
    );
  },

  async ensureAudioCanPlay(timeoutMs = 8000) {
    if (!sampletteAudio || !this.isLoaded()) {
      return false;
    }
    if (sampletteAudio.readyState >= 2) {
      return true;
    }
    try {
      await this.waitForAudioEvent("canplay", timeoutMs);
      return true;
    } catch {
      return sampletteAudio.readyState >= 1;
    }
  },

  scrubSeconds() {
    if (this.isLoaded() && sampletteAudio) {
      return Math.max(0, Number(sampletteAudio.currentTime) || 0);
    }
    if (this.fetching) {
      return Math.max(0, this.playFromAt || 0);
    }
    if (sampletteScrub && this.trackDuration() > 0) {
      const ratio = Number(sampletteScrub.value) / 1000;
      if (Number.isFinite(ratio)) {
        return Math.max(0, ratio * this.trackDuration());
      }
    }
    return Math.max(0, Number(this.ytCurrentTime) || 0);
  },

  syncBufferedUi() {
    const show = this.fetching;
    const playable = show ? this.bufferedRatio() : 0;
    const downloaded = show ? this.downloadedRatio() : 0;
    // Green never exceeds white.
    const playablePct = `${(Math.min(playable, downloaded) * 100).toFixed(2)}%`;
    const downloadedPct = `${(downloaded * 100).toFixed(2)}%`;
    if (sampletteScrubDownloaded) {
      sampletteScrubDownloaded.style.width = downloadedPct;
      sampletteScrubDownloaded.hidden = !show || downloaded <= 0;
      sampletteScrubDownloaded.classList.toggle(
        "is-active",
        show && downloaded > 0
      );
    }
    if (sampletteScrubAvailable) {
      sampletteScrubAvailable.style.width = playablePct;
      sampletteScrubAvailable.hidden = !show || playable <= 0;
      sampletteScrubAvailable.classList.toggle(
        "is-active",
        show && playable > 0
      );
    }
    sampletteScrub?.style.setProperty("--buffered", playablePct);
    sampletteScrub?.style.setProperty("--downloaded", downloadedPct);
    sampletteScrub?.classList.toggle("is-partial", show);
    sampletteScrub
      ?.closest(".samplette-scrub-wrap")
      ?.classList.toggle("is-fetching", show);
    if (this.fetching) {
      this.setFetchProgress(this.downloadRatio > 0 ? this.downloadRatio : -1);
      const n = Math.round(Math.max(0, this.downloadRatio) * 100);
      this.setStatus(
        this.pendingPlay
          ? `Fetching · ${n}% · play when ready…`
          : `Fetching · ${n}% · ${this.sampleLabel()}`
      );
    } else {
      this.setFetchProgress(null);
    }
  },

  loadedMediaEnd() {
    if (!sampletteAudio || !this.isLoaded()) {
      return 0;
    }
    const d = Number(sampletteAudio.duration);
    if (Number.isFinite(d) && d > 0) {
      return d;
    }
    const ranges = sampletteAudio.buffered;
    if (ranges?.length) {
      return ranges.end(ranges.length - 1);
    }
    return 0;
  },

  abortDownload() {
    this.downloadToken += 1;
    if (this.downloadAbort) {
      try {
        this.downloadAbort.abort();
      } catch {
        // Ignore.
      }
      this.downloadAbort = null;
    }
    this.fetching = false;
    this.downloadRatio = 1;
    this.downloadTotalBytes = 0;
    this.pendingPlay = false;
    this.latestPartial = null;
    this.attachedBytes = 0;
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
    if (sampletteAudio) {
      sampletteAudio.playbackRate = 1;
      sampletteAudio.defaultPlaybackRate = 1;
      sampletteAudio.removeAttribute("src");
      sampletteAudio.dataset.videoId = "";
      sampletteAudio.load?.();
    }
    this.auditionRatePaused = false;
    this.syncMatchTempoUi();
    if (sampletteFrame) {
      sampletteFrame.removeAttribute("src");
      sampletteFrame.dataset.videoId = "";
      sampletteFrame.hidden = true;
    }
    this.streamUrl = null;
    this.audioMode = null;
    this.playing = false;
    this.pendingPlay = false;
    this.playFromAt = 0;
    this.attachedBytes = 0;
    this.downloadTotalBytes = 0;
    this.latestPartial = null;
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
      if (sampletteFetchPct) {
        sampletteFetchPct.textContent = "";
      }
      return;
    }
    sampletteFetchBar.hidden = false;
    if (ratio < 0) {
      sampletteFetchBar.classList.add("is-indeterminate");
      sampletteFetchFill.style.width = "40%";
      if (sampletteFetchPct) {
        sampletteFetchPct.textContent = "…";
      }
      return;
    }
    const pct = Math.max(0, Math.min(100, ratio * 100));
    sampletteFetchBar.classList.remove("is-indeterminate");
    sampletteFetchFill.style.width = `${pct}%`;
    if (sampletteFetchPct) {
      sampletteFetchPct.textContent = `${Math.round(pct)}%`;
    }
  },

  syncMonitor() {
    const label = this.sampleLabel();
    if (sampletteIdle) {
      sampletteIdle.textContent = this.fetching
        ? this.downloadRatio > 0
          ? `Fetching ${Math.round(this.downloadRatio * 100)}%…`
          : "Fetching audio…"
        : this.loading
          ? "Loading…"
          : this.sample
            ? label
            : "Pick filters, then Random";
    }
    if (sampletteName) {
      sampletteName.textContent = label;
    }
    const loaded = this.isLoaded();
    // Preview only when not fetching and not loaded — never fight the download.
    const preview =
      Boolean(this.sample?.youtubeId) && !loaded && !this.fetching;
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
          this.ytDuration = this.normalizeDuration(this.sample.duration) || 0;
          this.playing = true;
          this.audioMode = "preview";
          this.loadYt(this.sample.youtubeId, {
            autoplay: true,
            mute: false,
          });
        }
        sampletteFrame.hidden = false;
      } else if (this.fetching || loaded) {
        // Hide YT while downloading / playing fetched audio — do not reload it.
        sampletteFrame.hidden = true;
        if (this.fetching) {
          sampletteFrame.removeAttribute("src");
          sampletteFrame.dataset.videoId = "";
        }
      } else {
        sampletteFrame.removeAttribute("src");
        sampletteFrame.dataset.videoId = "";
        sampletteFrame.hidden = true;
      }
    }

    const showTransport =
      (preview || loaded || this.fetching) &&
      !this.filtersOpen &&
      Boolean(this.sample);
    if (sampletteTransport) {
      sampletteTransport.hidden = !showTransport;
    }
    if (sampletteScrub) {
      // Scrub works in preview, during fetch (sets start point), and when loaded.
      sampletteScrub.disabled = !this.sample || this.filtersOpen;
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
      const mediaDuration = Number(sampletteAudio.duration);
      const sampleDuration = this.normalizeDuration(this.sample?.duration);
      return {
        current: Math.max(0, Number(sampletteAudio.currentTime) || 0),
        duration:
          Number.isFinite(mediaDuration) && mediaDuration > 0
            ? mediaDuration
            : sampleDuration || 0,
      };
    }
    if (this.fetching) {
      return {
        current: Math.max(0, this.playFromAt || 0),
        duration:
          this.normalizeDuration(this.sample?.duration) ||
          this.normalizeDuration(this.ytDuration),
      };
    }
    return {
      current: Math.max(0, Number(this.ytCurrentTime) || 0),
      duration:
        this.normalizeDuration(this.ytDuration) ||
        this.normalizeDuration(this.sample?.duration),
    };
  },

  syncTransportUi() {
    if (
      this.filtersOpen ||
      (!this.isLoaded() && this.audioMode !== "preview" && !this.fetching)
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
    this.syncMatchTempoUi();
    this.syncBufferedUi();
  },

  syncUi() {
    this.applyMatchPlaybackRate();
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
        (!hasSample && !canPlay) ||
        (!streamReady && !canPlay && !this.fetching);
    }

    if (sampletteFetch) {
      const pct = Math.round(Math.max(0, this.downloadRatio) * 100);
      const done = loaded && !this.fetching;
      sampletteFetch.disabled =
        !hasSample || this.loading || this.recording || done;
      sampletteFetch.classList.toggle("is-ready", done);
      sampletteFetch.textContent = done
        ? "Fetched"
        : this.fetching
          ? this.downloadRatio > 0
            ? `${pct}%`
            : "Fetching…"
          : "Fetch";
    }

    sampletteRecord?.classList.toggle("is-recording", this.recording);
    sampletteRecord?.setAttribute(
      "aria-pressed",
      this.recording ? "true" : "false"
    );
    if (sampletteRecord) {
      // Record once something is attached (even mid-download / before play).
      const canRecord =
        streamReady ||
        (this.isLoaded() && Boolean(sampletteAudio)) ||
        (this.fetching && this.latestPartial?.size > 0);
      sampletteRecord.disabled =
        this.loading || (!canRecord && !this.recording);
    }

    if (sampletteRandom) {
      sampletteRandom.disabled = this.loading || this.recording;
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
        (filters["min-views"] != null || filters["max-views"] != null ? 1 : 0) +
        (filters["match-key"] && filters["match-bpm"] != null ? 1 : 0);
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
      sampletteMatchBpm,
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
    if (sampletteMatchKey) {
      sampletteMatchKey.value = "";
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
      fillSelect(
        sampletteMatchKey,
        [{ id: "", label: "Select key…" }, ...(this.lovs.keys || [])],
        { valueKey: "id", labelKey: "label" }
      );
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
        (this.isLoaded() || this.audioMode === "preview" || this.fetching)
      ) {
        this.syncTransportUi();
      } else if (this.fetching) {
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
    this.applyMatchPlaybackRate();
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

  /**
   * Put a download snapshot on <audio>. Partial keeps fetching/% going;
   * final clears the download UI.
   */
  async attachBlob(blob, { videoId, startAt = 0, final = false } = {}) {
    if (!blob || this.attachLock) {
      return false;
    }
    if (!final && blob.size <= this.attachedBytes) {
      return false;
    }
    // Never remount while audio is actively playing.
    if (!final && this.isLoaded() && sampletteAudio && !sampletteAudio.paused) {
      this.latestPartial = blob;
      return false;
    }
    this.attachLock = true;
    const url = URL.createObjectURL(blob);
    try {
      sampletteAudio.src = url;
      sampletteAudio.dataset.videoId = videoId || this.sample?.youtubeId || "";
      sampletteAudio.preload = "auto";
      sampletteAudio.load();
      await this.waitForAudioEvent("canplay", final ? 20000 : 4000);
      if (this.blobUrl && this.blobUrl !== url) {
        URL.revokeObjectURL(this.blobUrl);
      }
      this.blobUrl = url;
      this.attachedBytes = blob.size;
      this.latestPartial = blob;
      this.audioMode = "loaded";
      if (final) {
        this.downloadRatio = 1;
        this.fetching = false;
      }
      // Only seek into the range this snapshot can actually play.
      const duration = Number(sampletteAudio.duration) || 0;
      let target = Math.max(0, Number(startAt) || 0);
      if (!(duration > 0) || target >= duration - 0.05) {
        target = 0;
      }
      try {
        sampletteAudio.currentTime = target;
      } catch {
        // Ignore.
      }
      if (target > 0.05) {
        try {
          await this.seekAudioTo(target);
        } catch {
          // Ignore.
        }
      }
      this.applyMatchPlaybackRate();
      this.startTransportTick();
      this.syncBufferedUi();
      this.syncUi();
      return true;
    } catch {
      URL.revokeObjectURL(url);
      return false;
    } finally {
      this.attachLock = false;
    }
  },

  /** Attach newest bytes when idle; start play if user already pressed Play. */
  async maybeAttachPartial(partial, videoId) {
    if (!partial || this.recording) {
      return false;
    }
    this.latestPartial = partial;
    if (this.isLoaded() && sampletteAudio && !sampletteAudio.paused) {
      return false;
    }
    // Continue from where we left off inside the growing file (bytes from 0).
    const startAt = this.isLoaded()
      ? Number(sampletteAudio.currentTime) || 0
      : 0;
    const ok = await this.attachBlob(partial, {
      videoId,
      startAt,
      final: false,
    });
    if (ok && this.pendingPlay) {
      await this.playLoaded(startAt);
    }
    return ok;
  },

  async fetchBlob(url, { onProgress, onChunk, signal } = {}) {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new Error(`Fetch failed (${response.status})`);
    }
    const total = Number(response.headers.get("content-length")) || 0;
    const mime = response.headers.get("content-type") || "audio/mpeg";
    if (!response.body) {
      onProgress?.(-1, 0);
      const blob = await response.blob();
      onProgress?.(1, blob.size || total);
      await onChunk?.(blob);
      return blob;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    let softTotal = 0;
    // Try attaching as soon as a tiny header+audio slice exists.
    let nextChunkAt = 16 * 1024;
    let chunkPending = false;

    const emitChunk = () => {
      if (!onChunk || chunkPending || received < nextChunkAt) {
        return;
      }
      chunkPending = true;
      const snapshot = new Blob(chunks, { type: mime });
      Promise.resolve(onChunk(snapshot))
        .then((ok) => {
          // Retry soon if not playable yet; otherwise grow in ~64KB steps.
          nextChunkAt = received + (ok === false ? 16 * 1024 : 64 * 1024);
        })
        .catch(() => {
          nextChunkAt = received + 16 * 1024;
        })
        .finally(() => {
          chunkPending = false;
        });
    };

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
      if (total > 0) {
        onProgress?.(Math.min(0.99, received / total), total);
      } else {
        softTotal = Math.max(softTotal, received * 1.35, 512 * 1024);
        onProgress?.(Math.min(0.95, received / softTotal), softTotal);
      }
      emitChunk();
    }
    onProgress?.(1, total > 0 ? total : received);
    return new Blob(chunks, { type: mime });
  },

  isUnavailableVideoError(error) {
    const msg = String(error?.message || error || "").toLowerCase();
    return (
      msg.includes("not available") ||
      msg.includes("unavailable") ||
      msg.includes("private video") ||
      msg.includes("video has been removed") ||
      msg.includes("age-restricted") ||
      msg.includes("copyright")
    );
  },

  friendlyFetchError(error) {
    const msg = String(error?.message || error || "Fetch failed");
    return (
      msg
        .replace(/^Error invoking remote method '[^']+':\s*Error:\s*/i, "")
        .replace(/^ERROR:\s*/i, "")
        .replace(/^\[youtube\]\s*[\w-]+:\s*/i, "")
        .trim() || "Fetch failed"
    );
  },

  async fetchAudio({ skipRetry = 0 } = {}) {
    if (!this.sample?.youtubeId || this.recording) {
      return;
    }
    if (this.isLoaded() && !this.fetching && this.downloadRatio >= 0.995) {
      return;
    }
    const scrubAt = this.scrubSeconds();
    this.abortDownload();
    const videoId = this.sample.youtubeId;
    const token = this.downloadToken;
    const controller = new AbortController();
    this.downloadAbort = controller;
    this.fetching = true;
    this.downloadRatio = 0;
    this.downloadTotalBytes = 0;
    this.pendingPlay = false;
    this.playFromAt = scrubAt;
    this.playing = false;
    this.attachedBytes = 0;
    this.latestPartial = null;
    this.ytCommand("pauseVideo");
    this.stopYtTimePoll();
    sampletteAudio?.pause();
    this.stopWave();
    this.setFetchProgress(-1);
    this.setStatus(`Fetching · ${this.sampleLabel()}`);
    this.startTransportTick();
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

      const blob = await this.fetchBlob(streamUrl, {
        signal: controller.signal,
        onProgress: (ratio, totalBytes = 0) => {
          if (token !== this.downloadToken) {
            return;
          }
          if (ratio >= 0) {
            this.downloadRatio = ratio;
          }
          if (totalBytes > 0) {
            this.downloadTotalBytes = totalBytes;
          }
          this.syncBufferedUi();
          if (sampletteFetch) {
            const pct = Math.round(Math.max(0, this.downloadRatio) * 100);
            sampletteFetch.textContent =
              this.downloadRatio > 0 ? `${pct}%` : "Fetching…";
          }
        },
        onChunk: async (partial) => {
          if (token !== this.downloadToken) {
            return false;
          }
          return this.maybeAttachPartial(partial, videoId);
        },
      });

      if (token !== this.downloadToken || controller.signal.aborted) {
        return;
      }

      this.downloadAbort = null;
      const mediaTime = Number(sampletteAudio?.currentTime);
      const resumeAt = this.isLoaded()
        ? Number.isFinite(mediaTime)
          ? mediaTime
          : this.playFromAt
        : this.playFromAt;
      // Final attach — only if paused / not yet loaded (don't cut mid-play).
      if (!this.isLoaded() || sampletteAudio.paused || this.recording) {
        await this.attachBlob(blob, {
          videoId,
          startAt: resumeAt,
          final: true,
        });
      } else {
        // Playing through last partial — mark done when it ends/pauses.
        this.latestPartial = blob;
        this.downloadRatio = 1;
        this.fetching = false;
      }
      this.setFetchProgress(null);
      this.setStatus(`Ready · ${this.sampleLabel()}`);
      this.syncUi();
      if (this.pendingPlay) {
        this.pendingPlay = false;
        await this.playLoaded(resumeAt);
      }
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
      if (this.isUnavailableVideoError(error) && skipRetry < 4) {
        this.setStatus("Video unavailable — trying another…");
        this.syncUi();
        await this.random();
        if (this.sample?.youtubeId && this.sample.youtubeId !== videoId) {
          await this.fetchAudio({ skipRetry: skipRetry + 1 });
        }
        return;
      }
      if (!this.isLoaded()) {
        this.audioMode = "preview";
      }
      this.setStatus(this.friendlyFetchError(error));
      this.syncUi();
      if (!this.isLoaded() && this.sample?.youtubeId) {
        this.loadYt(this.sample.youtubeId, {
          start: scrubAt,
          autoplay: false,
          mute: false,
        });
      }
    }
  },

  async playLoaded(seekTo) {
    if (!this.canUseLoadedAudio()) {
      return false;
    }
    if (!(await this.ensureAudioCanPlay())) {
      this.setStatus("Audio not ready yet");
      return false;
    }
    const duration = Number(sampletteAudio.duration) || 0;
    let target = Math.max(0, Number(seekTo) || 0);
    // Stay inside the currently attached chunk.
    if (!(duration > 0) || target >= duration - 0.05) {
      target = 0;
    } else {
      target = Math.min(target, Math.max(0, duration - 0.05));
    }
    try {
      if (Math.abs((Number(sampletteAudio.currentTime) || 0) - target) > 0.15) {
        await this.seekAudioTo(target);
      }
      await Sampler.context().resume();
      Sampler.connectElement(sampletteAudio);
      this.applyMatchPlaybackRate();
      await sampletteAudio.play();
      this.playing = true;
      this.startWave();
      this.startTransportTick();
      const pct = Math.round(Math.max(0, this.downloadRatio) * 100);
      const rate =
        this.auditionMatchOn && !this.auditionRatePaused
          ? this.matchPlaybackRate()
          : null;
      const rateNote =
        rate != null && Math.abs(rate - 1) > 0.005
          ? ` · ×${rate.toFixed(2)}→${Math.round(this.matchTargetBpm())}`
          : "";
      this.setStatus(
        this.fetching
          ? `Playing · ${pct}%${rateNote} · ${this.sampleLabel()}`
          : `Playing${rateNote} · ${this.sampleLabel()}`
      );
      this.syncUi();
      return true;
    } catch (error) {
      this.playing = false;
      this.setStatus(error.message || "Playback failed");
      this.syncUi();
      return false;
    }
  },

  async play() {
    if (this.recording) {
      return;
    }
    Nts.stopRadio();
    this.pendingPlay = true;
    samplettePlay?.classList.toggle("is-active", true);

    // Force-attach whatever bytes we already have, then play that slice.
    if (
      this.fetching &&
      !this.canUseLoadedAudio() &&
      this.latestPartial &&
      !this.attachLock
    ) {
      await this.maybeAttachPartial(this.latestPartial, this.sample?.youtubeId);
    }

    if (this.canUseLoadedAudio()) {
      // Play the attached slice from the start of what's available (or resume).
      const t = Number(sampletteAudio.currentTime) || 0;
      const duration = Number(sampletteAudio.duration) || 0;
      const startAt = t > 0.05 && t < duration - 0.1 ? t : 0;
      await this.playLoaded(startAt);
      return;
    }

    if (this.fetching) {
      this.setStatus(`Fetching · play when ready… · ${this.sampleLabel()}`);
      this.syncUi();
      return;
    }

    this.pendingPlay = false;
    if (this.sample?.youtubeId) {
      this.audioMode = "preview";
      if (
        !sampletteFrame?.src ||
        sampletteFrame.dataset.videoId !== this.sample.youtubeId
      ) {
        this.loadYt(this.sample.youtubeId, {
          start: this.ytCurrentTime || 0,
          autoplay: true,
          mute: false,
        });
      } else {
        this.ytCommand("playVideo");
      }
      this.applyMatchPlaybackRate();
      this.playing = true;
      this.syncUi();
    }
  },

  stopPlayback() {
    this.pendingPlay = false;
    if (this.isLoaded()) {
      try {
        sampletteAudio?.pause();
      } catch {
        // Ignore.
      }
      this.stopWave();
      // While paused, pull in any newer downloaded chunk.
      if (this.latestPartial && this.latestPartial.size > this.attachedBytes) {
        const at = Number(sampletteAudio.currentTime) || this.playFromAt;
        Promise.resolve(
          this.attachBlob(this.latestPartial, {
            videoId: this.sample?.youtubeId,
            startAt: at,
            final: this.downloadRatio >= 0.995 && !this.fetching,
          })
        ).catch(() => {});
      }
    } else {
      this.ytCommand("pauseVideo");
    }
    this.playing = false;
    this.syncTransportUi();
    this.syncUi();
  },

  async togglePlay() {
    if (this.recording) {
      await this.toggleRecord();
      return;
    }
    // One click pauses whether we're playing or only queued (pendingPlay).
    if (this.playing || this.pendingPlay || !sampletteAudio?.paused) {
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
    if (!(duration > 0)) {
      if (this.audioMode === "preview") {
        this.ytCommand("getDuration");
      }
      duration =
        this.normalizeDuration(this.ytDuration) ||
        this.normalizeDuration(this.sample?.duration);
    }
    if (!(duration > 0)) {
      return;
    }
    const next = clamped * duration;
    this.playFromAt = next;
    if (this.isLoaded() && sampletteAudio) {
      try {
        sampletteAudio.currentTime = next;
      } catch {
        // Ignore.
      }
    } else if (this.fetching) {
      this.ytCurrentTime = next;
    } else if (this.audioMode === "preview" || this.sample?.youtubeId) {
      this.ytCurrentTime = next;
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
      try {
        await this.seekAudioTo(resumeAt);
      } catch {
        // Keep going.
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
    if (!this.canUseLoadedAudio()) {
      // Mid-fetch: attach whatever we have so record can start without Play.
      if (this.fetching && this.latestPartial?.size > 0 && !this.attachLock) {
        const at = Math.max(0, Number(sampletteAudio?.currentTime) || 0);
        const ok = await this.attachBlob(this.latestPartial, {
          videoId: this.sample?.youtubeId,
          startAt: at,
          final: false,
        });
        if (!ok || !this.canUseLoadedAudio()) {
          this.setStatus("Wait for fetch to attach audio");
          return;
        }
      } else {
        this.setStatus(
          this.fetching
            ? "Wait for fetch to finish"
            : "Fetch the track before recording"
        );
        return;
      }
    }
    if (!(await this.ensureAudioCanPlay())) {
      this.setStatus("Audio not ready yet");
      return;
    }
    const startAt = Math.max(0, Number(sampletteAudio.currentTime) || 0);
    this.playing = false;
    this.pendingPlay = false;
    sampletteAudio.pause();
    // Capture original-tempo audio; match rate is audition-only.
    this.auditionRatePaused = true;
    this.applyMatchPlaybackRate({ forceOriginal: true });
    this.setStatus(
      startAt > 0 ? `Recording from ${formatSeconds(startAt)}…` : "Recording…"
    );
    this.syncUi();
    try {
      await this.seekAudioTo(startAt);
      await Sampler.context().resume();
      Sampler.connectElement(sampletteAudio);
      Sampler.beginCapture();
      this.startWave();
      // Chromium often needs playback before captureStream yields audio.
      await sampletteAudio.play();
      await this.waitUntilPlaying();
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
    } catch (error) {
      this.recording = false;
      this.auditionRatePaused = false;
      this.playing = false;
      this.stopWave();
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.stop();
      }
      this.recorder = null;
      this.setStatus(error.message || "Could not start recording");
      this.applyMatchPlaybackRate();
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
      this.auditionRatePaused = false;
      this.applyMatchPlaybackRate();
      this.syncUi();
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.recorder.addEventListener("stop", () => resolve(), { once: true });
      this.recorder.stop();
      this.recording = false;
      this.auditionRatePaused = false;
      this.applyMatchPlaybackRate();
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
      const { SampleRecordings } =
        await import("../sample-recordings/index.js");
      SampleRecordings.attachTakeMeta(item.id, meta, recordedAt);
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
    if (filters["match-key"] || filters["match-bpm"] != null) {
      if (!filters["match-key"]) {
        this.setStatus("Match needs a key");
        return;
      }
      if (!(filters["match-bpm"] > 0)) {
        this.setStatus("Match needs your session tempo");
        return;
      }
    }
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
  sampletteMatchTempo?.addEventListener("click", () =>
    Samplette.toggleMatchTempo()
  );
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
    sampletteMatchKey,
    sampletteMatchBpm,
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
    // Finished this slice — if more bytes exist, attach them and keep playing.
    if (
      Samplette.pendingPlay &&
      Samplette.latestPartial &&
      Samplette.latestPartial.size > Samplette.attachedBytes
    ) {
      const at = Number(sampletteAudio.currentTime) || 0;
      Promise.resolve(
        Samplette.attachBlob(Samplette.latestPartial, {
          videoId: Samplette.sample?.youtubeId,
          startAt: Math.max(0, at - 0.05),
          final: !Samplette.fetching && Samplette.downloadRatio >= 0.995,
        })
      ).then((ok) => {
        if (ok && Samplette.pendingPlay) {
          return Samplette.playLoaded(Math.max(0, at - 0.05));
        }
        // More download still coming — stay armed.
        if (Samplette.fetching && Samplette.pendingPlay) {
          Samplette.playing = true;
          samplettePlay?.classList.toggle("is-active", true);
          Samplette.setStatus(
            `Fetching · play when ready… · ${Samplette.sampleLabel()}`
          );
        }
        return null;
      });
      return;
    }
    if (Samplette.fetching && Samplette.pendingPlay) {
      // Waiting for the next bytes — don't drop play intent.
      Samplette.playing = true;
      samplettePlay?.classList.toggle("is-active", true);
      Samplette.setStatus(
        `Fetching · play when ready… · ${Samplette.sampleLabel()}`
      );
      return;
    }
    Samplette.playing = false;
    Samplette.pendingPlay = false;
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
    if (Samplette.recording || Samplette.scrubbing) {
      return;
    }
    Samplette.playing = false;
    Samplette.stopWave();
    Samplette.syncUi();
  });
  for (const eventName of ["loadeddata", "canplay", "durationchange"]) {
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
  sampletteHistory?.addEventListener("pointerover", (event) => {
    const item = event.target.closest?.(".samplette-history-item");
    if (!item || !sampletteHistory.contains(item)) {
      return;
    }
    Samplette.startHistoryMarquee(item);
  });
  sampletteHistory?.addEventListener("pointerout", (event) => {
    const item = Samplette.historyMarqueeItem;
    if (!item) {
      return;
    }
    const related = event.relatedTarget;
    if (related instanceof Node && item.contains(related)) {
      return;
    }
    Samplette.stopHistoryMarquee();
  });
  sampletteFrame?.addEventListener("load", () => {
    Samplette.ytListen();
    Samplette.startYtTimePoll();
  });
  window.addEventListener("message", (event) => Samplette.onYtMessage(event));
  Samplette.syncUi();
  Samplette.loadLovs();
}
