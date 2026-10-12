import { Sampler } from "../editor/core.js";
import { formatSeconds } from "../../shared/util.js";
import {
  sampletteAudio,
  sampletteRandom,
  samplettePlay,
  sampletteFetch,
  sampletteRecord,
  sampletteFiltersBtn,
  sampletteStage,
  sampletteIdle,
  sampletteName,
  sampletteTime,
  sampletteWaveform,
  sampletteWaveCtx,
  sampletteFrame,
  sampletteTransport,
  sampletteScrub,
  sampletteScrubDownloaded,
  sampletteScrubAvailable,
  samplettePos,
  sampletteFilterPanel,
} from "./dom.js";

export const monitorApi = {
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
};
