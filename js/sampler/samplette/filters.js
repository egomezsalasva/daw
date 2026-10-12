import { Transport } from "../../arrangement/transport.js";
import {
  sampletteAudio,
  sampletteMatchTempo,
  sampletteGenre,
  sampletteGenreSelected,
  sampletteGenreSearch,
  sampletteStrictGenre,
  sampletteExcludeGenre,
  sampletteStyle,
  sampletteStyleSelected,
  sampletteStyleSearch,
  sampletteStrictStyle,
  sampletteExcludeStyle,
  sampletteCountry,
  sampletteCountrySelected,
  sampletteCountrySearch,
  sampletteExcludeCountry,
  sampletteKey,
  sampletteKeySelected,
  sampletteKeySearch,
  sampletteExcludeKey,
  sampletteMatchKey,
  sampletteMatchBpm,
  sampletteMinBpm,
  sampletteMaxBpm,
  sampletteMinYear,
  sampletteMaxYear,
  sampletteMinViews,
  sampletteMaxViews,
} from "./dom.js";
import {
  selectedChecks,
  fillSelect,
  fillCheckList,
  parseOptionalNumber,
  parseSampletteKey,
  formatSampletteKey,
} from "./util.js";

export const filtersApi = {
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
};
