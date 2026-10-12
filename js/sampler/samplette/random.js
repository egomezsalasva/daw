import { Nts } from "../nts.js";

export const randomApi = {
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

  async openFromSampleRecordingMeta(meta) {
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
