import { Nts } from "../nts.js";
import {
  sampletteAudio,
  sampletteFetch,
  sampletteFetchBar,
  sampletteFetchFill,
  sampletteFetchPct,
  sampletteFrame,
} from "./dom.js";

export const fetchApi = {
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

  async resolveAudioSrc(sample) {
    return window.daw.samplette.audioUrl(sample.youtubeId);
  },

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
      const statusMsg = String(error?.message || error || "");
      // Protocol already refreshes the signed URL once; retry the whole fetch
      // once more for transient Google 403s.
      if (/fetch failed \(403\)/i.test(statusMsg) && skipRetry < 1) {
        this.setStatus("Link expired — retrying…");
        this.syncUi();
        await new Promise((resolve) => setTimeout(resolve, 500));
        if (token !== this.downloadToken) {
          return;
        }
        await this.fetchAudio({ skipRetry: skipRetry + 1 });
        return;
      }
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
};
